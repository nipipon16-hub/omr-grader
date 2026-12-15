"""โมดูล 6: Grader — เทียบคำตอบที่อ่านได้กับเฉลยแล้วคิดคะแนน"""
from __future__ import annotations

from dataclasses import dataclass, field

from .answer_key import AnswerKey
from .reader import SheetRead, Status


@dataclass
class GradeResult:
    student_id: str
    exam_set: str
    score: float
    max_score: float
    chosen: list[int | None]          # ตัวเลือกที่ใช้คิดคะแนน (None = ว่าง/ฝนหลายตัว)
    correct: list[bool]
    flags: list[str] = field(default_factory=list)   # เหตุผลที่ต้องให้ครูตรวจ

    @property
    def percent(self) -> float:
        return 100.0 * self.score / self.max_score if self.max_score else 0.0

    @property
    def needs_review(self) -> bool:
        return bool(self.flags)


def grade(read: SheetRead, key: AnswerKey,
          overrides: dict[int, int | None] | None = None) -> GradeResult:
    """overrides = คำตอบที่ครูแก้เอง {index ข้อ: ตัวเลือก หรือ None}"""
    if len(read.answers) < key.num_questions:
        raise ValueError("กระดาษมีจำนวนข้อน้อยกว่าเฉลย")
    overrides = overrides or {}
    flags: list[str] = []

    exam_set = read.exam_set
    if exam_set not in key.sets:
        if len(key.sets) > 1:
            flags.append("อ่านชุดข้อสอบไม่ได้ ใช้ชุดเริ่มต้น")
        exam_set = key.default_set
    if not read.id_ok:
        flags.append(f"รหัสนักเรียนอ่านไม่ครบ ({read.student_id})")

    answers_key = key.correct(exam_set)
    chosen, correct, score = [], [], 0.0
    review = []
    for q in range(key.num_questions):
        a = read.answers[q]
        if q in overrides:
            c = overrides[q]
        else:
            c = a.choice if a.status in (Status.OK, Status.UNCERTAIN) else None
            if a.needs_review:
                review.append(q + 1)
        ok = q in key.dropped or (c is not None and c in answers_key[q])
        chosen.append(c)
        correct.append(ok)
        if ok:
            score += key.point(q)
    if review:
        flags.append("ตรวจข้อ: " + ", ".join(map(str, review)))

    return GradeResult(read.student_id, exam_set, score, key.max_score,
                       chosen, correct, flags)
