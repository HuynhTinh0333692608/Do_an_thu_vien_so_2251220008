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
    currentPassword: str = ""
    newPassword: str = Field(min_length=6, max_length=72)

    @field_validator("newPassword")
    @classmethod
    def _pw(cls, v: str) -> str:
        return _check_password(v)


def _session(user: User) -> dict:
    return {"accessToken": create_access_token(user.id, user.role), "user": user_out(user)}


@router.post("/register", status_code=403)
def register():
    """Hệ thống sử dụng danh sách tài khoản nội bộ nhà trường (MSSV / Mã GV), không hỗ trợ tự đăng ký."""
    raise HTTPException(
        403,
        "Hệ thống chỉ sử dụng tài khoản nội bộ nhà trường (MSSV / Mã GV). Vui lòng đăng nhập bằng mã số đã được cấp.",
    )


@router.post("/login")
def login(data: LoginIn, db: Session = Depends(get_db)):
    ident = data.identifier.strip()
    user = db.scalar(select(User).where(or_(func.upper(User.code) == ident.upper(), User.email == ident.lower())))
    if not user or not verify_password(data.password, user.password_hash):
        raise HTTPException(401, "Mã số hoặc mật khẩu không chính xác.")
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
    if user.must_change_password:
        # Lần đầu đăng nhập: không bắt nhập lại mật khẩu mặc định (nhưng vẫn kiểm tra nếu client có gửi)
        if data.currentPassword and not verify_password(data.currentPassword, user.password_hash):
            raise HTTPException(400, "Mật khẩu hiện tại không đúng.")
    else:
        if not data.currentPassword or not verify_password(data.currentPassword, user.password_hash):
            raise HTTPException(400, "Mật khẩu hiện tại không đúng.")
    if verify_password(data.newPassword, user.password_hash):
        raise HTTPException(400, "Mật khẩu mới không được trùng với mật khẩu hiện tại.")
    user.password_hash = hash_password(data.newPassword)
    user.must_change_password = False
    db.commit()
    return {"message": "Đã đổi mật khẩu thành công.", "user": user_out(user)}


@router.post("/skip-first-password")
def skip_first_password(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Cho phép người dùng bỏ qua bước đổi mật khẩu lần đầu để vào hệ thống ngay."""
    user.must_change_password = False
    db.commit()
    return {"message": "Đã bỏ qua đổi mật khẩu lần đầu. Bạn có thể đổi mật khẩu bất cứ lúc nào trong Hồ sơ cá nhân.", "user": user_out(user)}
