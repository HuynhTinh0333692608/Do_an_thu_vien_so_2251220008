import re
from datetime import date, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user, require_roles
from ..models import (
    Book, BookCopy, BorrowRecord, Category, Favorite, Holiday, Penalty, Reservation, SearchHistory, Shelf, SystemLog, User, utcnow,
)
from ..security import hash_password
from ..services import ai_extract, circulation
from ..services.audit import write_log
from ..services.serializers import borrow_out, log_out, user_out
from ..services.settings_service import DEFAULTS, get_settings, update_settings

router = APIRouter(prefix="/admin", tags=["Quản trị"], dependencies=[Depends(require_roles("admin"))])
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


# ---------------------------------------------------------------- Người dùng
class UserCreate(BaseModel):
    name: str = Field(min_length=2, max_length=150)
    email: str | None = None
    code: str = Field(min_length=2, max_length=50)
    role: Literal["reader", "librarian", "admin"] = "reader"
    type: Literal["student", "lecturer", "staff"] = "student"
    className: str = Field(default="", max_length=50)
    subject: str = Field(default="", max_length=120)
    mustChangePassword: bool = False
    password: str = Field(min_length=6, max_length=72)

    @field_validator("email")
    @classmethod
    def _email(cls, v: str | None) -> str | None:
        if v is None or not v.strip():
            return None
        v = v.strip().lower()
        if not EMAIL_RE.match(v):
            raise ValueError("Email không hợp lệ")
        return v


class UserUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=150)
    email: str | None = None
    code: str | None = Field(default=None, min_length=2, max_length=50)
    role: Literal["reader", "librarian", "admin"] | None = None
    type: Literal["student", "lecturer", "staff"] | None = None
    className: str | None = Field(default=None, max_length=50)
    subject: str | None = Field(default=None, max_length=120)
    mustChangePassword: bool | None = None
    status: Literal["active", "locked"] | None = None
    lockWeeks: int | None = Field(default=None, ge=0, le=52)
    lockReason: str | None = Field(default=None, max_length=255)
    password: str | None = Field(default=None, min_length=6, max_length=72)


def _normalize_type(role: str, utype: str) -> str:
    if role == "reader":
        return "student" if utype == "staff" else utype
    return "staff"


@router.get("/users")
def list_users(db: Session = Depends(get_db)):
    return [user_out(u) for u in db.scalars(select(User).order_by(User.id)).all()]


