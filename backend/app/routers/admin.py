import csv
import io
import re
import unicodedata
from datetime import date, timedelta
from typing import Literal

import openpyxl
from openpyxl.styles import Alignment, Font, PatternFill
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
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


def _fold_hdr(s: str) -> str:
    txt = unicodedata.normalize("NFD", str(s or "").strip())
    txt = "".join(c for c in txt if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9]", "", txt.replace("đ", "d").replace("Đ", "d").lower())


def build_users_template_xlsx() -> bytes:
    """Sinh file Excel (.xlsx) mẫu nhập danh sách Sinh viên, Giảng viên & Thủ thư đầy đủ cột."""
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "DanhSachNguoiDung"

    headers = [
        "MaSo",
        "HoVaTen",
        "Email",
        "VaiTro",
        "LoaiTaiKhoan",
        "Lop",
        "BoMon",
        "MatKhau",
        "BatDoiMatKhauLanDau",
    ]
    ws.append(headers)
    hdr_fill = PatternFill(start_color="B91C1C", end_color="B91C1C", fill_type="solid")
    hdr_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
    for col_idx, _ in enumerate(headers, 1):
        cell = ws.cell(row=1, column=col_idx)
        cell.fill = hdr_fill
        cell.font = hdr_font
        cell.alignment = Alignment(horizontal="center", vertical="center")

    from ..services.seed_users import (
        LECTURER_DEFAULT_PW,
        LIBRARIAN_CODE,
        LIBRARIAN_EMAIL,
        LIBRARIAN_NAME,
        LIBRARIAN_PASSWORD,
        STUDENT_DEFAULT_PW,
        _CLASSES,
        _LECTURERS,
        _student_name,
    )

    # 1. 100 Sinh viên (2251220001..2251220100, lớp 22CT1..22CT5)
    for i in range(1, 101):
        code = f"225122{i:04d}"
        name = "Huỳnh Tỉnh" if i == 8 else _student_name(i)
        cls_name = "22CT1" if i == 8 else _CLASSES[(i - 1) % len(_CLASSES)]
        ws.append([code, name, f"{code}@dau.edu.vn", "reader", "student", cls_name, "", STUDENT_DEFAULT_PW, 1])

    # 2. 20 Giảng viên (GV001..GV020)
    for idx, (code, name, subject) in enumerate(_LECTURERS):
        gv_name = "ThS. Nguyễn Tất Phú Cường" if idx == 0 else name
        ws.append([code, gv_name, f"{code.lower()}@dau.edu.vn", "reader", "lecturer", "", subject, LECTURER_DEFAULT_PW, 1])

    # 3. 1 Thủ thư riêng (TT001)
    ws.append([LIBRARIAN_CODE, LIBRARIAN_NAME, LIBRARIAN_EMAIL, "librarian", "staff", "", "Phòng Thư viện", LIBRARIAN_PASSWORD, 0])

    widths = [15, 28, 28, 12, 15, 10, 24, 18, 22]
    for idx, w in enumerate(widths, 1):
        ws.column_dimensions[openpyxl.utils.get_column_letter(idx)].width = w

    guide = wb.create_sheet(title="HuongDan")
    guide.append(["Cột", "Bắt buộc", "Giá trị hợp lệ / Ghi chú"])
    guide.append(["MaSo", "Có", "Mã sinh viên (2251220008), Mã giảng viên (GV001) hoặc Mã nhân viên (TT001). Dùng để đăng nhập."])
    guide.append(["HoVaTen", "Có", "Họ và tên đầy đủ của người dùng."])
    guide.append(["Email", "Không", "Để trống hệ thống tự tạo <maso>@dau.edu.vn."])
    guide.append(["VaiTro", "Không", "reader (Độc giả - mặc định) | librarian (Thủ thư) | admin (Quản trị viên)."])
    guide.append(["LoaiTaiKhoan", "Không", "student (Sinh viên) | lecturer (Giảng viên) | staff (Nhân sự/Thủ thư)."])
    guide.append(["Lop", "Không", "Lớp hành chính của sinh viên (VD: 22CT1, 22CT2)."])
    guide.append(["BoMon", "Không", "Môn giảng dạy của giảng viên hoặc phòng ban của thủ thư."])
    guide.append(["MatKhau", "Không", "Để trống tự dùng mặc định: dau@123 (SV), GV@123 (GV), ThuThu@123 (Thủ thư)."])
    guide.append(["BatDoiMatKhauLanDau", "Không", "1 = Bắt đổi mật khẩu khi đăng nhập lần đầu; 0 = Không bắt buộc."])
    for col_idx, w in enumerate([22, 12, 72], 1):
        guide.column_dimensions[openpyxl.utils.get_column_letter(col_idx)].width = w

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


