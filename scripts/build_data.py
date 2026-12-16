#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""从 data/选课评价_合并总表.csv 生成 assets/data.js。"""

import csv
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CSV_PATH = os.path.join(ROOT, "data", "选课评价_合并总表.csv")
OUT_PATH = os.path.join(ROOT, "assets", "data.js")

HEADERS = ["来源", "任课老师", "课程", "提问内容", "评价内容", "评分",
           "点名频率", "给分情况", "考核方式", "校区", "发布日期"]


def clean(v):
    return "" if v is None else str(v).strip()


def main():
    items = []
    with open(CSV_PATH, "r", encoding="utf-8-sig", newline="") as f:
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
    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8", newline="\n") as f:
        f.write("window.CHICK_DATA = ")
        json.dump({"total": len(items), "items": items}, f,
                  ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")
    print(f"Wrote {len(items)} items -> {OUT_PATH}")


if __name__ == "__main__":
    main()
