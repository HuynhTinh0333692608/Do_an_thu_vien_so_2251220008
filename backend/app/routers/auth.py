import re
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user
from ..models import User
from ..security import create_access_token, hash_password, verify_password
from ..services.circulation import check_auto_unlock
from ..services.serializers import user_out

router = APIRouter(prefix="/auth", tags=["Auth & RBAC"])
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _check_password(v: str) -> str:
    if len(v.encode("utf-8")) > 72:
        raise ValueError("Mật khẩu tối đa 72 byte")
    return v


class RegisterIn(BaseModel):
    name: str = Field(min_length=2, max_length=150)
    email: str = Field(max_length=190)
    code: str = Field(min_length=3, max_length=50)
    userType: Literal["student", "lecturer"] = "student"
    password: str = Field(min_length=6, max_length=72)

    @field_validator("email")
    @classmethod
    def _email(cls, v: str) -> str:
        v = v.strip().lower()
        if not EMAIL_RE.match(v):
            raise ValueError("Email không hợp lệ")
        return v

    @field_validator("password")
    @classmethod
    def _pw(cls, v: str) -> str:
        return _check_password(v)


class LoginIn(BaseModel):
    identifier: str = Field(min_length=1)
    password: str = Field(min_length=1)


class ProfileIn(BaseModel):
    name: str = Field(min_length=2, max_length=150)


class PasswordIn(BaseModel):
    currentPassword: str
    newPassword: str = Field(min_length=6, max_length=72)

    @field_validator("newPassword")
    @classmethod
    def _pw(cls, v: str) -> str:
        return _check_password(v)


def _session(user: User) -> dict:
    return {"accessToken": create_access_token(user.id, user.role), "user": user_out(user)}


@router.post("/register", status_code=201)
def register(data: RegisterIn, db: Session = Depends(get_db)):
    """Đăng ký tài khoản Độc giả (sinh viên / giảng viên). Tài khoản Thủ thư & Admin do Admin tạo."""
    code = data.code.strip().upper()
    if db.scalar(select(User).where(User.email == data.email)):
        raise HTTPException(400, "Email này đã được đăng ký.")
    if db.scalar(select(User).where(func.upper(User.code) == code)):
        raise HTTPException(400, "Mã sinh viên/giảng viên này đã được đăng ký.")
    user = User(
        full_name=data.name.strip(),
        email=data.email,
        code=code,
        password_hash=hash_password(data.password),
        role="reader",
        user_type=data.userType,
        status="active",
    )
    db.add(user)
    db.commit()
    return _session(user)


@router.post("/login")
def login(data: LoginIn, db: Session = Depends(get_db)):
    ident = data.identifier.strip()
    user = db.scalar(select(User).where(or_(User.email == ident.lower(), func.upper(User.code) == ident.upper())))
    if not user or not verify_password(data.password, user.password_hash):
        raise HTTPException(401, "Thông tin đăng nhập không chính xác.")
    check_auto_unlock(db, user)
    db.commit()
    if user.status == "locked":
        until = f" đến ngày {user.locked_until.strftime('%d/%m/%Y')}" if user.locked_until else ""
        reason = f" Lý do: {user.lock_reason}." if user.lock_reason else ""
        raise HTTPException(403, f"Tài khoản đang bị đình chỉ{until}.{reason}")
    return _session(user)


@router.get("/me")
def me(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    check_auto_unlock(db, user)
    db.commit()
    return user_out(user)


@router.put("/me")
def update_me(data: ProfileIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    user.full_name = data.name.strip()
    db.commit()
    return user_out(user)


@router.post("/change-password")
def change_password(data: PasswordIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not verify_password(data.currentPassword, user.password_hash):
        raise HTTPException(400, "Mật khẩu hiện tại không đúng.")
    user.password_hash = hash_password(data.newPassword)
    db.commit()
    return {"message": "Đã đổi mật khẩu."}
