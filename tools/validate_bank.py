#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Validate a subject question-bank part JSON file.

Usage:
    python tools/validate_bank.py 题库/parts/牙体牙髓病学.json
    python tools/validate_bank.py 题库/parts/*.json

Exit code 0 = no errors (warnings allowed); 1 = errors found.
"""
import json
import os
import re
import sys

TYPES = {"single", "multiple", "judge", "fill"}
LETTERS = "ABCDEF"
ID_RE = re.compile(r"^[a-z0-9]+-\d{4}$")
OPTION_PREFIX_RE = re.compile(r"^\s*[A-FＡ-Ｆ]\s*[\.、．:：\)）]\s*")
BLANK_RE = re.compile(r"_{3,}")


def validate_question(q, subject):
    errs, warns = [], []
    qid = q.get("id", "?") if isinstance(q, dict) else "?"

    def e(msg):
        errs.append(f"[{qid}] {msg}")

    def w(msg):
        warns.append(f"[{qid}] {msg}")

    if not isinstance(q, dict):
        return ["[?] question is not an object"], []

    # required string fields
    for field in ("id", "type", "stem", "answer", "explanation", "subject", "chapter",
                  "knowledgePoint", "source"):
        if field not in q:
            e(f"missing field '{field}'")
        elif not isinstance(q[field], str):
            e(f"field '{field}' must be a string")

    if errs:
        return errs, warns

    if not ID_RE.match(q["id"]):
        e("id must look like '<subject-code>-<4 digits>', e.g. ytys-0001")
    if q["subject"] != subject:
        e(f"subject '{q['subject']}' != file subject '{subject}'")
    if q["type"] not in TYPES:
        e(f"type '{q['type']}' not in {sorted(TYPES)}")

    stem = q["stem"].strip()
    if len(stem) < 8:
        e("stem shorter than 8 chars")
    if len(stem) > 400:
        w("stem longer than 400 chars")
    if re.search(r"(^|\n)\s*[A-F]\s*[\.、．:：\)）]", stem):
        e("stem looks like it contains option letters; put options in 'options'")
    if stem != q["stem"]:
        w("stem has leading/trailing whitespace")

    typ = q["type"]
    opts = q.get("options")
    ans = q["answer"].strip()

    if typ in ("single", "multiple"):
        if not isinstance(opts, list) or not (4 <= len(opts) <= 6):
            e("single/multiple needs 'options' array of 4-6 items")
            opts = []
        else:
            seen = set()
            for i, o in enumerate(opts):
                if not isinstance(o, str) or not o.strip():
                    e(f"option {i} empty or not string")
                    continue
                if len(o) > 160:
                    w(f"option {i} longer than 160 chars")
                if OPTION_PREFIX_RE.match(o):
                    e(f"option {i} starts with a letter prefix: {o[:12]!r}")
                if o.strip() in seen:
                    e(f"duplicate option text: {o[:20]!r}")
                seen.add(o.strip())
        if typ == "single":
            if len(ans) != 1 or ans not in LETTERS[:len(opts)]:
                e(f"single answer must be one letter in A-{LETTERS[max(len(opts)-1,0)]}, got {ans!r}")
        else:
            if not re.fullmatch(r"[A-F]{2,6}", ans) or list(ans) != sorted(set(ans)):
                e(f"multiple answer must be sorted distinct letters, got {ans!r}")
            elif any(ch not in LETTERS[:len(opts)] for ch in ans):
                e(f"multiple answer letter out of options range: {ans!r}")
            elif len(ans) < 2:
                e("multiple answer needs at least 2 letters")
    elif typ == "judge":
        if opts not in (None, [], ["正确", "错误"], ["对", "错"]):
            w("judge question has non-standard options; consider omitting 'options'")
        if ans not in ("对", "错", "正确", "错误"):
            e(f"judge answer must be '对' or '错', got {ans!r}")
    elif typ == "fill":
        if not BLANK_RE.search(stem):
            e("fill stem must contain a blank marker like '___'")
        if not ans:
            e("fill answer is empty")
        if "|" not in ans and len(ans) > 120:
            w("fill answer longer than 120 chars; consider single/multiple instead")

    if len(q["explanation"].strip()) < 15:
        e("explanation shorter than 15 chars")
    kp = q["knowledgePoint"].strip()
    if not (2 <= len(kp) <= 24):
        e(f"knowledgePoint length must be 2-24 chars, got {len(kp)}: {kp!r}")
    if kp != q["knowledgePoint"]:
        w("knowledgePoint has leading/trailing whitespace")
    if not (1 <= len(q["chapter"].strip()) <= 30):
        e("chapter must be 1-30 chars")
    if not q["source"].strip():
        e("source is empty")
    d = q.get("difficulty")
    if not isinstance(d, int) or isinstance(d, bool) or d not in (1, 2, 3):
        e(f"difficulty must be integer 1/2/3, got {d!r}")
    return errs, warns


def validate_part(data, expected_subject=None):
    errors, warnings = [], []
    if not isinstance(data, dict):
        return ["top level must be an object {subject, questions}"], []
    subject = data.get("subject")
    if not isinstance(subject, str) or not subject.strip():
        errors.append("missing top-level 'subject'")
        subject = expected_subject or "?"
    elif expected_subject and subject != expected_subject:
        errors.append(f"top-level subject '{subject}' != file stem '{expected_subject}'")
    qs = data.get("questions")
    if not isinstance(qs, list) or not qs:
        errors.append("'questions' must be a non-empty array")
        return errors, warnings

    ids = {}
    for q in qs:
        e, w = validate_question(q, subject)
        errors += e
        warnings += w
        if isinstance(q, dict) and isinstance(q.get("id"), str):
            if q["id"] in ids:
                errors.append(f"[{q['id']}] duplicate id in file")
            ids[q["id"]] = q

    # statistics
    types = {}
    kp_count = {}
    ans_dist = {}
    for q in qs:
        if not isinstance(q, dict):
            continue
        types[q.get("type", "?")] = types.get(q.get("type", "?"), 0) + 1
        kp_count[q.get("knowledgePoint", "?")] = kp_count.get(q.get("knowledgePoint", "?"), 0) + 1
        if q.get("type") == "single":
            a = str(q.get("answer", "?")).strip()
            ans_dist[a] = ans_dist.get(a, 0) + 1

    n = len(qs)
    if len(kp_count) < 10:
        warnings.append(f"only {len(kp_count)} distinct knowledge points (aim for >=10)")
    single_kps = [k for k, v in kp_count.items() if v < 2]
    if single_kps:
        warnings.append(f"{len(single_kps)} knowledge point(s) have only 1 question: "
                        + ", ".join(single_kps[:6]))
    if n and types.get("single", 0) / n < 0.5:
        warnings.append("single-choice share below 50%")
    if ans_dist and max(ans_dist.values()) / max(sum(ans_dist.values()), 1) > 0.45:
        warnings.append("single-choice answer letter distribution is skewed: " + json.dumps(ans_dist, ensure_ascii=False))

    print(f"== {subject}: {n} questions, {len(kp_count)} knowledge points, types={types}")
    if ans_dist:
        print("   single answer distribution:", json.dumps(ans_dist, ensure_ascii=False, sort_keys=True))
    for w in warnings[:40]:
        print("   WARN", w)
    if len(warnings) > 40:
        print(f"   ... and {len(warnings) - 40} more warnings")
    for er in errors[:80]:
        print("   ERROR", er)
    if len(errors) > 80:
        print(f"   ... and {len(errors) - 80} more errors")
    print(f"   RESULT: {'PASS' if not errors else 'FAIL'} ({len(errors)} errors, {len(warnings)} warnings)")
    return errors, warnings


def main(argv):
    if len(argv) < 2:
        print(__doc__)
        return 2
    total_err = 0
    for path in argv[1:]:
        if not os.path.isfile(path):
            print("NOT FOUND:", path)
            total_err += 1
            continue
        stem = os.path.splitext(os.path.basename(path))[0]
        try:
            with open(path, "r", encoding="utf-8-sig") as f:
                data = json.load(f)
        except Exception as exc:  # noqa: BLE001
            print(f"== {path}: JSON PARSE ERROR: {exc}")
            total_err += 1
            continue
        errs, _ = validate_part(data, expected_subject=stem if not stem.startswith("_") else None)
        total_err += len(errs)
        print()
    return 1 if total_err else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
