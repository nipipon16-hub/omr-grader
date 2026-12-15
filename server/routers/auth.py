from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Teacher
from ..schemas import LoginIn, SignupIn, TeacherOut, TeacherUpdate, TokenOut
from ..security import create_token, current_teacher, hash_password, verify_password

router = APIRouter(prefix="/auth", tags=["สมาชิก"])


def _token(t: Teacher) -> TokenOut:
    return TokenOut(access_token=create_token(t.id), teacher=TeacherOut.model_validate(t))


@router.post("/signup", response_model=TokenOut, status_code=201)
def signup(body: SignupIn, db: Session = Depends(get_db)):
    email = body.email.lower()
    if db.scalar(select(Teacher).where(Teacher.email == email)):
        raise HTTPException(409, "อีเมลนี้สมัครไว้แล้ว")
    t = Teacher(email=email, name=body.name.strip(), school=body.school.strip(),
                password_hash=hash_password(body.password))
    db.add(t)
    db.commit()
    return _token(t)


@router.post("/login", response_model=TokenOut)
def login(body: LoginIn, db: Session = Depends(get_db)):
    t = db.scalar(select(Teacher).where(Teacher.email == body.email.lower()))
    if not t or not verify_password(body.password, t.password_hash):
        raise HTTPException(401, "อีเมลหรือรหัสผ่านไม่ถูกต้อง")
    return _token(t)


@router.get("/me", response_model=TeacherOut)
def me(t: Teacher = Depends(current_teacher)):
    return t


@router.patch("/me", response_model=TeacherOut)
def update_me(body: TeacherUpdate, t: Teacher = Depends(current_teacher), db: Session = Depends(get_db)):
    if body.name is not None:
        t.name = body.name.strip()
    if body.school is not None:
        t.school = body.school.strip()
    if body.password is not None:
        t.password_hash = hash_password(body.password)
    db.commit()
    return t


@router.delete("/me", status_code=204)
def delete_me(t: Teacher = Depends(current_teacher), db: Session = Depends(get_db)):
    """ลบบัญชีและข้อมูลทั้งหมด (สิทธิ์ตาม PDPA)"""
    db.delete(t)
    db.commit()
