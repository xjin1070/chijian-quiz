#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""补足「单题知识点」：为口腔解剖生理学 13 个、口腔预防医学 3 个只有 1 题的知识点各补 1 题。

用法：python tools\\_add_gap_questions.py   （幂等：已存在的 id 不会重复写入）
写完务必运行：
  python tools\\validate_bank.py "题库\\parts\\口腔解剖生理学.json" "题库\\parts\\口腔预防医学.json"
  python tools\\merge_bank.py
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PARTS = os.path.join(ROOT, "题库", "parts")

NEW = {
    "口腔解剖生理学.json": [
        {
            "id": "kqjp-0053",
            "type": "single",
            "stem": "下颌从牙尖交错位（ICP）自如地向后滑动约 1mm 所到达的生理性最后位是？",
            "options": ["下颌姿势位（MPP）", "长正中", "后退接触位（RCP）", "前伸牙合颌位"],
            "answer": "C",
            "explanation": "RCP 是下颌的生理性最后位：由 ICP 自如向后滑约 1mm 到达，此时前牙不接触、后牙牙尖斜面接触，髁突可做铰链运动，故又称铰链位；MPP 为静息状态的下颌姿势位，与之不同。",
            "subject": "口腔解剖生理学",
            "chapter": "牙合与牙位",
            "knowledgePoint": "牙合位与颌位",
            "difficulty": 2,
            "source": "口腔解剖生理学必看37页 · 牙合与牙位",
        },
        {
            "id": "kqjp-0054",
            "type": "single",
            "stem": "临床上将腮腺分为浅、深两叶的解剖标志是？",
            "options": ["腮腺导管的走行平面", "面神经主干和分支所在的平面", "下颌后静脉的走行平面", "颞浅动脉的走行平面"],
            "answer": "B",
            "explanation": "以面神经主干和分支平面为界将腮腺分为浅、深两叶；腮腺导管、下颌后静脉、颞浅动脉虽穿行于腺体，但不作为分叶标志。",
            "subject": "口腔解剖生理学",
            "chapter": "腮腺与筋膜间隙",
            "knowledgePoint": "腮腺与腮腺间隙",
            "difficulty": 1,
            "source": "口腔解剖生理学必看37页 · 腮腺咬肌区",
        },
        {
            "id": "kqjp-0055",
            "type": "judge",
            "stem": "颈动脉窦是位于颈总动脉分叉处的化学感受器。",
            "answer": "错",
            "explanation": "颈动脉窦是颈总动脉分叉处或颈内动脉起始处的压力感受器；颈动脉体才是分叉处后壁的化学感受器，两者位置相近而功能不同。",
            "subject": "口腔解剖生理学",
            "chapter": "头颈部神经血管",
            "knowledgePoint": "头颈部血液供应",
            "difficulty": 2,
            "source": "口腔解剖生理学必看37页 · 神经血管",
        },
        {
            "id": "kqjp-0056",
            "type": "single",
            "stem": "牙周组织所能耐受的最大咀嚼压力称为？",
            "options": ["咀嚼肌力", "牙合力", "牙周储备力", "最大牙合力"],
            "answer": "D",
            "explanation": "咀嚼肌力是咀嚼肌能发挥的最大力；牙齿实际承受的咀嚼力量称牙合力；牙周组织所能耐受的最大力称最大牙合力。日常牙合力约为最大牙合力的一半，其余为牙周储备力。",
            "subject": "口腔解剖生理学",
            "chapter": "口腔功能",
            "knowledgePoint": "咀嚼与牙合力",
            "difficulty": 2,
            "source": "口腔解剖生理学必看37页 · 口腔功能",
        },
        {
            "id": "kqjp-0057",
            "type": "single",
            "stem": "乳牙中形态最不典型、被概括为“四不像”的是？",
            "options": ["下颌第一乳磨牙", "上颌乳中切牙", "下颌乳中切牙", "上颌第二乳磨牙"],
            "answer": "A",
            "explanation": "乳牙外形中，下颌第一乳磨牙形态最不典型，常称“四不像”；上、下颌第二乳磨牙均与恒第一磨牙相似，上颌乳中切牙呈铲形、宽冠宽根。",
            "subject": "口腔解剖生理学",
            "chapter": "乳牙与恒牙",
            "knowledgePoint": "乳牙外形特点",
            "difficulty": 1,
            "source": "口腔解剖生理学必看37页 · 牙体解剖生理",
        },
        {
            "id": "kqjp-0058",
            "type": "single",
            "stem": "下颌纵牙合曲线（Spee 曲线）上位置最低的解剖标志是？",
            "options": ["下颌第一磨牙近中颊尖", "下颌第一磨牙远中颊尖", "下颌第二磨牙近中颊尖", "下颌尖牙牙尖"],
            "answer": "B",
            "explanation": "Spee 曲线由下颌切牙切嵴、尖牙牙尖、前磨牙及磨牙的近远中颊尖连成，为凹向上的曲线，其中下颌第一磨牙远中颊尖最低；上颌纵牙合曲线则凸向下。",
            "subject": "口腔解剖生理学",
            "chapter": "牙合与牙位",
            "knowledgePoint": "牙合曲线",
            "difficulty": 3,
            "source": "口腔解剖生理学必看37页 · 牙合与牙位",
        },
        {
            "id": "kqjp-0059",
            "type": "single",
            "stem": "舌后 1/3 的淋巴管主要引流至？",
            "options": ["双侧颈深上淋巴结", "颏下淋巴结", "同侧下颌下淋巴结", "颈浅淋巴结"],
            "answer": "A",
            "explanation": "舌的淋巴引流分四组：舌尖→颏下淋巴结和肩胛舌骨肌淋巴结；舌前 2/3 边缘→颌下淋巴结及颈深上淋巴结；舌中央→颈深上、颌下淋巴结，部分交叉至对侧；舌后 1/3→双侧颈深上淋巴结。",
            "subject": "口腔解剖生理学",
            "chapter": "口腔局部解剖",
            "knowledgePoint": "头颈部淋巴回流",
            "difficulty": 2,
            "source": "口腔解剖生理学必看37页 · 口腔局部解剖",
        },
        {
            "id": "kqjp-0060",
            "type": "single",
            "stem": "牙的演化过程中，牙附着于颌骨的方式由低等到高等依次为？",
            "options": ["端生牙→侧生牙→槽生牙", "端生牙→槽生牙→侧生牙", "侧生牙→端生牙→槽生牙", "槽生牙→侧生牙→端生牙"],
            "answer": "A",
            "explanation": "牙附着形式由端生牙（无根，借纤维膜附着、易脱落）→侧生牙（附着于颌骨、牙根不完善）→槽生牙（位于颌骨牙槽窝内）演化，人类为槽生牙。",
            "subject": "口腔解剖生理学",
            "chapter": "牙体形态",
            "knowledgePoint": "牙的演化",
            "difficulty": 1,
            "source": "口腔解剖生理学必看37页 · 牙体解剖生理",
        },
        {
            "id": "kqjp-0061",
            "type": "judge",
            "stem": "上前牙缺失对发音的影响最大。",
            "answer": "对",
            "explanation": "牙有咀嚼、发音和言语、保持面部正常外形三大功能；前牙缺失尤其上前牙缺失对发音影响最大，唇裂或唇缺损者发双唇音时常夹杂“s”音。",
            "subject": "口腔解剖生理学",
            "chapter": "牙体形态",
            "knowledgePoint": "牙的功能",
            "difficulty": 1,
            "source": "口腔解剖生理学必看37页 · 牙体解剖生理",
        },
        {
            "id": "kqjp-0062",
            "type": "single",
            "stem": "ICO 时除下颌中切牙和上颌第三磨牙外均保持一牙对二牙的接触关系，其意义不包括？",
            "options": ["使牙合面接触面积最大，有利于咀嚼", "使牙合力分散，避免个别牙负担过重", "个别牙缺失时也不易发生移位", "增大切道斜度以提高咀嚼效率"],
            "answer": "D",
            "explanation": "一牙对二牙使牙合接触面积最大、牙合力分散、个别牙缺失时也不发生移位；切道斜度取决于前牙覆合与覆盖的程度（与覆盖成反比、与覆合成正比），与该接触关系无关。",
            "subject": "口腔解剖生理学",
            "chapter": "牙合与牙位",
            "knowledgePoint": "牙合关系与ICO",
            "difficulty": 3,
            "source": "口腔解剖生理学必看37页 · 牙合与牙位",
        },
        {
            "id": "kqjp-0063",
            "type": "single",
            "stem": "腮腺手术中常以腮腺导管作为寻找面神经哪一支的标志？",
            "options": ["颞支", "颧支", "颊支", "下颌缘支"],
            "answer": "C",
            "explanation": "面神经上、下颊支行于腮腺导管上下约 1cm，故临床上常借腮腺导管寻找颊支；颞支在耳屏前 1～1.5cm 出腮腺上缘，下颌缘支沿下颌下缘走行。",
            "subject": "口腔解剖生理学",
            "chapter": "头颈部神经血管",
            "knowledgePoint": "面神经分支",
            "difficulty": 2,
            "source": "口腔解剖生理学必看37页 · 神经血管",
        },
        {
            "id": "kqjp-0064",
            "type": "single",
            "stem": "咬肌间隙位于咬肌与下颌支之间，其后界为？",
            "options": ["磨牙后区黏膜", "腮腺", "翼内肌", "翼外肌下缘"],
            "answer": "B",
            "explanation": "咬肌间隙位于咬肌与下颌支之间，前界为磨牙后区黏膜、后界为腮腺；下颌支与翼内肌之间为翼下颌间隙，内有舌神经、下牙槽神经及下牙槽动静脉。",
            "subject": "口腔解剖生理学",
            "chapter": "口腔局部解剖",
            "knowledgePoint": "头颈部筋膜间隙",
            "difficulty": 1,
            "source": "口腔解剖生理学必看37页 · 面侧深区",
        },
        {
            "id": "kqjp-0065",
            "type": "judge",
            "stem": "下颌下三角内，舌神经与下颌下腺导管均行于舌骨舌肌的浅面。",
            "answer": "对",
            "explanation": "下颌下三角内于舌骨舌肌浅面自上而下依次为舌神经、下颌下腺导管和舌下神经；下颌下腺、下颌下淋巴结、面静脉与面动脉也属该三角的内容。",
            "subject": "口腔解剖生理学",
            "chapter": "口腔局部解剖",
            "knowledgePoint": "下颌下三角",
            "difficulty": 2,
            "source": "口腔解剖生理学必看37页 · 颈部",
        },
    ],
    "口腔预防医学.json": [
        {
            "id": "kqyf-0039",
            "type": "single",
            "stem": "0.2% NaF 含氟漱口液的正确使用方法是？",
            "options": ["每天一次，可在家中使用", "每月一次，每次含漱 1 分钟", "每半年一次，涂布后当晚不刷牙", "每周一次，在老师或专业人员监督下使用"],
            "answer": "D",
            "explanation": "0.2% NaF 含氟漱口液每周使用一次，需在老师或专业人员监督下使用；0.05% NaF 每天一次、可在家里使用；涂布后 2～4 小时不进食、当晚不刷牙是含氟涂料的要求。",
            "subject": "口腔预防医学",
            "chapter": "氟与氟牙症",
            "knowledgePoint": "氟化物的应用",
            "difficulty": 2,
            "source": "预防小记",
        },
        {
            "id": "kqyf-0040",
            "type": "judge",
            "stem": "Dean 分类中“可疑（0.5）”表现为牙釉质半透明度轻度改变，可见少数白纹斑或偶见白色斑点，临床不能诊断为很轻型而又不完全正常。",
            "answer": "对",
            "explanation": "这是 Dean 分类可疑（0.5）的定义；若白色不透明区更广泛但不超过唇面 25% 为很轻度（1），不超过牙面 50% 为轻度（2）。",
            "subject": "口腔预防医学",
            "chapter": "氟与氟牙症",
            "knowledgePoint": "氟牙症Dean分类",
            "difficulty": 1,
            "source": "预防小记",
        },
        {
            "id": "kqyf-0041",
            "type": "single",
            "stem": "下列措施中属于龋病一级预防的是？",
            "options": ["定期 X 线检查，早期发现龋损", "对早期龋及时充填", "开展口腔健康教育，合理使用氟化物和窝沟封闭", "治疗深龋以防并发牙髓炎"],
            "answer": "C",
            "explanation": "龋病一级预防是口腔健康教育、控制危险因素并合理使用氟化物、窝沟封闭等防龋措施；早期诊断与早期充填属二级预防；治疗深龋防止并发症、修复牙列缺损属三级预防。",
            "subject": "口腔预防医学",
            "chapter": "龋病预防",
            "knowledgePoint": "龋病预防",
            "difficulty": 2,
            "source": "预防小记",
        },
    ],
}


