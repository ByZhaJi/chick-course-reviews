#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""从 data/选课评价_合并总表.csv 生成 assets/data.js。

用法:
    python scripts/build_data.py
    python scripts/build_data.py 输入.csv 输出.js
"""

import csv
import json
import os
import re
import sys
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CSV_PATH = os.path.join(ROOT, "data", "选课评价_合并总表.csv")
OUT_PATH = os.path.join(ROOT, "assets", "data.js")

# ---- “水课推荐”启发式标签 ----------------------------------------------
WATER_RE = re.compile(
    r"(水课|很水|太水|超级水|比较水|挺水|好水|巨水|大水|纯水|蛮水|真的水|"
    r"水到|水的一批|水的一匹|水就完|水水|很轻松|太轻松|轻松|事少|事不多|"
    r"事情少|没啥事|没什么事|屁事少|事巨少|作业少|作业不多|没作业|没有作业|"
    r"无作业|很少点名|偶尔点名|少点名|给分高|给分好|给分超高|分高|高分|满绩|"
    r"90\+|90＋|95\+|不挂|摸鱼|摆烂|开卷)"
)
NEG_RE = re.compile(
    r"(不推荐|别选|避雷|快跑|劝退|后悔|折磨|屁事多|屁事巨多|事太多|事情太多|"
    r"事情多|作业多|作业很多|点名多|经常点名|每节课点名|考勤严|严格|很严|"
    r"太严|给分低|给分很低|压分|挂科|别来|慎选|垃圾|无语|离谱|太累|很累|"
    r"好累|痛苦|坐牢|哭了|很差|太差|不好|不行|讨厌|恶心|很难|太难|好难|"
    r"难拿|难度大|不容易)"
)
POS_RE = re.compile(
    r"(推荐|好评|不错|喜欢|很好|人很好|人好|老师好|温柔|幽默|有趣|负责|认真|"
    r"耐心|宝藏|神仙|值得|不后悔|舒服|享受|开心|有意思|很棒|好老师|好看|"
    r"人美心善)"
)


def count_water(text):
    t = re.sub(r"(不|不算|不是|并不|没有?|一点都不|一点也不)(?:太|很)?水", "", text or "")
    return len(WATER_RE.findall(t))


def count_neg(text):
    t = text or ""
    t = re.sub(r"不(?:太|算|是很|怎么)?(?:严格|严|累|难|多)", "", t)
    t = re.sub(r"(不|没|无)(?:怎么|太)?(?:点名|考勤|签到)", "", t)
    return len(NEG_RE.findall(t))


def count_pos(text):
    return len(POS_RE.findall(text or ""))


def classify_groups(items):
    """按 (老师, 课程) 分组打“水课推荐”标签，返回与 items 等长的 0/1 列表。"""
    groups = defaultdict(list)
    for i, it in enumerate(items):
        key = (re.sub(r"\s+", "", it[1]), re.sub(r"\s+", "", it[2]))
        groups[key].append(i)

    flags = [0] * len(items)
    for idxs in groups.values():
        if len(idxs) < 2:
            continue
        rs = [items[i] for i in idxs]
        wx = [it for it in rs if it[0] == "广大选课通"]
        rates = [float(it[5]) for it in wx if isinstance(it[5], (int, float))]
        avg = sum(rates) / len(rates) if rates else None
        hi = sum(1 for it in wx if it[7] in ("90以上", "80-90")) / len(wx) if wx else 0.0
        lc = sum(1 for it in wx if it[6] in ("几乎不", "偶尔")) / len(wx) if wx else 0.0
        li = sum(1 for it in wx if it[8] in ("论文", "开卷", "其他")) / len(wx) if wx else 0.0
        w = sum(count_water(it[4]) for it in rs)
        p = sum(count_pos(it[4]) for it in rs)
        ng = sum(count_neg(it[4]) for it in rs)

        water_score = 0.0
        liked_score = 0.0
        if wx:
            if avg is not None and avg >= 4.2:
                water_score += 1.2
            elif avg is not None and avg < 3.5:
                water_score -= 2.0
            water_score += hi + 0.8 * lc + 0.4 * li
            if avg is not None and avg >= 4.5:
                liked_score = 1.5
            elif avg is not None and avg >= 4.0:
                liked_score = 0.8
            elif avg is not None and avg < 3.0:
                liked_score = -1.5
        water_score += min(2.0, 0.5 * w) + min(0.8, 0.15 * p) - min(2.0, 0.5 * ng)
        liked_score += min(1.5, 0.4 * p) + min(0.4, 0.1 * w) - min(1.5, 0.4 * ng)

        is_water = (
            water_score >= 3.8
            and (avg is None or avg >= 3.5)
            and ng <= max(1, w // 2 + p // 3)
        )
        is_liked = (
            liked_score >= 3.2
            and (avg is None or avg >= 3.8)
            and ng <= max(1, p // 2)
        )
        if is_water or is_liked:
            for i in idxs:
                flags[i] = 1
    return flags


# ----------------------------------------------------------------------

def clean(v):
    return "" if v is None else str(v).strip()


def main():
    csv_path = sys.argv[1] if len(sys.argv) > 1 else CSV_PATH
    out_path = sys.argv[2] if len(sys.argv) > 2 else OUT_PATH

    items = []
    with open(csv_path, "r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            rate = clean(row.get("评分"))
            try:
                rate = float(rate) if rate else ""
            except ValueError:
                rate = ""
            items.append([
                clean(row.get("来源")),
                clean(row.get("任课老师")),
                clean(row.get("课程")),
                clean(row.get("提问内容")),
                clean(row.get("评价内容")),
                rate,
                clean(row.get("点名频率")),
                clean(row.get("给分情况")),
                clean(row.get("考核方式")),
                clean(row.get("校区")),
                clean(row.get("发布日期")),
            ])

    flags = classify_groups(items)
    for it, flag in zip(items, flags):
        it.append(flag)

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    with open(out_path, "w", encoding="utf-8", newline="\n") as f:
        f.write("window.CHICK_DATA = ")
        json.dump({"total": len(items), "items": items}, f,
                  ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")
    print(f"Wrote {len(items)} items ({sum(flags)} recommended) -> {out_path}")


if __name__ == "__main__":
    main()
