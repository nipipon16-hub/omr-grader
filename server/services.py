"""เชื่อมฐานข้อมูลกับแพ็กเกจ omr: สร้าง layout/เฉลย, สแกน, คิดคะแนนใหม่"""
from __future__ import annotations

import cv2
import numpy as np
from fastapi import HTTPException

from omr.answer_key import AnswerKey
from omr.grader import grade
from omr.layout import SheetLayout
from omr.reader import QuestionRead, SheetRead, Status, read_sheet
from omr.scanner import SheetNotFoundError, warp_sheet

from .models import Exam, Submission

THAI = "กขคงจ"
LATIN = "ABCDE"


def layout_of(exam: Exam) -> SheetLayout:
    return SheetLayout.auto(exam.num_questions, exam.num_choices, exam.num_sets)


def set_names(exam: Exam) -> list[str]:
    return list("ABCD"[:exam.num_sets])


# ---------- answer key ----------
def parse_key(exam: Exam, raw: dict[str, str]) -> dict[str, list[list[int]]]:
    out = {}
    for name, text in raw.items():
        name = name.upper()
        if name not in set_names(exam):
            raise HTTPException(422, f"ไม่มีชุด {name} (การสอบนี้มี {', '.join(set_names(exam))})")
        try:
            parsed = AnswerKey.parse(text)
        except ValueError as e:
            raise HTTPException(422, f"เฉลยชุด {name}: {e}")
        if len(parsed) != exam.num_questions:
            raise HTTPException(422, f"เฉลยชุด {name} มี {len(parsed)} ข้อ แต่การสอบมี {exam.num_questions} ข้อ")
        for i, s in enumerate(parsed):
            if not s or max(s) >= exam.num_choices:
                raise HTTPException(422, f"เฉลยชุด {name} ข้อ {i + 1} ไม่ถูกต้อง")
        out[name] = [sorted(s) for s in parsed]
    return out


def key_to_text(stored: dict) -> dict[str, str]:
    return {k: " ".join("/".join(THAI[c] for c in s) for s in v) for k, v in stored.items()}


def answer_key_of(exam: Exam) -> AnswerKey:
    if not exam.answer_key:
        raise HTTPException(409, "ยังไม่ได้ใส่เฉลย")
    if exam.points is not None and len(exam.points) != exam.num_questions:
        raise HTTPException(422, "จำนวนคะแนนต่อข้อไม่ตรงกับจำนวนข้อ")
    return AnswerKey({k: [frozenset(s) for s in v] for k, v in exam.answer_key.items()},
                     points=exam.points, dropped={q - 1 for q in exam.dropped})


def parse_choice(exam: Exam, s: str | None) -> int | None:
    if s is None or s == "":
        return None
    s = s.strip().upper()
    for alphabet in (THAI, LATIN):
        if s in alphabet[:exam.num_choices]:
            return alphabet.index(s)
    raise HTTPException(422, f"ตัวเลือก '{s}' ไม่ถูกต้อง")


# ---------- image ----------
def decode_image(data: bytes) -> np.ndarray:
    img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        raise HTTPException(415, "อ่านไฟล์ภาพไม่ได้ (รองรับ JPG/PNG/WEBP)")
    # ภาพจากมือถือใหญ่มาก ย่อให้ด้านยาวไม่เกิน 2400px ประหยัดเวลา
    h, w = img.shape[:2]
    s = 2400 / max(h, w)
    if s < 1:
        img = cv2.resize(img, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    return img


def scan(exam: Exam, data: bytes) -> tuple[SheetRead, bytes]:
    layout = layout_of(exam)
    try:
        warped = warp_sheet(decode_image(data), layout)
    except SheetNotFoundError as e:
        raise HTTPException(422, f"หากระดาษคำตอบไม่เจอ: {e} — ถ่ายใหม่ให้เห็นมุมดำครบ 4 มุม")
    read = read_sheet(warped, layout)
    ok, jpg = cv2.imencode(".jpg", warped, [cv2.IMWRITE_JPEG_QUALITY, 80])
    return read, jpg.tobytes()


def read_to_json(r: SheetRead) -> dict:
    return {"answers": [{"s": a.status.value, "c": a.choice} for a in r.answers],
            "student_id": r.student_id, "id_ok": r.id_ok, "set": r.exam_set, "set_ok": r.set_ok}


def json_to_read(d: dict) -> SheetRead:
    return SheetRead(d["student_id"], d["id_ok"], d["set"], d["set_ok"],
                     [QuestionRead(Status(a["s"]), a["c"], []) for a in d["answers"]])


# ---------- grading ----------
def regrade(sub: Submission, exam: Exam) -> None:
    read = json_to_read(sub.read)
    read.student_id = sub.student_id                     # ครูอาจแก้รหัสเอง
    read.id_ok = read.id_ok or "?" not in sub.student_id
    ov = {int(k) - 1: v for k, v in (sub.overrides or {}).items()}
    g = grade(read, answer_key_of(exam), ov)
    sub.exam_set, sub.score, sub.max_score = g.exam_set, g.score, g.max_score
    sub.chosen, sub.correct, sub.flags = g.chosen, g.correct, g.flags
    sub.needs_review = g.needs_review


def review_questions(sub: Submission) -> list[int]:
    done = {int(k) for k in (sub.overrides or {})}
    return [i + 1 for i, a in enumerate(sub.read["answers"])
            if a["s"] in (Status.MULTIPLE.value, Status.UNCERTAIN.value) and i + 1 not in done]


def submission_out(sub: Submission, detail: bool = False, duplicate_of: int | None = None) -> dict:
    out = {"id": sub.id, "student_id": sub.student_id, "exam_set": sub.exam_set,
           "score": sub.score, "max_score": sub.max_score,
           "percent": round(100 * sub.score / sub.max_score, 1) if sub.max_score else 0.0,
           "needs_review": sub.needs_review, "flags": sub.flags,
           "review_questions": review_questions(sub), "created_at": sub.created_at,
           "duplicate_of": duplicate_of}
    if detail:
        ov = sub.overrides or {}
        out["questions"] = [
            {"question": i + 1, "status": sub.read["answers"][i]["s"],
             "chosen": None if c is None else THAI[c], "correct": ok, "overridden": str(i + 1) in ov}
            for i, (c, ok) in enumerate(zip(sub.chosen, sub.correct))]
    return out
