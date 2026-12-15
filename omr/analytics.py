"""โมดูล 7: Analytics — สถิติภาพรวม และวิเคราะห์ข้อสอบรายข้อ

- p (ความยาก)       = สัดส่วนคนตอบถูก  (0.2-0.8 ถือว่าดี)
- r (อำนาจจำแนก)    = p กลุ่มสูง 27% - p กลุ่มต่ำ 27%  (>= 0.2 ถือว่าใช้ได้)
- distractor counts = จำนวนคนเลือกแต่ละตัวเลือก
"""
from __future__ import annotations

import math
import statistics
from dataclasses import dataclass

from .grader import GradeResult


@dataclass
class Summary:
    count: int
    mean: float
    sd: float
    median: float
    min: float
    max: float
    max_score: float


@dataclass
class ItemStat:
    question: int            # เริ่มที่ 1
    p: float
    r: float
    choice_counts: list[int]
    blank: int

    @property
    def quality(self) -> str:
        if self.r < 0:
            return "ควรตรวจเฉลย (คนเก่งผิดมากกว่า)"
        if self.p > 0.9:
            return "ง่ายมาก"
        if self.p < 0.2:
            return "ยากมาก"
        if self.r < 0.2:
            return "จำแนกได้น้อย"
        return "ดี"


def summarize(results: list[GradeResult]) -> Summary:
    if not results:
        raise ValueError("ไม่มีผลการตรวจ")
    s = [r.score for r in results]
    return Summary(len(s), statistics.fmean(s),
                   statistics.pstdev(s) if len(s) > 1 else 0.0,
                   statistics.median(s), min(s), max(s), results[0].max_score)


def item_analysis(results: list[GradeResult], num_choices: int,
                  group_ratio: float = 0.27) -> list[ItemStat]:
    if not results:
        return []
    n = len(results)
    ranked = sorted(results, key=lambda r: r.score, reverse=True)
    g = max(1, math.floor(n * group_ratio + 0.5))
    upper, lower = ranked[:g], ranked[-g:]
    nq = len(results[0].correct)
    out = []
    for q in range(nq):
        counts = [0] * num_choices
        blank = 0
        for r in results:
            c = r.chosen[q]
            if c is None:
                blank += 1
            else:
                counts[c] += 1
        p = sum(r.correct[q] for r in results) / n
        pu = sum(r.correct[q] for r in upper) / g
        pl = sum(r.correct[q] for r in lower) / g
        out.append(ItemStat(q + 1, round(p, 3), round(pu - pl, 3), counts, blank))
    return out