@router.get("/users/import-template")
def download_users_template():
    data = build_users_template_xlsx()
    return Response(
        content=data,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="Mau_Nhap_Danh_Sach_Nguoi_Dung_DAU.xlsx"'},
    )


@router.post("/users/import-excel")
async def import_users_excel(
    file: UploadFile = File(...),
    duplicate_mode: Literal["skip", "update"] = Form("skip"),
    db: Session = Depends(get_db),
    me: User = Depends(get_current_user),
):
    """Nhập hàng loạt người dùng (Sinh viên, Giảng viên, Thủ thư) từ file Excel (.xlsx) hoặc CSV.
    duplicate_mode:
      - 'skip' (mặc định): Bỏ qua tài khoản đã tồn tại (trùng Mã số hoặc Email), chỉ thêm mới.
      - 'update': Cập nhật thông tin (Họ tên, Vai trò, Lớp, Bộ môn) cho mã số trùng nhưng GIỮ NGUYÊN mật khẩu đã có.
    """
    fname = (file.filename or "").lower()
    raw = await file.read()
    if not raw:
        raise HTTPException(400, "Tệp tải lên rỗng.")

    rows_data: list[dict[str, str]] = []
    if fname.endswith(".xlsx") or fname.endswith(".xlsm"):
        try:
            wb = openpyxl.load_workbook(io.BytesIO(raw), data_only=True)
            ws = wb.active
            all_rows = list(ws.iter_rows(values_only=True))
        except Exception as exc:  # noqa: BLE001
            raise HTTPException(400, f"Không đọc được tệp Excel (.xlsx): {exc}") from exc
        if len(all_rows) < 2:
            raise HTTPException(400, "Tệp Excel cần có dòng tiêu đề và ít nhất 1 dòng dữ liệu.")
        headers = [_fold_hdr(h) for h in all_rows[0]]
        for r in all_rows[1:]:
            if not any(v is not None and str(v).strip() for v in r):
                continue
            rows_data.append({headers[i]: ("" if i >= len(r) or r[i] is None else str(r[i]).strip()) for i in range(len(headers))})
    elif fname.endswith(".csv"):
        text = raw.decode("utf-8-sig", errors="replace")
        reader = csv.DictReader(io.StringIO(text))
        for r in reader:
            rows_data.append({_fold_hdr(k): str(v or "").strip() for k, v in r.items() if k})
    else:
        raise HTTPException(400, "Chỉ hỗ trợ định dạng Excel (.xlsx) hoặc CSV (.csv).")

    def _pick(row: dict[str, str], *keys: str) -> str:
        for k in keys:
            if row.get(k):
                return row[k].strip()
        return ""

    created = updated = skipped_dup = skipped_err = 0
    errors: list[str] = []
    pw_hash_cache: dict[str, str] = {}
    existing_by_code = {u.code.upper(): u for u in db.scalars(select(User)).all()}
    existing_emails = {u.email.lower(): u.id for u in existing_by_code.values()}

    for idx, row in enumerate(rows_data, start=2):
        code = _pick(row, "maso", "code", "mssv", "magv", "manv", "manguoidung").upper()
        name = _pick(row, "hovaten", "fullname", "name", "ten")
        if not code or not name:
            skipped_err += 1
            errors.append(f"Dòng {idx}: Thiếu Mã số hoặc Họ và tên.")
            continue

        raw_role = _fold_hdr(_pick(row, "vaitro", "role"))
        role = "librarian" if raw_role in ("librarian", "thuthu") else ("admin" if raw_role in ("admin", "quantri", "quantrivien") else "reader")

        raw_type = _fold_hdr(_pick(row, "loaitaikhoan", "loai", "usertype", "type", "doituong"))
        if raw_type in ("lecturer", "giangvien", "gv"):
            utype = "lecturer"
        elif raw_type in ("staff", "nhanvien", "thuthu", "canbo"):
            utype = "staff"
        elif code.startswith("GV"):
            utype = "lecturer"
        else:
            utype = "student"
        utype = _normalize_type(role, utype)

        email = _pick(row, "email", "mail").lower() or f"{code.lower()}@dau.edu.vn"
        if not EMAIL_RE.match(email):
            email = f"{code.lower()}@dau.edu.vn"

        class_name = _pick(row, "lop", "classname", "class")
        subject = _pick(row, "bomon", "monday", "subject", "donvi", "khoa")
        pw = _pick(row, "matkhau", "password", "pass")
        if not pw:
            pw = "GV@123" if utype == "lecturer" else ("ThuThu@123" if role != "reader" else "dau@123")
        raw_must = _fold_hdr(_pick(row, "batdoimatkhaulanau", "batdoimatkhaulandau", "mustchangepassword", "doimatkhau"))
        must_change = raw_must in ("1", "true", "yes", "co", "x") if raw_must else (role == "reader")

        existing = existing_by_code.get(code)
        if existing:
            if duplicate_mode == "skip" or existing.id == me.id or existing.code.upper() == "ADMIN":
                skipped_dup += 1
                continue
            # Chế độ 'update': cập nhật thông tin hành chính nhưng GIỮ NGUYÊN mật khẩu hiện tại
            existing.full_name = name[:150]
            existing.role = role
            existing.user_type = _normalize_type(existing.role, utype)
            existing.class_name = class_name[:50]
            existing.subject = subject[:120]
            if existing_emails.get(email) in (None, existing.id):
                existing.email = email
                existing_emails[email] = existing.id
            updated += 1
        else:
            if email in existing_emails:
                if duplicate_mode == "skip":
                    skipped_dup += 1
                    errors.append(f"Dòng {idx} ({code}): Email '{email}' đã thuộc tài khoản khác — đã bỏ qua.")
                    continue
                email = f"{code.lower()}@dau.edu.vn"
                if email in existing_emails:
                    skipped_dup += 1
                    continue
            pw_key = pw[:72]
            if pw_key not in pw_hash_cache:
                pw_hash_cache[pw_key] = hash_password(pw_key)
            new_u = User(
                full_name=name[:150],
                email=email[:190],
                code=code[:50],
                password_hash=pw_hash_cache[pw_key],
                role=role,
                user_type=utype,
                class_name=class_name[:50],
                subject=subject[:120],
                must_change_password=must_change,
                status="active",
            )
            db.add(new_u)
            existing_by_code[code] = new_u
            existing_emails[email] = -1
            created += 1

    mode_label = "Bỏ qua trùng" if duplicate_mode == "skip" else "Cập nhật (giữ MK)"
    write_log(
        db,
        me,
        "IMPORT_USERS_EXCEL",
        fname[:60],
        f"Nhập Excel ({mode_label}): thêm mới {created}, cập nhật {updated}, bỏ qua trùng {skipped_dup}, lỗi {skipped_err}",
    )
    db.commit()
    parts = [f"thêm mới {created}"]
    if updated:
        parts.append(f"cập nhật {updated} (giữ nguyên mật khẩu)")
    if skipped_dup:
        parts.append(f"bỏ qua {skipped_dup} tài khoản trùng")
    if skipped_err:
        parts.append(f"{skipped_err} dòng lỗi")
    return {
        "created": created,
        "updated": updated,
        "skipped": skipped_dup + skipped_err,
        "skippedDuplicates": skipped_dup,
        "skippedErrors": skipped_err,
        "duplicateMode": duplicate_mode,
        "errors": errors[:20],
        "message": f"Đã nhập xong danh sách ({mode_label}): {', '.join(parts)}.",
    }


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
