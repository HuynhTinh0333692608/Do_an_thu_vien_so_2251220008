from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from . import config


class Base(DeclarativeBase):
    pass


def _build_engine():
    if config.DATABASE_URL_OVERRIDE:
        kwargs = {}
        if config.DATABASE_URL_OVERRIDE.startswith("sqlite"):
            kwargs["connect_args"] = {"check_same_thread": False}
        return create_engine(config.DATABASE_URL_OVERRIDE, **kwargs)
    return create_engine(config.mysql_url(), pool_pre_ping=True, pool_recycle=1800)


engine = _build_engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def ensure_database() -> None:
    """Tạo schema MySQL nếu chưa có (schema 'thuvienso' thường đã tạo sẵn trong Workbench)."""
    if config.DATABASE_URL_OVERRIDE:
        return
    tmp = create_engine(config.mysql_url(database=None), isolation_level="AUTOCOMMIT")
    with tmp.connect() as conn:
        conn.execute(
            text(f"CREATE DATABASE IF NOT EXISTS `{config.DB_NAME}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci")
        )
    tmp.dispose()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
