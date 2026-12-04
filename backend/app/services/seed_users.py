"""Khởi tạo danh sách tài khoản nội bộ nhà trường:
- 1 tài khoản Thủ thư riêng (TT001 / ThuThu@DAU2026)
- 100 Sinh viên (2251220001..2251220100, lớp 22CT1..22CT5, mật khẩu mặc định dau@123, bắt buộc đổi lần đầu)
- 20 Giảng viên (GV001..GV020, môn giảng dạy, mật khẩu mặc định GV@123, bắt buộc đổi lần đầu)
"""
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..models import User
from ..security import hash_password

LIBRARIAN_CODE = "TT001"
LIBRARIAN_EMAIL = "thuthu@dau.edu.vn"
LIBRARIAN_NAME = "Thủ thư Thư viện DAU"
LIBRARIAN_PASSWORD = "ThuThu@DAU2026"

STUDENT_DEFAULT_PW = "dau@123"
LECTURER_DEFAULT_PW = "GV@123"

_HO = [
    "Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Huỳnh", "Phan", "Vũ", "Võ", "Đặng",
    "Bùi", "Đỗ", "Hồ", "Ngô", "Dương", "Lý", "Đinh", "Trương", "Cao", "Lương",
]
_DEM = [
    "Văn", "Thị", "Minh", "Hoàng", "Quốc", "Thanh", "Ngọc", "Anh", "Đức", "Hữu",
    "Gia", "Bảo", "Xuân", "Thu", "Khánh", "Phương", "Nhật", "Thùy", "Tuấn", "Quang",
]
_TEN = [
    "An", "Bình", "Chi", "Dũng", "Duy", "Giang", "Hà", "Hải", "Hằng", "Hậu",
    "Hiếu", "Hòa", "Hùng", "Huy", "Khanh", "Khoa", "Kiên", "Lan", "Linh", "Long",
    "Mai", "Minh", "Nam", "Nga", "Ngân", "Nghĩa", "Ngọc", "Nhân", "Nhi", "Nhung",
    "Oanh", "Phát", "Phong", "Phúc", "Phương", "Quân", "Quang", "Quỳnh", "Sơn", "Tâm",
    "Tân", "Thảo", "Thành", "Thắng", "Thịnh", "Thư", "Thủy", "Tiên", "Toàn", "Trang",
]
_CLASSES = ["22CT1", "22CT2", "22CT3", "22CT4", "22CT5"]

_LECTURERS = [
    ("GV001", "TS. Nguyễn Hữu Minh", "Trí tuệ nhân tạo"),
    ("GV002", "ThS. Trần Thị Thanh Hương", "Cơ sở dữ liệu"),
    ("GV003", "TS. Lê Quang Huy", "Cấu trúc dữ liệu & Giải thuật"),
    ("GV004", "ThS. Phạm Đức Anh", "Lập trình Web"),
    ("GV005", "TS. Hoàng Văn Thắng", "Mạng máy tính"),
    ("GV006", "ThS. Huỳnh Thị Mỹ Linh", "Kỹ thuật phần mềm"),
    ("GV007", "TS. Phan Quốc Bảo", "Học máy & Khai phá dữ liệu"),
    ("GV008", "ThS. Vũ Ngọc Tuấn", "Hệ điều hành"),
    ("GV009", "ThS. Võ Thị Kim Oanh", "Phân tích & Thiết kế hệ thống"),
    ("GV010", "TS. Đặng Xuân Trường", "An toàn & Bảo mật thông tin"),
    ("GV011", "ThS. Bùi Thanh Tùng", "Lập trình hướng đối tượng"),
    ("GV012", "ThS. Đỗ Thị Thu Hà", "Kiểm thử phần mềm"),
    ("GV013", "TS. Hồ Minh Trí", "Xử lý ngôn ngữ tự nhiên"),
    ("GV014", "ThS. Ngô Gia Khánh", "Phát triển ứng dụng di động"),
    ("GV015", "ThS. Dương Thị Lan Anh", "Tương tác người – máy (UI/UX)"),
    ("GV016", "TS. Lý Hoàng Nam", "Điện toán đám mây"),
    ("GV017", "ThS. Đinh Công Thành", "Kiến trúc máy tính"),
    ("GV018", "ThS. Trương Thị Ngọc Ánh", "Toán rời rạc"),
    ("GV019", "ThS. Cao Văn Phong", "Quản trị dự án CNTT"),
    ("GV020", "TS. Lương Quốc Việt", "Thị giác máy tính"),
]


def _student_name(idx: int) -> str:
    if idx == 8:
        return "Huỳnh Tính"
    ho = _HO[(idx * 3 + 1) % len(_HO)]
    dem = _DEM[(idx * 5 + 2) % len(_DEM)]
    ten = _TEN[(idx * 7 + 3) % len(_TEN)]
    return f"{ho} {dem} {ten}"


def seed_campus_users(db: Session) -> dict[str, int]:
    """Tạo (idempotent) 1 Thủ thư riêng + 100 SV (2251220001..2251220100) + 20 GV (GV001..GV020)."""
    existing_codes = {c.upper() for c in db.scalars(select(User.code)).all()}
    existing_emails = {e.lower() for e in db.scalars(select(User.email)).all()}

    created = {"librarian": 0, "students": 0, "lecturers": 0}

    # 1. Tài khoản Thủ thư riêng
    if LIBRARIAN_CODE not in existing_codes and LIBRARIAN_EMAIL not in existing_emails:
        db.add(
            User(
                full_name=LIBRARIAN_NAME,
                email=LIBRARIAN_EMAIL,
                code=LIBRARIAN_CODE,
                password_hash=hash_password(LIBRARIAN_PASSWORD),
                role="librarian",
                user_type="staff",
                class_name="",
                subject="",
                must_change_password=False,
                status="active",
            )
        )
        existing_codes.add(LIBRARIAN_CODE)
        existing_emails.add(LIBRARIAN_EMAIL)
        created["librarian"] += 1

    # 2. 100 Sinh viên (băm mật khẩu chung 1 lần để seed cực nhanh < 0.5s)
    sv_hash = hash_password(STUDENT_DEFAULT_PW)
    for i in range(1, 101):
        code = f"225122{i:04d}"
        email = f"sv_{code}@dau.edu.vn"
        if code in existing_codes or email in existing_emails:
            continue
        db.add(
            User(
                full_name=_student_name(i),
                email=email,
                code=code,
                password_hash=sv_hash,
                role="reader",
                user_type="student",
                class_name=_CLASSES[(i - 1) % len(_CLASSES)],
                subject="",
                must_change_password=True,
                status="active",
            )
        )
        existing_codes.add(code)
        existing_emails.add(email)
        created["students"] += 1

    # 3. 20 Giảng viên
    gv_hash = hash_password(LECTURER_DEFAULT_PW)
    for code, name, subject in _LECTURERS:
        email = f"{code.lower()}@dau.edu.vn"
        if code in existing_codes or email in existing_emails:
            continue
        db.add(
            User(
                full_name=name,
                email=email,
                code=code,
                password_hash=gv_hash,
                role="reader",
                user_type="lecturer",
                class_name="",
                subject=subject,
                must_change_password=True,
                status="active",
            )
        )
        existing_codes.add(code)
        existing_emails.add(email)
        created["lecturers"] += 1

    if any(created.values()):
        db.commit()
    return created
