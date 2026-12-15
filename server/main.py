"""API หลังบ้านแอปตรวจข้อสอบ — รัน: uvicorn server.main:app --reload
เอกสาร API อัตโนมัติ: /docs
"""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import CORS_ORIGINS
from .db import Base, engine
from .routers import auth, exams, submissions

Base.metadata.create_all(engine)

app = FastAPI(title="OMR Grader API", version="1.0.0",
              description="ตรวจข้อสอบจากกระดาษคำตอบ — ครูแต่ละคนเห็นเฉพาะข้อมูลของตัวเอง")
app.add_middleware(CORSMiddleware, allow_origins=CORS_ORIGINS, allow_methods=["*"],
                   allow_headers=["*"], allow_credentials=False)
app.include_router(auth.router)
app.include_router(exams.router)
app.include_router(submissions.router)


@app.get("/health", tags=["ระบบ"])
def health():
    return {"status": "ok"}
