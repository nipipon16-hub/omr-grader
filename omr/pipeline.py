"""โมดูล 9: Pipeline — รวมทุกโมดูลเป็นขั้นตอนเดียว + จัดการทั้งห้องสอบ (session)

ภาพ → scanner.warp_sheet → reader.read_sheet → grader.grade → GradeResult
"""
from __future__ import annotations

from dataclasses import dataclass, field

import cv2
import numpy as np

from . import analytics, exporter
from .answer_key import AnswerKey
from .grader import GradeResult, grade
from .layout import SheetLayout
from .reader import SheetRead, Status, Thresholds, read_sheet
from .scanner import warp_sheet


@dataclass
class ScanResult:
    read: SheetRead
    grade: GradeResult


def process_image(image: np.ndarray, layout: SheetLayout, key: AnswerKey,
                  thresholds: Thresholds | None = None) -> ScanResult:
    warped = warp_sheet(image, layout)
    read = read_sheet(warped, layout, thresholds)
    return ScanResult(read, grade(read, key))


def annotate(result: ScanResult, layout: SheetLayout, key: AnswerKey) -> np.ndarray:
    """ภาพผลตรวจ: เขียว=ถูก แดง=ผิด ฟ้า=เฉลย ส้ม=ต้องตรวจ"""
    img = cv2.cvtColor(result.read.warped, cv2.COLOR_GRAY2BGR)
    r = layout.bubble_radius + 3
    answers_key = key.correct(result.grade.exam_set)
    for q, row in enumerate(layout.question_bubbles[:key.num_questions]):
        a, c, ok = result.read.answers[q], result.grade.chosen[q], result.grade.correct[q]
        for k in answers_key[q]:
            cv2.circle(img, row[k], r, (255, 160, 0), 2, cv2.LINE_AA)
        if c is not None:
            cv2.circle(img, row[c], r, (0, 170, 0) if ok else (0, 0, 220), 3, cv2.LINE_AA)
        if a.needs_review:
            x, y = row[-1]
            cv2.putText(img, "?", (x + 22, y + 8), cv2.FONT_HERSHEY_SIMPLEX, 0.8,
                        (0, 140, 255), 2, cv2.LINE_AA)
    g = result.grade
    cv2.putText(img, f"ID {g.student_id}  SET {g.exam_set}  {g.score:g}/{g.max_score:g}",
                (130, 650), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (0, 0, 200), 2, cv2.LINE_AA)
    return img


@dataclass
class ExamSession:
    layout: SheetLayout
    key: AnswerKey
    results: dict[str, ScanResult] = field(default_factory=dict)

    def add(self, image: np.ndarray) -> tuple[ScanResult, bool]:
        """คืน (ผลตรวจ, เป็นรหัสซ้ำหรือไม่) — รหัสซ้ำจะยังไม่ทับของเดิม"""
        res = process_image(image, self.layout, self.key)
        sid = res.grade.student_id
        duplicate = sid in self.results
        if duplicate:
            res.grade.flags.append("รหัสนี้สแกนไปแล้ว")
        else:
            self.results[sid] = res
        return res, duplicate

    def replace(self, res: ScanResult) -> None:
        self.results[res.grade.student_id] = res

    def override(self, student_id: str, question: int, choice: int | None) -> GradeResult:
        """ครูแก้คำตอบข้อ question (เริ่ม 1) แล้วคิดคะแนนใหม่"""
        res = self.results[student_id]
        ov = {i: c for i, c in enumerate(res.grade.chosen)
              if res.read.answers[i].status != Status.OK}
        ov[question - 1] = choice
        res.grade = grade(res.read, self.key, ov)
        return res.grade

    def export(self, xlsx_path: str) -> None:
        grades = [r.grade for r in self.results.values()]
        exporter.export_excel(xlsx_path, grades, analytics.summarize(grades),
                              analytics.item_analysis(grades, self.layout.num_choices),
                              self.layout.choice_labels)
