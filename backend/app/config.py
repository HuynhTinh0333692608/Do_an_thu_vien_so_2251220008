import os
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy.engine import URL

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def _env(key: str, default: str = "") -> str:
    return os.getenv(key, default)


DB_HOST = _env("DB_HOST", "127.0.0.1")
DB_PORT = int(_env("DB_PORT", "3306"))
DB_USER = _env("DB_USER", "root")
DB_PASSWORD = _env("DB_PASSWORD", "")
DB_NAME = _env("DB_NAME", "thuvienso")
DB_SSL = _env("DB_SSL", "false").lower() in ("1", "true", "yes")

# DATABASE_URL (nếu đặt) sẽ ghi đè cấu hình MySQL – dùng cho kiểm thử.
DATABASE_URL_OVERRIDE = _env("DATABASE_URL", "")


def mysql_url(database: str | None = DB_NAME) -> URL:
    return URL.create(
        "mysql+pymysql",
        username=DB_USER,
        password=DB_PASSWORD,
        host=DB_HOST,
        port=DB_PORT,
        database=database,
        query={"charset": "utf8mb4"},
    )


SECRET_KEY = _env("SECRET_KEY", "doi-chuoi-nay-thanh-bi-mat-cua-ban")
ACCESS_TOKEN_EXPIRE_MINUTES = int(_env("ACCESS_TOKEN_EXPIRE_MINUTES", "480"))
JWT_ALGORITHM = "HS256"

ADMIN_NAME = _env("ADMIN_NAME", "Quản trị viên")
ADMIN_EMAIL = _env("ADMIN_EMAIL", "admin@thuvien.local").lower()
ADMIN_CODE = _env("ADMIN_CODE", "ADMIN")
ADMIN_PASSWORD = _env("ADMIN_PASSWORD", "Admin@123")

CORS_ORIGINS = [o.strip() for o in _env("CORS_ORIGINS", "http://localhost:5173").split(",") if o.strip()]
SCHEDULER_INTERVAL_SECONDS = int(_env("SCHEDULER_INTERVAL_SECONDS", "60"))

STORAGE_DIR = Path(_env("STORAGE_DIR", str(BASE_DIR / "storage")))
DOCUMENTS_DIR = STORAGE_DIR / "documents"
COVERS_DIR = STORAGE_DIR / "covers"
for _d in (DOCUMENTS_DIR, COVERS_DIR):
    _d.mkdir(parents=True, exist_ok=True)

MAX_UPLOAD_MB = 100

# Groq AI (Vision đọc bìa sách + LLM phân tích/tóm tắt PDF & Word)
GROQ_API_KEY = _env("GROQ_API_KEY", "").strip()
GROQ_VISION_MODEL = _env("GROQ_VISION_MODEL", "meta-llama/llama-4-scout-17b-16e-instruct")
GROQ_TEXT_MODEL = _env("GROQ_TEXT_MODEL", "llama-3.3-70b-versatile")
