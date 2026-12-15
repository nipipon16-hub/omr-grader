"""ตั้งค่าจาก environment variables (ตั้งบนเซิร์ฟเวอร์ตอน deploy)"""
import os
import secrets

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./omr.db")
# Render/Heroku ให้ postgres:// มา แต่ SQLAlchemy ต้องการ postgresql+psycopg://
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql+psycopg://", 1)
elif DATABASE_URL.startswith("postgresql://"):
    DATABASE_URL = DATABASE_URL.replace("postgresql://", "postgresql+psycopg://", 1)

SECRET_KEY = os.getenv("SECRET_KEY") or secrets.token_urlsafe(32)  # ตั้งค่าจริงตอน deploy!
TOKEN_DAYS = int(os.getenv("TOKEN_DAYS", "30"))
MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "12"))
CORS_ORIGINS = [o for o in os.getenv("CORS_ORIGINS", "*").split(",") if o]
