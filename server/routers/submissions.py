import cv2
import numpy as np
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from omr.pipeline import ScanResult, annotate

from .. import services as svc
from ..db import get_db
from ..models import Exam, Submission, Teacher
from ..schemas import OverrideIn, StudentIdIn, SubmissionOut
from ..security import current_teacher
from .exams import own_exam, read_upload

router = APIRouter(tags=["ผลตรวจ"])


def own_submission(sub_id: int, t: Teacher, db: Session) -> Submission:
    s = db.get(Submission, sub_id)
    if s is None or s.exam.teacher_id != t.id:
        raise HTTPException(404, "ไม่พบผลตรวจ")
    return s


@router.post("/exams/{exam_id}/scan", response_model=SubmissionOut, status_code=201)
async def scan_sheet(exam_id: int, file: UploadFile = File(...),
                     replace: bool = Query(False, description="สแกนซ้ำรหัสเดิม → แทนที่ของเดิม"),
                     t: Teacher = Depends(current_teacher), db: Session = Depends(get_db)):
    """ส่งภาพกระดาษคำตอบ 1 แผ่น → คะแนน + ข้อที่ต้องให้ครูตรวจ"""
    e = own_exam(exam_id, t, db)
    svc.answer_key_of(e)                                  # ต้องมีเฉลยก่อน
    read, jpg = svc.scan(e, await read_upload(file))
    existing = db.scalar(select(Submission).where(Submission.exam_id == e.id,
                                                  Submission.student_id == read.student_id))
    if existing and not replace:
        raise HTTPException(409, {"message": f"รหัส {read.student_id} สแกนไปแล้ว",
                                  "existing_id": existing.id})
    sub = existing or Submission(exam_id=e.id, student_id=read.student_id)
    sub.read, sub.overrides, sub.image = svc.read_to_json(read), {}, jpg
    sub.student_id = read.student_id
    svc.regrade(sub, e)
    if existing is None:
        db.add(sub)
    db.commit()
    return svc.submission_out(sub, detail=True)


@router.get("/exams/{exam_id}/submissions", response_model=list[SubmissionOut])
def list_submissions(exam_id: int, review_only: bool = False, t: Teacher = Depends(current_teacher),
                     db: Session = Depends(get_db)):
    e = own_exam(exam_id, t, db)
    q = select(Submission).where(Submission.exam_id == e.id).order_by(Submission.student_id)
    if review_only:
        q = q.where(Submission.needs_review.is_(True))
    return [svc.submission_out(s) for s in db.scalars(q)]


@router.get("/submissions/{sub_id}", response_model=SubmissionOut)
def get_submission(sub_id: int, t: Teacher = Depends(current_teacher), db: Session = Depends(get_db)):
    return svc.submission_out(own_submission(sub_id, t, db), detail=True)


@router.post("/submissions/{sub_id}/override", response_model=SubmissionOut)
def override_answer(sub_id: int, body: OverrideIn, t: Teacher = Depends(current_teacher),
                    db: Session = Depends(get_db)):
    """ครูยืนยัน/แก้คำตอบข้อที่แอปไม่แน่ใจ"""
    s = own_submission(sub_id, t, db)
    e = s.exam
    if body.question > e.num_questions:
        raise HTTPException(422, "เลขข้อเกินจำนวนข้อ")
    ov = dict(s.overrides or {})
    ov[str(body.question)] = svc.parse_choice(e, body.choice)
    s.overrides = ov
    svc.regrade(s, e)
    db.commit()
    return svc.submission_out(s, detail=True)


@router.post("/submissions/{sub_id}/student-id", response_model=SubmissionOut)
def fix_student_id(sub_id: int, body: StudentIdIn, t: Teacher = Depends(current_teacher),
                   db: Session = Depends(get_db)):
    """แก้รหัสนักเรียนเมื่อเด็กฝนรหัสผิด/ไม่ครบ"""
    s = own_submission(sub_id, t, db)
    clash = db.scalar(select(Submission).where(Submission.exam_id == s.exam_id,
                                               Submission.student_id == body.student_id,
                                               Submission.id != s.id))
    if clash:
        raise HTTPException(409, f"รหัส {body.student_id} มีอยู่แล้ว")
    s.student_id = body.student_id
    svc.regrade(s, s.exam)
    db.commit()
    return svc.submission_out(s, detail=True)


@router.delete("/submissions/{sub_id}", status_code=204)
def delete_submission(sub_id: int, t: Teacher = Depends(current_teacher), db: Session = Depends(get_db)):
    db.delete(own_submission(sub_id, t, db))
    db.commit()


@router.get("/submissions/{sub_id}/image.jpg", response_class=Response,
            responses={200: {"content": {"image/jpeg": {}}}})
def submission_image(sub_id: int, annotated: bool = True, t: Teacher = Depends(current_teacher),
                     db: Session = Depends(get_db)):
    """ภาพกระดาษที่ตรวจแล้ว (เขียว=ถูก แดง=ผิด ฟ้า=เฉลย ?=ต้องตรวจ)"""
    s = own_submission(sub_id, t, db)
    if not s.image:
        raise HTTPException(404, "ไม่มีภาพ")
    if not annotated:
        return Response(s.image, media_type="image/jpeg")
    e = s.exam
    warped = cv2.imdecode(np.frombuffer(s.image, np.uint8), cv2.IMREAD_GRAYSCALE)
    read = svc.json_to_read(s.read)
    read.warped = warped
    from omr.grader import GradeResult
    g = GradeResult(s.student_id, s.exam_set, s.score, s.max_score, s.chosen, s.correct, s.flags)
    img = annotate(ScanResult(read, g), svc.layout_of(e), svc.answer_key_of(e))
    ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 85])
    return Response(buf.tobytes(), media_type="image/jpeg")
