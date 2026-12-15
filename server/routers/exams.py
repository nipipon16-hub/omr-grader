import io

import cv2
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import Response, StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from omr import analytics, exporter
from omr.generator import render_sheet
from omr.grader import GradeResult
from omr.reader import Status

from .. import services as svc
from ..config import MAX_UPLOAD_MB
from ..db import get_db
from ..models import Exam, Submission, Teacher
from ..schemas import ExamIn, ExamOut, ExamUpdate, SummaryOut
from ..security import current_teacher

router = APIRouter(prefix="/exams", tags=["การสอบ"])


def own_exam(exam_id: int, t: Teacher, db: Session) -> Exam:
    """ดึงการสอบเฉพาะของครูคนนี้ — ของคนอื่นตอบ 404 เหมือนไม่มีอยู่"""
    exam = db.get(Exam, exam_id)
    if exam is None or exam.teacher_id != t.id:
        raise HTTPException(404, "ไม่พบการสอบ")
    return exam


async def read_upload(f: UploadFile) -> bytes:
    data = await f.read(MAX_UPLOAD_MB * 1024 * 1024 + 1)
    if len(data) > MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(413, f"ไฟล์ใหญ่เกิน {MAX_UPLOAD_MB} MB")
    return data


def exam_out(e: Exam, db: Session) -> ExamOut:
    scanned = db.scalar(select(func.count(Submission.id)).where(Submission.exam_id == e.id))
    review = db.scalar(select(func.count(Submission.id)).where(
        Submission.exam_id == e.id, Submission.needs_review.is_(True)))
    return ExamOut(id=e.id, name=e.name, num_questions=e.num_questions, num_choices=e.num_choices,
                   num_sets=e.num_sets, answer_key=svc.key_to_text(e.answer_key or {}),
                   points=e.points, dropped=e.dropped or [], created_at=e.created_at,
                   scanned=scanned, needs_review=int(review))


def _apply(e: Exam, answer_key, points, dropped):
    if answer_key is not None:
        e.answer_key = svc.parse_key(e, answer_key)
    if points is not None:
        if len(points) != e.num_questions or any(p < 0 for p in points):
            raise HTTPException(422, "คะแนนต่อข้อต้องมีเท่าจำนวนข้อ และไม่ติดลบ")
        e.points = points
    if dropped is not None:
        if any(not 1 <= q <= e.num_questions for q in dropped):
            raise HTTPException(422, "เลขข้อที่ตัดทิ้งอยู่นอกช่วง")
        e.dropped = sorted(set(dropped))


@router.get("", response_model=list[ExamOut])
def list_exams(t: Teacher = Depends(current_teacher), db: Session = Depends(get_db)):
    exams = db.scalars(select(Exam).where(Exam.teacher_id == t.id).order_by(Exam.created_at.desc()))
    return [exam_out(e, db) for e in exams]


@router.post("", response_model=ExamOut, status_code=201)
def create_exam(body: ExamIn, t: Teacher = Depends(current_teacher), db: Session = Depends(get_db)):
    e = Exam(teacher_id=t.id, name=body.name.strip(), num_questions=body.num_questions,
             num_choices=body.num_choices, num_sets=body.num_sets, answer_key={}, dropped=[])
    _apply(e, body.answer_key or None, body.points, body.dropped)
    db.add(e)
    db.commit()
    return exam_out(e, db)


@router.get("/{exam_id}", response_model=ExamOut)
def get_exam(exam_id: int, t: Teacher = Depends(current_teacher), db: Session = Depends(get_db)):
    return exam_out(own_exam(exam_id, t, db), db)


@router.patch("/{exam_id}", response_model=ExamOut)
def update_exam(exam_id: int, body: ExamUpdate, t: Teacher = Depends(current_teacher),
                db: Session = Depends(get_db)):
    e = own_exam(exam_id, t, db)
    if body.name is not None:
        e.name = body.name.strip()
    _apply(e, body.answer_key, body.points, body.dropped)
    if e.answer_key:                      # แก้เฉลย → คิดคะแนนทุกคนใหม่
        for s in e.submissions:
            svc.regrade(s, e)
    db.commit()
    return exam_out(e, db)


