"""รหัสผ่าน (bcrypt) + token (JWT) + ดึงครูที่ล็อกอินอยู่"""
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .config import SECRET_KEY, TOKEN_DAYS
from .db import get_db
from .models import Teacher

_bearer = HTTPBearer(auto_error=False)


def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode()[:72], bcrypt.gensalt()).decode()


def verify_password(pw: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(pw.encode()[:72], hashed.encode())
    except ValueError:
        return False


def create_token(teacher_id: int) -> str:
    now = datetime.now(timezone.utc)
    return jwt.encode({"sub": str(teacher_id), "iat": now, "exp": now + timedelta(days=TOKEN_DAYS)},
                      SECRET_KEY, algorithm="HS256")


def current_teacher(cred: HTTPAuthorizationCredentials | None = Depends(_bearer),
                    db: Session = Depends(get_db)) -> Teacher:
    err = HTTPException(status.HTTP_401_UNAUTHORIZED, "กรุณาเข้าสู่ระบบ",
                        headers={"WWW-Authenticate": "Bearer"})
    if cred is None:
        raise err
    try:
        payload = jwt.decode(cred.credentials, SECRET_KEY, algorithms=["HS256"])
        teacher = db.get(Teacher, int(payload["sub"]))
    except (jwt.PyJWTError, KeyError, ValueError):
        raise err
    if teacher is None:
        raise err
    return teacher
