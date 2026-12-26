#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""版本号一致性门禁（齿间刷题）。

核对以下位置的版本号完全一致：
  - 安卓工程/<module>/build.gradle      versionCode / versionName
  - MainActivity.java                   VERSION / VERSION_CODE
  - 刷题软件/齿间刷题.js                 APP_VERSION / APP_VERSION_CODE
  - 题库/bank.json                      meta.version
  - 发布仓库/chijian-quiz/update.json    versionCode / versionName / apkSize / sha256
  - 齿间刷题-安卓-v<versionName>.apk     badging versionCode / versionName（aapt2）
  - 发布仓库/chijian-quiz/README.md 含 "v<versionName>-pre." 与 APK 文件名

用法：python tools\\version_check.py [--apk 路径]
退出码 0 全部通过；1 有不一致；2 文件缺失。
"""
import hashlib
import json
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
REPO = os.path.join(ROOT, "发布仓库", "chijian-quiz")
SDK = os.environ.get("ANDROID_HOME") or os.environ.get("ANDROID_SDK_ROOT") or os.path.join(
    os.environ.get("LOCALAPPDATA") or os.path.expanduser("~"), "Android", "Sdk")


def find_aapt2():
    for bt in ("37.0.0", "36.0.0"):
        p = os.path.join(SDK, "build-tools", bt, "aapt2.exe")
        if os.path.isfile(p):
            return p
    return None


def main(argv):
    results = []

    def check(name, ok, detail=""):
        results.append((name, ok))
        print(("PASS  " if ok else "FAIL  ") + name + (("  — " + detail) if detail else ""))

    # --- build.gradle ---
    and_dir = os.path.join(ROOT, "安卓工程")
    modules = [d for d in os.listdir(and_dir)
               if os.path.isdir(os.path.join(and_dir, d)) and os.path.isfile(os.path.join(and_dir, d, "build.gradle"))]
    g = open(os.path.join(and_dir, modules[0], "build.gradle"), encoding="utf-8").read()
    g_code = re.search(r"versionCode\s*=\s*(\d+)", g)
    g_name = re.search(r"versionName\s*=\s*['\"]([^'\"]+)['\"]", g)
    if not g_code or not g_name:
        print("FAIL  无法从 build.gradle 读取 versionCode/versionName")
        return 1
    VC = int(g_code.group(1))
    VN = g_name.group(1)
    print("== 基准（build.gradle）: versionName=%s versionCode=%d" % (VN, VC))

    # --- MainActivity ---
    java = open(os.path.join(and_dir, modules[0], "src", "main", "java", "com", "chijian", "quiz", "MainActivity.java"),
                encoding="utf-8").read()
    m_v = re.search(r'VERSION\s*=\s*"([^"]+)"', java)
    m_c = re.search(r"VERSION_CODE\s*=\s*(\d+)", java)
    check("MainActivity VERSION = " + VN, bool(m_v) and m_v.group(1) == VN, m_v.group(1) if m_v else "missing")
    check("MainActivity VERSION_CODE = %d" % VC, bool(m_c) and int(m_c.group(1)) == VC, m_c.group(1) if m_c else "missing")

    # --- web js ---
    web_dir = os.path.join(ROOT, "刷题软件")
    js_name = [n for n in os.listdir(web_dir) if n.endswith(".js") and n not in ("bank.js", "core.js")][0]
    js = open(os.path.join(web_dir, js_name), encoding="utf-8").read()
    j_v = re.search(r"APP_VERSION\s*=\s*'([^']+)'", js)
    j_c = re.search(r"APP_VERSION_CODE\s*=\s*(\d+)", js)
    check("网页 APP_VERSION = " + VN, bool(j_v) and j_v.group(1) == VN, j_v.group(1) if j_v else "missing")
    check("网页 APP_VERSION_CODE = %d" % VC, bool(j_c) and int(j_c.group(1)) == VC, j_c.group(1) if j_c else "missing")

    # --- bank meta ---
    bank = json.load(open(os.path.join(ROOT, "题库", "bank.json"), encoding="utf-8"))
    bv = (bank.get("meta") or {}).get("version")
    check("题库 bank.json meta.version = " + VN, bv == VN, str(bv))

    # --- repo update.json ---
    upd_path = os.path.join(REPO, "update.json")
    if os.path.isfile(upd_path):
        upd = json.load(open(upd_path, encoding="utf-8"))
        check("update.json versionName = " + VN, upd.get("versionName") == VN, str(upd.get("versionName")))
        check("update.json versionCode = %d" % VC, upd.get("versionCode") == VC, str(upd.get("versionCode")))
        apk_name = "齿间刷题-安卓-v%s.apk" % VN
        apk = argv[argv.index("--apk") + 1] if "--apk" in argv else os.path.join(ROOT, apk_name)
        if os.path.isfile(apk):
            data = open(apk, "rb").read()
            check("APK 文件名/存在: " + apk_name, os.path.basename(apk) == apk_name, os.path.basename(apk))
            check("update.json apkSize == APK 实际大小", upd.get("apkSize") == len(data),
                  "%s vs %s" % (upd.get("apkSize"), len(data)))
            sha = hashlib.sha256(data).hexdigest()
            check("update.json sha256 == APK 实际 SHA-256", (upd.get("sha256") or "").lower() == sha, sha[:16] + "…")
            aapt2 = find_aapt2()
            if aapt2:
                out = subprocess.run([aapt2, "dump", "badging", apk], capture_output=True)
                text = out.stdout.decode("utf-8", "replace")
                vname = re.search(r"versionName='([^']+)'", text)
                vcode = re.search(r"versionCode='([^']+)'", text)
                check("APK badging versionName = " + VN, bool(vname) and vname.group(1) == VN, vname.group(1) if vname else "?")
                check("APK badging versionCode = %d" % VC, bool(vcode) and vcode.group(1) == str(VC), vcode.group(1) if vcode else "?")
            else:
                print("SKIP  aapt2 未找到，跳过 APK badging")
        else:
            check("APK 存在: " + apk_name, False, apk)
    else:
        print("SKIP  未找到发布仓库 update.json（本地发布副本可选）")

    # --- repo README mentions ---
    readme = os.path.join(REPO, "README.md")
    if os.path.isfile(readme):
        r = open(readme, encoding="utf-8").read()
        check("仓库 README 提到 v%s-pre." % VN, ("v%s-pre." % VN) in r)
        check("仓库 README 提到 APK v%s" % VN, ("-v%s-pre." % VN) in r)

    passed = sum(1 for _, ok in results if ok)
    failed = len(results) - passed
    print("\n==== VERSION CHECK: %d PASS / %d FAIL ====" % (passed, failed))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
