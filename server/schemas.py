from datetime import datetime

from pydantic import BaseModel, EmailStr, Field, field_validator


# ---------- auth ----------
class SignupIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    name: str = Field(min_length=1, max_length=120)
    school: str = Field(default="", max_length=200)


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class TeacherOut(BaseModel):
    id: int
    email: str
    name: str
    school: str
    model_config = {"from_attributes": True}


class TeacherUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    school: str | None = Field(default=None, max_length=200)
    password: str | None = Field(default=None, min_length=8, max_length=128)


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    teacher: TeacherOut


# ---------- exams ----------
class ExamIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    num_questions: int = Field(ge=1, le=100)
    num_choices: int = Field(default=4, ge=2, le=5)
    num_sets: int = Field(default=1, ge=1, le=4)
    # เฉลยแบบสตริง เช่น {"A": "ABCD A/C ..."} หรือ "กขคง"
    answer_key: dict[str, str] = Field(default_factory=dict)
    points: list[float] | None = None
    dropped: list[int] = Field(default_factory=list, description="เลขข้อ (เริ่ม 1) ที่ให้คะแนนฟรี")


class ExamUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    answer_key: dict[str, str] | None = None
    points: list[float] | None = None
    dropped: list[int] | None = None


class ExamOut(BaseModel):
    id: int
    name: str
    num_questions: int
    num_choices: int
    num_sets: int
    answer_key: dict[str, str]
    points: list[float] | None
    dropped: list[int]
    created_at: datetime
    scanned: int = 0
    needs_review: int = 0


# ---------- submissions ----------
class QuestionOut(BaseModel):
    question: int
    status: str
    chosen: str | None
    correct: bool
    overridden: bool


class SubmissionOut(BaseModel):
    id: int
    student_id: str
    exam_set: str
    score: float
    max_score: float
    percent: float
    needs_review: bool
    flags: list[str]
    review_questions: list[int]
    questions: list[QuestionOut] | None = None
    created_at: datetime
    duplicate_of: int | None = None


class OverrideIn(BaseModel):
    question: int = Field(ge=1)
    choice: str | None = Field(description="ก/ข/ค/ง หรือ A-D หรือ null = ไม่ให้คะแนน")


class StudentIdIn(BaseModel):
    student_id: str = Field(pattern=r"^\d{1,20}$")


class SummaryOut(BaseModel):
    count: int
    mean: float
    sd: float
    median: float
    min: float
    max: float
    max_score: float
    items: list[dict]
