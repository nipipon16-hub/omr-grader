"""ตารางฐานข้อมูล: ครู → การสอบ → ผลตรวจ (ทุกอย่างผูกกับ teacher_id)"""
from datetime import datetime, timezone

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Integer, LargeBinary, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def _now():
    return datetime.now(timezone.utc)


class Teacher(Base):
    __tablename__ = "teachers"
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120))
    school: Mapped[str] = mapped_column(String(200), default="")
    password_hash: Mapped[str] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    exams: Mapped[list["Exam"]] = relationship(back_populates="teacher", cascade="all, delete-orphan")


class Exam(Base):
    __tablename__ = "exams"
    id: Mapped[int] = mapped_column(primary_key=True)
    teacher_id: Mapped[int] = mapped_column(ForeignKey("teachers.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(200))
    num_questions: Mapped[int] = mapped_column(Integer)
    num_choices: Mapped[int] = mapped_column(Integer, default=4)
    num_sets: Mapped[int] = mapped_column(Integer, default=1)
    # {"A": [[0], [1, 2], ...]} — ข้อหนึ่งถูกได้หลายตัวเลือก
    answer_key: Mapped[dict] = mapped_column(JSON, default=dict)
    points: Mapped[list | None] = mapped_column(JSON, nullable=True)
    dropped: Mapped[list] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    teacher: Mapped[Teacher] = relationship(back_populates="exams")
    submissions: Mapped[list["Submission"]] = relationship(back_populates="exam", cascade="all, delete-orphan")


class Submission(Base):
    __tablename__ = "submissions"
    __table_args__ = (UniqueConstraint("exam_id", "student_id"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    exam_id: Mapped[int] = mapped_column(ForeignKey("exams.id", ondelete="CASCADE"), index=True)
    student_id: Mapped[str] = mapped_column(String(20))
    exam_set: Mapped[str] = mapped_column(String(4))
    score: Mapped[float] = mapped_column(Float)
    max_score: Mapped[float] = mapped_column(Float)
    chosen: Mapped[list] = mapped_column(JSON)        # คำตอบที่ใช้คิดคะแนน
    correct: Mapped[list] = mapped_column(JSON)
    read: Mapped[dict] = mapped_column(JSON)          # สิ่งที่ OMR อ่านได้ (ไว้คิดคะแนนใหม่เมื่อแก้เฉลย)
    overrides: Mapped[dict] = mapped_column(JSON, default=dict)  # ครูแก้ {ข้อ: ตัวเลือก}
    flags: Mapped[list] = mapped_column(JSON, default=list)
    needs_review: Mapped[bool] = mapped_column(Boolean, default=False)
    image: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)  # ภาพที่ warp แล้ว (JPEG)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, onupdate=_now)
    exam: Mapped[Exam] = relationship(back_populates="submissions")
