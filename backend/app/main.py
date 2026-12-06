import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from sqlalchemy import inspect, select, text

from . import config, models
from .database import Base, SessionLocal, engine, ensure_database
from .routers import admin, auth, books, circulation, digital, extras, operations
from .security import hash_password
from .services import scheduler
from .services.settings_service import DEFAULTS

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("thuvienso")

DEFAULT_CATEGORIES = ["Công nghệ thông tin", "Kinh tế", "Ngoại ngữ", "Khoa học xã hội", "Khoa học tự nhiên"]
DEFAULT_SPACES = [
    ("PC-01", "Máy tính tra cứu 01", "PC", "Phòng Internet – Tầng 2", 1),
    ("PC-02", "Máy tính tra cứu 02", "PC", "Phòng Internet – Tầng 2", 1),
    ("PC-03", "Máy tính tra cứu 03", "PC", "Phòng Internet – Tầng 2", 1),
    ("PC-04", "Máy tính tra cứu 04", "PC", "Phòng Internet – Tầng 2", 1),
    ("ROOM-01", "Phòng học nhóm A", "GROUP_ROOM", "Tầng 3 – Khu tự học", 8),
    ("ROOM-02", "Phòng học nhóm B", "GROUP_ROOM", "Tầng 3 – Khu tự học", 6),
    ("LOCKER-01", "Tủ gửi đồ số 01", "LOCKER", "Sảnh vào – Tầng 1", 1),
    ("LOCKER-02", "Tủ gửi đồ số 02", "LOCKER", "Sảnh vào – Tầng 1", 1),
]

# Tự động bổ sung cột mới khi nâng cấp trên schema `thuvienso` đã tạo sẵn
_MIGRATIONS = [
    ("users", "locked_until", "DATETIME NULL"),
    ("users", "lock_reason", "VARCHAR(255) NULL"),
    ("users", "class_name", "VARCHAR(50) NOT NULL DEFAULT ''"),
    ("users", "subject", "VARCHAR(120) NOT NULL DEFAULT ''"),
    ("users", "must_change_password", "BOOLEAN NOT NULL DEFAULT 0"),
    ("users", "approved_uploads_count", "INT NOT NULL DEFAULT 0"),
    ("users", "restricted_read_credits", "INT NOT NULL DEFAULT 0"),
    ("categories", "parent_id", "INT NULL"),
    ("shelves", "aisle", "VARCHAR(30) NOT NULL DEFAULT ''"),
    ("books", "is_visible", "BOOLEAN NOT NULL DEFAULT 1"),
    ("books", "isbn", "VARCHAR(32) NOT NULL DEFAULT ''"),
    ("books", "call_number", "VARCHAR(60) NOT NULL DEFAULT ''"),
    ("books", "digital_price", "INT NOT NULL DEFAULT 0"),
    ("books", "page_count", "INT NOT NULL DEFAULT 0"),
    ("books", "submitted_by_id", "INT NULL"),
    ("books", "approval_status", "VARCHAR(20) NOT NULL DEFAULT 'APPROVED'"),
    ("digital_unlocks", "status", "VARCHAR(20) NOT NULL DEFAULT 'APPROVED'"),
    ("digital_unlocks", "transfer_note", "VARCHAR(200) NOT NULL DEFAULT ''"),
    ("digital_unlocks", "verified_by_id", "INT NULL"),
    ("digital_unlocks", "verified_at", "DATETIME NULL"),
    ("books", "file_blob", "LONGBLOB NULL"),
    ("books", "cover_blob", "LONGBLOB NULL"),
    ("borrow_records", "renewed_count", "INT NOT NULL DEFAULT 0"),
    ("search_history", "latency_ms", "INT NOT NULL DEFAULT 0"),
    ("space_bookings", "scheduled_at", "DATETIME NULL"),
    ("space_bookings", "seats", "INT NOT NULL DEFAULT 1"),
    ("book_requests", "quantity", "INT NOT NULL DEFAULT 1"),
    ("book_requests", "unit_price", "INT NOT NULL DEFAULT 0"),
    ("book_requests", "created_book_id", "INT NULL"),
    ("penalties", "payment_status", "VARCHAR(20) NOT NULL DEFAULT 'UNPAID'"),
    ("penalties", "transfer_note", "VARCHAR(200) NOT NULL DEFAULT ''"),
]


def _migrate_columns() -> None:
    insp = inspect(engine)
    tables = set(insp.get_table_names())
    with engine.begin() as conn:
        for table, col, col_def in _MIGRATIONS:
            if table not in tables:
                continue
            existing = {c["name"] for c in insp.get_columns(table)}
            if col not in existing:
                conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {col} {col_def}"))
                log.info("Đã tự động thêm cột %s.%s", table, col)


def init_database() -> None:
    ensure_database()
    Base.metadata.create_all(engine)
    _migrate_columns()
    with SessionLocal() as db:
        if not db.scalar(select(models.Category.id).limit(1)):
            db.add_all([models.Category(name=n) for n in DEFAULT_CATEGORIES])
        if not db.scalar(select(models.SpaceResource.id).limit(1)):
            db.add_all(
                [models.SpaceResource(code=c, name=n, kind=k, location=loc, capacity=cap) for c, n, k, loc, cap in DEFAULT_SPACES]
            )
        existing = {s.key for s in db.scalars(select(models.Setting)).all()}
        for key, value in DEFAULTS.items():
            if key not in existing:
                db.add(models.Setting(key=key, value=str(value)))
        if not db.scalar(select(models.User.id).limit(1)):
            db.add(
                models.User(
                    full_name=config.ADMIN_NAME,
                    email=config.ADMIN_EMAIL,
                    code=config.ADMIN_CODE.upper(),
                    password_hash=hash_password(config.ADMIN_PASSWORD),
                    role="admin",
                    user_type="staff",
                    status="active",
                )
            )
            log.warning("Đã tạo tài khoản Admin đầu tiên: %s – hãy đổi mật khẩu sau khi đăng nhập!", config.ADMIN_EMAIL)
        db.commit()


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_database()
    scheduler.start()
    yield
    scheduler.stop()


app = FastAPI(title="Hệ thống Quản lý Thư viện Số & Truyền thống tích hợp AI", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(RequestValidationError)
async def validation_handler(_: Request, exc: RequestValidationError):
    first = exc.errors()[0] if exc.errors() else {}
    field = ".".join(str(p) for p in first.get("loc", [])[1:]) or "dữ liệu"
    msg = str(first.get("msg", "không hợp lệ")).replace("Value error, ", "")
    return JSONResponse(status_code=422, content={"detail": f"Dữ liệu không hợp lệ ({field}): {msg}"})


api = "/api"
for r in (auth.router, books.router, circulation.router, digital.router, admin.router, extras.router, operations.router):
    app.include_router(r, prefix=api)


@app.get(f"{api}/files/covers/{{filename}}")
def serve_cover(filename: str):
    path = config.COVERS_DIR / filename
    if path.exists():
        return FileResponse(path)
    with SessionLocal() as db:
        b = db.scalar(select(models.Book).where(models.Book.cover_path == filename))
        if b and b.cover_blob:
            path.write_bytes(b.cover_blob)
            ext = filename.lower().rsplit(".", 1)[-1]
            mime = {"png": "image/png", "webp": "image/webp", "gif": "image/gif"}.get(ext, "image/jpeg")
            return Response(content=b.cover_blob, media_type=mime)
    raise HTTPException(404, "Không tìm thấy ảnh bìa.")


@app.get(f"{api}/health")
def health():
    return {"status": "ok"}
