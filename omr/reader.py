"""โมดูล 4: Reader — อ่านว่าวงกลมไหนถูกฝน (จากภาพที่ warp แล้ว)

หลักการ: วัด "ความมืด" (0=ขาว, 1=ดำ) ภายในวงกลม แล้วลบค่าพื้นฐานของกระดาษเปล่า
(เพราะบางวงมีตัวเลขพิมพ์อยู่ข้างใน) จากนั้นจัดสถานะของแต่ละข้อ
"""
from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from functools import lru_cache

import cv2
import numpy as np

from .generator import render_sheet
from .layout import SheetLayout


class Status(str, Enum):
    OK = "ok"                 # ฝนชัดเจน 1 ตัวเลือก
    BLANK = "blank"           # ไม่ได้ฝน
    MULTIPLE = "multiple"     # ฝนมากกว่า 1
    UNCERTAIN = "uncertain"   # มีรอยจาง ๆ ไม่แน่ใจ → ให้ครูตรวจ


@dataclass
class Thresholds:
    filled: float = 0.40      # ความมืดขั้นต่ำที่ถือว่า "ฝน"
    faint: float = 0.08       # ต่ำกว่านี้ถือว่า "ว่าง"
    margin: float = 0.25      # ส่วนต่างระหว่างตัวมืดสุดกับอันดับ 2 ที่ยอมรับได้
    double: float = 0.55      # วงที่ 2 เข้มถึงนี้ = ฝนหลายวงจริง (ไม่ใช่รอยลบ)


@dataclass
class QuestionRead:
    status: Status
    choice: int | None
    darkness: list[float]

    @property
    def needs_review(self) -> bool:
        return self.status in (Status.MULTIPLE, Status.UNCERTAIN)


@dataclass
class SheetRead:
    student_id: str
    id_ok: bool
    exam_set: str | None
    set_ok: bool
    answers: list[QuestionRead]
    warped: np.ndarray | None = field(default=None, repr=False)

    @property
    def review_questions(self) -> list[int]:
        return [i for i, a in enumerate(self.answers) if a.needs_review]


def _normalize(gray: np.ndarray) -> np.ndarray:
    """ปรับแสงให้สม่ำเสมอ: หารด้วยภาพพื้นหลังที่ประมาณจาก morphological closing"""
    small = cv2.resize(gray, None, fx=0.25, fy=0.25, interpolation=cv2.INTER_AREA)
    bg = cv2.morphologyEx(small, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    bg = cv2.GaussianBlur(bg, (0, 0), 3)
    bg = cv2.resize(bg, (gray.shape[1], gray.shape[0]), interpolation=cv2.INTER_LINEAR)
    return cv2.divide(gray, np.maximum(bg, 1), scale=255)


def _measure(gray: np.ndarray, pts, radius: int) -> np.ndarray:
    r = max(2, int(radius * 0.65))   # ข้างในเส้นขอบวงกลม
    yy, xx = np.mgrid[-r:r + 1, -r:r + 1]
    disk = (xx * xx + yy * yy) <= r * r
    out = np.empty(len(pts), np.float32)
    for i, (x, y) in enumerate(pts):
        patch = gray[y - r:y + r + 1, x - r:x + r + 1]
        out[i] = 1.0 - patch[disk].mean() / 255.0
    return out


@lru_cache(maxsize=8)
def _baseline(layout: SheetLayout) -> np.ndarray:
    """ความมืดของแต่ละวงบนกระดาษเปล่า (ตัวเลข/ตัวอักษรที่พิมพ์อยู่ข้างใน)"""
    return _measure(render_sheet(layout), layout.all_bubbles(), layout.bubble_radius)


def classify(dark: list[float] | np.ndarray, t: Thresholds) -> QuestionRead:
    d = np.asarray(dark, np.float32)
    order = np.argsort(d)[::-1]
    best = int(order[0])
    second = float(d[order[1]]) if len(d) > 1 else 0.0
    marked = int((d >= t.filled).sum())
    darkness = [round(float(x), 3) for x in d]
    if marked == 0:
        if d[best] >= t.faint:
            return QuestionRead(Status.UNCERTAIN, None, darkness)
        return QuestionRead(Status.BLANK, None, darkness)
    gap = d[best] - second
    if marked == 1:
        if second < t.faint or gap >= t.margin:      # อันดับ 2 เป็นแค่รอยลบจาง ๆ
            return QuestionRead(Status.OK, best, darkness)
        return QuestionRead(Status.UNCERTAIN, best, darkness)
    if gap >= t.margin and second < t.double:
        # ฝน 2 วงแต่ต่างกันชัด (มักเป็นลบไม่สะอาด) → เดาตัวมืดสุด แต่ให้ครูยืนยัน (วงที่ 2 เข้มจริง = ฝนหลายวง)
        return QuestionRead(Status.UNCERTAIN, best, darkness)
    return QuestionRead(Status.MULTIPLE, None, darkness)


def read_sheet(warped: np.ndarray, layout: SheetLayout,
               t: Thresholds | None = None) -> SheetRead:
    t = t or Thresholds()
    norm = _normalize(warped)
    raw = _measure(norm, layout.all_bubbles(), layout.bubble_radius)
    dark = np.clip(raw - _baseline(layout), 0, 1)

    nq, nc = layout.num_questions, layout.num_choices
    q_dark = dark[:nq * nc].reshape(nq, nc)
    id_dark = dark[nq * nc:nq * nc + layout.id_digits * 10].reshape(layout.id_digits, 10)
    s0 = nq * nc + layout.id_digits * 10
    set_dark = dark[s0:s0 + len(layout.exam_sets)]

    answers = [classify(row, t) for row in q_dark]

    digits, id_ok = [], True
    for col in id_dark:
        r = classify(col, t)
        if r.status == Status.OK:
            digits.append(str(r.choice))
        else:
            digits.append("?")
            id_ok = False

    exam_set, set_ok = None, True
    if layout.exam_sets:
        r = classify(set_dark, t)
        if r.status == Status.OK:
            exam_set = layout.exam_sets[r.choice]
        else:
            set_ok = False

    return SheetRead("".join(digits), id_ok, exam_set, set_ok, answers, warped)