@router.post("/users", status_code=201)
def create_user(data: UserCreate, db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    code = data.code.strip().upper()
    email = data.email or f"{code.lower()}@dau.edu.vn"
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(400, "Email đã tồn tại.")
    if db.scalar(select(User).where(func.upper(User.code) == code)):
        raise HTTPException(400, "Mã người dùng đã tồn tại.")
    u = User(
        full_name=data.name.strip(),
        email=email,
        code=code,
        password_hash=hash_password(data.password),
        role=data.role,
        user_type=_normalize_type(data.role, data.type),
        class_name=data.className.strip(),
        subject=data.subject.strip(),
        must_change_password=bool(data.mustChangePassword),
        status="active",
    )
    db.add(u)
    db.flush()
    write_log(db, me, "CREATE_USER", u.code, f"Tạo tài khoản {u.full_name} ({u.role})")
    db.commit()
    return user_out(u)


@router.put("/users/{user_id}")
def update_user(user_id: int, data: UserUpdate, db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    u = db.get(User, user_id)
    if not u:
        raise HTTPException(404, "Không tìm thấy người dùng.")
    if u.id == me.id and (data.role not in (None, u.role) or data.status == "locked"):
        raise HTTPException(400, "Không thể tự đổi vai trò hoặc tự khóa tài khoản đang đăng nhập.")
    if data.email is not None:
        email = data.email.strip().lower()
        if not EMAIL_RE.match(email):
            raise HTTPException(400, "Email không hợp lệ.")
        if db.scalar(select(User).where(User.email == email, User.id != u.id)):
            raise HTTPException(400, "Email đã tồn tại.")
        u.email = email
    if data.code is not None:
        code = data.code.strip().upper()
        if db.scalar(select(User).where(func.upper(User.code) == code, User.id != u.id)):
            raise HTTPException(400, "Mã người dùng đã tồn tại.")
        u.code = code
    if data.name is not None:
        u.full_name = data.name.strip()
    if data.className is not None:
        u.class_name = data.className.strip()
    if data.subject is not None:
        u.subject = data.subject.strip()
    if data.mustChangePassword is not None:
        u.must_change_password = bool(data.mustChangePassword)
    if data.role is not None:
        u.role = data.role
    if data.type is not None or data.role is not None:
        u.user_type = _normalize_type(u.role, data.type or u.user_type)
    if data.status == "locked":
        u.status = "locked"
        u.locked_until = utcnow() + timedelta(weeks=data.lockWeeks) if data.lockWeeks else None
        u.lock_reason = (data.lockReason or "").strip() or "Vi phạm nội quy thư viện"
        write_log(
            db, me, "LOCK_USER", u.code,
            f"Khóa {data.lockWeeks} tuần – {u.lock_reason}" if data.lockWeeks else f"Khóa vô thời hạn – {u.lock_reason}",
        )
    elif data.status == "active":
        u.status = "active"
        u.locked_until = None
        u.lock_reason = None
        write_log(db, me, "UNLOCK_USER", u.code, f"Mở khóa tài khoản {u.full_name}")
    else:
        write_log(db, me, "UPDATE_USER", u.code, f"Cập nhật thông tin / phân quyền ({u.role})")
    if data.password:
        u.password_hash = hash_password(data.password)
    db.commit()
    return user_out(u)


@router.delete("/users/{user_id}")
def delete_user(user_id: int, db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    u = db.get(User, user_id)
    if not u:
        raise HTTPException(404, "Không tìm thấy người dùng.")
    if u.id == me.id:
        raise HTTPException(400, "Không thể xóa tài khoản đang đăng nhập.")
    if circulation.used_quota(db, u.id) > 0:
        raise HTTPException(400, "Người dùng còn sách đang mượn/giữ chỗ, không thể xóa.")
    has_history = (
        db.scalar(select(BorrowRecord.id).where((BorrowRecord.user_id == u.id) | (BorrowRecord.librarian_id == u.id)).limit(1))
        or db.scalar(select(Penalty.id).where(Penalty.user_id == u.id).limit(1))
        or db.scalar(select(Reservation.id).where(Reservation.user_id == u.id).limit(1))
    )
    if has_history:
        raise HTTPException(400, "Người dùng đã có lịch sử mượn trả nên không thể xóa; hãy khóa tài khoản thay vì xóa.")
    for model in (SearchHistory, Favorite):
        for row in db.scalars(select(model).where(model.user_id == u.id)).all():
            db.delete(row)
    code, name = u.code, u.full_name
    db.delete(u)
    write_log(db, me, "DELETE_USER", code, f"Xóa tài khoản {name}")
    db.commit()
    return {"message": "Đã xóa người dùng."}


# ---------------------------------------------------------------- Kệ sách & chuyên ngành
class ShelfIn(BaseModel):
    code: str = Field(min_length=1, max_length=30)
    floor: int = Field(ge=0, le=100)
    aisle: str = Field(default="", max_length=30)
    categoryId: int | None = None
    capacity: int = Field(ge=1, le=100000)


@router.post("/shelves", status_code=201)
def create_shelf(data: ShelfIn, db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    code = data.code.strip().upper()
    if db.scalar(select(Shelf).where(func.upper(Shelf.code) == code)):
        raise HTTPException(400, "Mã kệ đã tồn tại.")
    s = Shelf(code=code, floor=data.floor, aisle=data.aisle.strip(), category_id=data.categoryId, capacity=data.capacity)
    db.add(s)
    write_log(db, me, "CREATE_SHELF", code, f"Tầng {data.floor}" + (f" - Dãy {data.aisle}" if data.aisle else ""))
    db.commit()
    return {"id": s.id}


@router.delete("/shelves/{shelf_id}")
def delete_shelf(shelf_id: int, db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    s = db.get(Shelf, shelf_id)
    if not s:
        raise HTTPException(404, "Không tìm thấy kệ.")
    if db.scalar(select(Book.id).where(Book.shelf_id == shelf_id).limit(1)):
        raise HTTPException(400, "Kệ còn sách, không thể xóa.")
    code = s.code
    db.delete(s)
    write_log(db, me, "DELETE_SHELF", code, f"Xóa kệ {code}")
    db.commit()
    return {"message": f"Đã xóa kệ {code}."}


class CategoryIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    parentId: int | None = None


@router.post("/categories", status_code=201)
def create_category(data: CategoryIn, db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    name = data.name.strip()
    if db.scalar(select(Category).where(func.lower(Category.name) == name.lower())):
        raise HTTPException(400, "Chuyên ngành đã tồn tại.")
    if data.parentId and not db.get(Category, data.parentId):
        raise HTTPException(400, "Danh mục cha không tồn tại.")
    c = Category(name=name, parent_id=data.parentId)
    db.add(c)
    write_log(db, me, "CREATE_CATEGORY", name, "Tạo chuyên ngành mới")
    db.commit()
    return {"id": c.id}


@router.delete("/categories/{category_id}")
def delete_category(category_id: int, db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    c = db.get(Category, category_id)
    if not c:
        raise HTTPException(404, "Không tìm thấy chuyên ngành.")
    if (
        db.scalar(select(Book.id).where(Book.category_id == category_id).limit(1))
        or db.scalar(select(Shelf.id).where(Shelf.category_id == category_id).limit(1))
        or db.scalar(select(Category.id).where(Category.parent_id == category_id).limit(1))
    ):
        raise HTTPException(400, "Chuyên ngành đang được dùng bởi sách, kệ hoặc danh mục con, không thể xóa.")
    name = c.name
    db.delete(c)
    write_log(db, me, "DELETE_CATEGORY", name, "Xóa chuyên ngành")
    db.commit()
    return {"message": "Đã xóa chuyên ngành."}


# ---------------------------------------------------------------- Lịch nghỉ Lễ/Tết
class HolidayIn(BaseModel):
    date: date
    name: str = Field(min_length=2, max_length=150)


@router.get("/holidays")
def list_holidays(db: Session = Depends(get_db)):
    rows = db.scalars(select(Holiday).order_by(Holiday.holiday_date)).all()
    return [{"id": h.id, "date": h.holiday_date.isoformat(), "name": h.name} for h in rows]


@router.post("/holidays", status_code=201)
def create_holiday(data: HolidayIn, db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    if db.scalar(select(Holiday).where(Holiday.holiday_date == data.date)):
        raise HTTPException(400, "Ngày lễ này đã tồn tại trong lịch nghỉ.")
    h = Holiday(holiday_date=data.date, name=data.name.strip())
    db.add(h)
    write_log(db, me, "ADD_HOLIDAY", data.date.isoformat(), data.name.strip())
    db.commit()
    return {"id": h.id, "message": f"Đã thêm ngày nghỉ {data.name.strip()}."}


@router.delete("/holidays/{holiday_id}")
def delete_holiday(holiday_id: int, db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    h = db.get(Holiday, holiday_id)
    if not h:
        raise HTTPException(404, "Không tìm thấy ngày lễ.")
    label = f"{h.holiday_date.isoformat()} ({h.name})"
    db.delete(h)
    write_log(db, me, "DELETE_HOLIDAY", h.holiday_date.isoformat(), label)
    db.commit()
    return {"message": "Đã xóa ngày nghỉ."}


# ---------------------------------------------------------------- Cấu hình, thống kê, logs, scheduler
@router.get("/settings")
def read_settings(db: Session = Depends(get_db)):
    return get_settings(db)


@router.put("/settings")
def write_settings(patch: dict, db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    clean = {}
    for k, v in patch.items():
        if k not in DEFAULTS:
            continue
        if isinstance(DEFAULTS[k], str):
            clean[k] = str(v).strip()
            continue
        try:
            num = float(v)
        except (TypeError, ValueError):
            raise HTTPException(400, f"Giá trị của '{k}' phải là số.")
        if num < 0:
            raise HTTPException(400, f"Giá trị của '{k}' không được âm.")
        clean[k] = num
    write_log(db, me, "UPDATE_SETTINGS", "settings", f"Cập nhật {len(clean)} tham số hệ thống")
    return update_settings(db, clean)


@router.post("/scheduler/run")
def run_scheduler(db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    r = circulation.run_scheduler(db)
    write_log(db, me, "RUN_SCHEDULER", "cronjob", f"Giải phóng {r['released']} giữ chỗ, {r['overdue']} Overdue, mở khóa {r['unlocked']} TK")
    db.commit()
    return {
        "message": f"Cronjob: giải phóng {r['released']} giữ chỗ quá hạn, đánh dấu {r['overdue']} phiếu Overdue, tự mở khóa {r['unlocked']} tài khoản.",
        **r,
    }


@router.get("/logs")
def list_logs(db: Session = Depends(get_db)):
    rows = db.scalars(select(SystemLog).order_by(SystemLog.id.desc()).limit(100)).all()
    return [log_out(r) for r in rows]


@router.get("/stats")
def stats(db: Session = Depends(get_db)):
    count = lambda q: db.scalar(q) or 0  # noqa: E731
    cats = db.scalars(select(Category).order_by(Category.name)).all()
    per_cat = [
        {"id": c.id, "name": c.name, "count": count(select(func.count(Book.id)).where(Book.category_id == c.id))}
        for c in cats
    ]
    now = utcnow()
    overdue_rows = db.scalars(
        select(BorrowRecord)
        .where(BorrowRecord.status.in_(circulation.ACTIVE_BORROW), (BorrowRecord.status == "OVERDUE") | (BorrowRecord.due_at < now))
        .order_by(BorrowRecord.due_at)
        .limit(30)
    ).all()
    avg_semantic = db.scalar(
        select(func.avg(SearchHistory.latency_ms)).where(SearchHistory.mode == "semantic")
    )
    return {
        "titles": count(select(func.count(Book.id))),
        "copies": count(select(func.count(BookCopy.id))),
        "digital": count(select(func.count(Book.id)).where(Book.file_path.is_not(None))),
        "users": count(select(func.count(User.id))),
        "locked": count(select(func.count(User.id)).where(User.status == "locked")),
        "borrowing": count(select(func.count(BorrowRecord.id)).where(BorrowRecord.status.in_(circulation.ACTIVE_BORROW))),
        "overdue": len(overdue_rows),
        "overdueList": [borrow_out(b) for b in overdue_rows],
        "reserving": count(select(func.count(Reservation.id)).where(Reservation.status == "ACTIVE")),
        "paid": count(select(func.coalesce(func.sum(Penalty.amount), 0)).where(Penalty.paid.is_(True))),
        "unpaid": count(select(func.coalesce(func.sum(Penalty.amount), 0)).where(Penalty.paid.is_(False))),
        "searches": count(select(func.count(SearchHistory.id))),
        "semanticSearches": count(select(func.count(SearchHistory.id)).where(SearchHistory.mode == "semantic")),
        "ai": {
            "avgSemanticMs": round(avg_semantic or 0, 1),
            "indexedDocs": count(select(func.count(Book.id)).where(Book.is_visible.is_(True))),
            "ocrAvailable": ai_extract.ocr_available(),
        },
        "perCategory": per_cat,
    }
