import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .database import get_db
from .models import User
from .security import decode_token

bearer = HTTPBearer(auto_error=False)


def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> User:
    if not creds:
        raise HTTPException(status_code=401, detail="Bạn chưa đăng nhập.")
    try:
        payload = decode_token(creds.credentials)
        user = db.get(User, int(payload["sub"]))
    except (jwt.PyJWTError, KeyError, ValueError):
        raise HTTPException(status_code=401, detail="Phiên đăng nhập không hợp lệ hoặc đã hết hạn.")
    if not user:
        raise HTTPException(status_code=401, detail="Tài khoản không còn tồn tại.")
    return user


def require_roles(*roles: str):
    def checker(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(status_code=403, detail="Bạn không có quyền thực hiện thao tác này.")
        return user

    return checker


def ensure_active(user: User) -> None:
    if user.status == "locked":
        raise HTTPException(
            status_code=400,
            detail="Tài khoản đang bị đình chỉ do vi phạm. Vui lòng liên hệ thủ thư hoặc quản trị viên.",
        )


reader_or_staff = Depends(get_current_user)
staff_only = Depends(require_roles("librarian", "admin"))
librarian_only = Depends(require_roles("librarian", "admin"))
admin_only = Depends(require_roles("admin"))
