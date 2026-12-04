import ssl

from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from . import config


class Base(DeclarativeBase):
    pass


def _mysql_connect_args() -> dict:
    if not config.DB_SSL:
        return {}
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    return {"ssl": ctx}


def _build_engine():
    if config.DATABASE_URL_OVERRIDE:
        kwargs = {}
        if config.DATABASE_URL_OVERRIDE.startswith("sqlite"):
            kwargs["connect_args"] = {"check_same_thread": False}
        return create_engine(config.DATABASE_URL_OVERRIDE, **kwargs)
    return create_engine(
        config.mysql_url(),
        pool_pre_ping=True,
        pool_recycle=1800,
        connect_args=_mysql_connect_args(),
    )


engine = _build_engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def ensure_database() -> None:
    """Tạo schema MySQL nếu chưa có (bỏ qua nếu DB đám mây đã tạo sẵn defaultdb hoặc giới hạn quyền)."""
    if config.DATABASE_URL_OVERRIDE:
        return
    try:
        tmp = create_engine(
            config.mysql_url(database=None),
            isolation_level="AUTOCOMMIT",
            connect_args=_mysql_connect_args(),
        )
        with tmp.connect() as conn:
            conn.execute(
                text(f"CREATE DATABASE IF NOT EXISTS `{config.DB_NAME}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci")
            )
        tmp.dispose()
    except Exception:  # noqa: BLE001
        pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