def compact(q):
    """按分卷文件的书写风格输出：options 单行。"""
    lines = ["    {"]
    lines.append('      "id": %s,' % json.dumps(q["id"], ensure_ascii=False))
    lines.append('      "type": %s,' % json.dumps(q["type"], ensure_ascii=False))
    lines.append('      "stem": %s,' % json.dumps(q["stem"], ensure_ascii=False))
    if "options" in q:
        lines.append('      "options": [%s],' % ", ".join(json.dumps(o, ensure_ascii=False) for o in q["options"]))
    lines.append('      "answer": %s,' % json.dumps(q["answer"], ensure_ascii=False))
    lines.append('      "explanation": %s,' % json.dumps(q["explanation"], ensure_ascii=False))
    lines.append('      "subject": %s,' % json.dumps(q["subject"], ensure_ascii=False))
    lines.append('      "chapter": %s,' % json.dumps(q["chapter"], ensure_ascii=False))
    lines.append('      "knowledgePoint": %s,' % json.dumps(q["knowledgePoint"], ensure_ascii=False))
    lines.append('      "difficulty": %d,' % q["difficulty"])
    lines.append('      "source": %s' % json.dumps(q["source"], ensure_ascii=False))
    lines.append("    }")
    return "\n".join(lines)


def main():
    changed = 0
    for fname, items in NEW.items():
        path = os.path.join(PARTS, fname)
        with open(path, "r", encoding="utf-8") as f:
            text = f.read()
        data = json.loads(text)
        have = {q["id"] for q in data["questions"]}
        todo = [q for q in items if q["id"] not in have]
        if not todo:
            print(f"[SKIP] {fname}: 全部 id 已存在")
            continue
        body = text.replace("\r\n", "\n").rstrip("\n")
        cut = body.rfind("\n  ]\n}")
        assert cut > 0, fname
        body = body[:cut]
        for q in todo:
            body += ",\n" + compact(q)
        body += "\n  ]\n}\n"
        with open(path, "w", encoding="utf-8", newline="\n") as f:
            f.write(body)
        # 立即回读校验 JSON 可解析
        json.loads(body)
        print(f"[OK] {fname}: 追加 {len(todo)} 题 -> {[q['id'] for q in todo]}")
        changed += len(todo)
    print(f"total appended: {changed}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