@router.delete("/{exam_id}", status_code=204)
def delete_exam(exam_id: int, t: Teacher = Depends(current_teacher), db: Session = Depends(get_db)):
    db.delete(own_exam(exam_id, t, db))
    db.commit()


@router.get("/{exam_id}/sheet.png", response_class=Response,
            responses={200: {"content": {"image/png": {}}}})
def answer_sheet_png(exam_id: int, t: Teacher = Depends(current_teacher), db: Session = Depends(get_db)):
    e = own_exam(exam_id, t, db)
    ok, buf = cv2.imencode(".png", render_sheet(svc.layout_of(e), e.name[:40]))
    return Response(buf.tobytes(), media_type="image/png")


@router.get("/{exam_id}/sheet.pdf", response_class=Response,
            responses={200: {"content": {"application/pdf": {}}}})
def answer_sheet_pdf(exam_id: int, t: Teacher = Depends(current_teacher), db: Session = Depends(get_db)):
    from PIL import Image
    e = own_exam(exam_id, t, db)
    bio = io.BytesIO()
    Image.fromarray(render_sheet(svc.layout_of(e), "ANSWER SHEET")).save(bio, "PDF", resolution=150)
    return Response(bio.getvalue(), media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="answer-sheet-{e.id}.pdf"'})


@router.post("/{exam_id}/answer-key/scan", response_model=ExamOut)
async def scan_answer_key(exam_id: int, exam_set: str = Query("A"), file: UploadFile = File(...),
                          t: Teacher = Depends(current_teacher), db: Session = Depends(get_db)):
    """สแกนกระดาษคำตอบที่ครูฝนเฉลยไว้ → ตั้งเป็นเฉลยชุดนั้น"""
    e = own_exam(exam_id, t, db)
    read, _ = svc.scan(e, await read_upload(file))
    bad = [i + 1 for i, a in enumerate(read.answers) if a.status != Status.OK]
    if bad:
        raise HTTPException(422, f"อ่านเฉลยไม่ชัดในข้อ {', '.join(map(str, bad))} — ฝนให้ชัดแล้วสแกนใหม่")
    current = svc.key_to_text(e.answer_key or {})
    current[exam_set.upper()] = " ".join(svc.THAI[a.choice] for a in read.answers)
    e.answer_key = svc.parse_key(e, current)
    for s in e.submissions:
        svc.regrade(s, e)
    db.commit()
    return exam_out(e, db)


def _grades(e: Exam) -> list[GradeResult]:
    return [GradeResult(s.student_id, s.exam_set, s.score, s.max_score, s.chosen, s.correct, s.flags)
            for s in e.submissions]


@router.get("/{exam_id}/summary", response_model=SummaryOut)
def summary(exam_id: int, t: Teacher = Depends(current_teacher), db: Session = Depends(get_db)):
    e = own_exam(exam_id, t, db)
    grades = _grades(e)
    if not grades:
        raise HTTPException(409, "ยังไม่มีผลตรวจ")
    s = analytics.summarize(grades)
    items = [{"question": it.question, "p": it.p, "r": it.r, "blank": it.blank, "quality": it.quality,
              "choice_counts": dict(zip(svc.THAI, it.choice_counts))}
             for it in analytics.item_analysis(grades, e.num_choices)]
    return SummaryOut(count=s.count, mean=round(s.mean, 2), sd=round(s.sd, 2), median=s.median,
                      min=s.min, max=s.max, max_score=s.max_score, items=items)


@router.get("/{exam_id}/export.xlsx")
def export_xlsx(exam_id: int, t: Teacher = Depends(current_teacher), db: Session = Depends(get_db)):
    import tempfile
    e = own_exam(exam_id, t, db)
    grades = _grades(e)
    if not grades:
        raise HTTPException(409, "ยังไม่มีผลตรวจ")
    with tempfile.NamedTemporaryFile(suffix=".xlsx") as tmp:
        exporter.export_excel(tmp.name, grades, analytics.summarize(grades),
                              analytics.item_analysis(grades, e.num_choices), tuple(svc.THAI))
        data = open(tmp.name, "rb").read()
    return StreamingResponse(io.BytesIO(data),
                             media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                             headers={"Content-Disposition": f'attachment; filename="exam-{e.id}.xlsx"'})
