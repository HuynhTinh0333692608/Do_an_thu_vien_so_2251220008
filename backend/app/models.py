from datetime import date, datetime, timezone

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, LargeBinary, String, Text, UniqueConstraint
from sqlalchemy.dialects import mysql
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base

LongText = Text().with_variant(mysql.LONGTEXT(), "mysql")
LongBlob = LargeBinary().with_variant(mysql.LONGBLOB(), "mysql")


def utcnow() -> datetime:
    """Thời gian UTC (naive) – lưu thống nhất trong MySQL."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    full_name: Mapped[str] = mapped_column(String(150))
    email: Mapped[str] = mapped_column(String(190), unique=True, index=True)
    code: Mapped[str] = mapped_column(String(50), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(20), default="reader")  # reader | librarian | admin
    user_type: Mapped[str] = mapped_column(String(20), default="student")  # student | lecturer | staff
    class_name: Mapped[str] = mapped_column(String(50), default="")  # VD: 22CT1..22CT5 (Sinh viên)
    subject: Mapped[str] = mapped_column(String(120), default="")  # Môn giảng dạy (Giảng viên)
    must_change_password: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[str] = mapped_column(String(20), default="active")  # active | locked
    locked_until: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    lock_reason: Mapped[str | None] = mapped_column(String(255), nullable=True)
    approved_uploads_count: Mapped[int] = mapped_column(Integer, default=0)
    restricted_read_credits: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Category(Base):
    __tablename__ = "categories"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), unique=True)
    parent_id: Mapped[int | None] = mapped_column(ForeignKey("categories.id"), nullable=True)


class Shelf(Base):
    __tablename__ = "shelves"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(30), unique=True)
    floor: Mapped[int] = mapped_column(Integer, default=1)
    aisle: Mapped[str] = mapped_column(String(30), default="")
    category_id: Mapped[int | None] = mapped_column(ForeignKey("categories.id"), nullable=True)
    capacity: Mapped[int] = mapped_column(Integer, default=100)


class Book(Base):
    __tablename__ = "books"

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(300), index=True)
    author: Mapped[str] = mapped_column(String(250), default="")
    isbn: Mapped[str] = mapped_column(String(32), default="", index=True)
    call_number: Mapped[str] = mapped_column(String(60), default="", index=True)
    publish_year: Mapped[int | None] = mapped_column(Integer, nullable=True)
    summary: Mapped[str] = mapped_column(Text, default="")
    category_id: Mapped[int | None] = mapped_column(ForeignKey("categories.id"), nullable=True)
    shelf_id: Mapped[int | None] = mapped_column(ForeignKey("shelves.id"), nullable=True)
    price: Mapped[int] = mapped_column(Integer, default=0)
    digital_price: Mapped[int] = mapped_column(Integer, default=0)
    page_count: Mapped[int] = mapped_column(Integer, default=0)
    access_level: Mapped[str | None] = mapped_column(String(20), nullable=True)  # public | restricted | internal
    is_visible: Mapped[bool] = mapped_column(Boolean, default=True)
    submitted_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    approval_status: Mapped[str] = mapped_column(String(20), default="APPROVED", index=True)  # APPROVED | PENDING | REJECTED
    file_path: Mapped[str | None] = mapped_column(String(300), nullable=True)
    file_name: Mapped[str | None] = mapped_column(String(300), nullable=True)
    file_blob: Mapped[bytes | None] = mapped_column(LongBlob, nullable=True, deferred=True)
    cover_path: Mapped[str | None] = mapped_column(String(300), nullable=True)
    cover_blob: Mapped[bytes | None] = mapped_column(LongBlob, nullable=True, deferred=True)
    content_text: Mapped[str] = mapped_column(LongText, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)

    category: Mapped["Category | None"] = relationship()
    shelf: Mapped["Shelf | None"] = relationship()
    copies: Mapped[list["BookCopy"]] = relationship(
        back_populates="book", cascade="all, delete-orphan", order_by="BookCopy.id"
    )


class BookCopy(Base):
    __tablename__ = "book_copies"

    id: Mapped[int] = mapped_column(primary_key=True)
    book_id: Mapped[int] = mapped_column(ForeignKey("books.id", ondelete="CASCADE"), index=True)
    barcode: Mapped[str] = mapped_column(String(60), unique=True, index=True)
    # AVAILABLE | RESERVED | BORROWED | DAMAGED | LOST | MAINTENANCE | WEEDED
    status: Mapped[str] = mapped_column(String(20), default="AVAILABLE", index=True)

    book: Mapped["Book"] = relationship(back_populates="copies")


class Reservation(Base):
    __tablename__ = "reservations"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(30), unique=True)
    book_id: Mapped[int] = mapped_column(ForeignKey("books.id"), index=True)
    copy_id: Mapped[int] = mapped_column(ForeignKey("book_copies.id"))
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime)
    status: Mapped[str] = mapped_column(String(20), default="ACTIVE", index=True)

    book: Mapped["Book"] = relationship()
    copy: Mapped["BookCopy"] = relationship()
    user: Mapped["User"] = relationship()


class BorrowRecord(Base):
    __tablename__ = "borrow_records"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(30), unique=True)
    book_id: Mapped[int] = mapped_column(ForeignKey("books.id"), index=True)
    copy_id: Mapped[int] = mapped_column(ForeignKey("book_copies.id"))
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    librarian_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    borrowed_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    due_at: Mapped[datetime] = mapped_column(DateTime)
    returned_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    renewed_count: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(20), default="BORROWED", index=True)
    condition: Mapped[str | None] = mapped_column(String(20), nullable=True)
    source: Mapped[str] = mapped_column(String(20), default="WALKIN")

    book: Mapped["Book"] = relationship()
    copy: Mapped["BookCopy"] = relationship()
    user: Mapped["User"] = relationship(foreign_keys=[user_id])


class Penalty(Base):
    __tablename__ = "penalties"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(30), unique=True)
    borrow_id: Mapped[int] = mapped_column(ForeignKey("borrow_records.id"))
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    book_id: Mapped[int] = mapped_column(ForeignKey("books.id"))
    reason: Mapped[str] = mapped_column(String(500))
    amount: Mapped[int] = mapped_column(Integer)
    paid: Mapped[bool] = mapped_column(Boolean, default=False)
    payment_status: Mapped[str] = mapped_column(String(20), default="UNPAID")  # UNPAID | PENDING_VERIFY | PAID | REJECTED
    transfer_note: Mapped[str] = mapped_column(String(200), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    user: Mapped["User"] = relationship()
    book: Mapped["Book"] = relationship()


class SearchHistory(Base):
    __tablename__ = "search_history"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    query: Mapped[str] = mapped_column(String(500))
    mode: Mapped[str] = mapped_column(String(20))
    result_count: Mapped[int] = mapped_column(Integer, default=0)
    latency_ms: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Favorite(Base):
    __tablename__ = "favorites"
    __table_args__ = (UniqueConstraint("user_id", "book_id", name="uq_favorite"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    book_id: Mapped[int] = mapped_column(ForeignKey("books.id", ondelete="CASCADE"))


class Holiday(Base):
    __tablename__ = "holidays"

    id: Mapped[int] = mapped_column(primary_key=True)
    holiday_date: Mapped[date] = mapped_column(Date, unique=True, index=True)
    name: Mapped[str] = mapped_column(String(150))


class SystemLog(Base):
    __tablename__ = "system_logs"

    id: Mapped[int] = mapped_column(primary_key=True)
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    actor_name: Mapped[str] = mapped_column(String(150), default="Hệ thống")
    action: Mapped[str] = mapped_column(String(80), index=True)
    target: Mapped[str] = mapped_column(String(150), default="")
    detail: Mapped[str] = mapped_column(String(500), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Setting(Base):
    __tablename__ = "settings"

    key: Mapped[str] = mapped_column(String(60), primary_key=True)
    value: Mapped[str] = mapped_column(String(255))


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(160))
    message: Mapped[str] = mapped_column(String(500))
    kind: Mapped[str] = mapped_column(String(30), default="info")
    ref_key: Mapped[str | None] = mapped_column(String(80), nullable=True, index=True)
    is_read: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Waitlist(Base):
    __tablename__ = "waitlists"
    __table_args__ = (UniqueConstraint("user_id", "book_id", name="uq_waitlist"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    book_id: Mapped[int] = mapped_column(ForeignKey("books.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class ReadingProgress(Base):
    __tablename__ = "reading_progress"
    __table_args__ = (UniqueConstraint("user_id", "book_id", name="uq_reading_progress"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    book_id: Mapped[int] = mapped_column(ForeignKey("books.id", ondelete="CASCADE"))
    page: Mapped[int] = mapped_column(Integer, default=1)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)


class BookReview(Base):
    __tablename__ = "book_reviews"
    __table_args__ = (UniqueConstraint("user_id", "book_id", name="uq_book_review"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    book_id: Mapped[int] = mapped_column(ForeignKey("books.id", ondelete="CASCADE"), index=True)
    rating: Mapped[int] = mapped_column(Integer)
    comment: Mapped[str] = mapped_column(String(600), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    user: Mapped["User"] = relationship()


class BookRequest(Base):
    """Đề xuất bổ sung sách mới (Acquisitions) từ Độc giả / Giảng viên."""
    __tablename__ = "book_requests"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(300))
    author: Mapped[str] = mapped_column(String(200), default="")
    publish_year: Mapped[int | None] = mapped_column(Integer, nullable=True)
    reason: Mapped[str] = mapped_column(String(500), default="")
    quantity: Mapped[int] = mapped_column(Integer, default=1)
    unit_price: Mapped[int] = mapped_column(Integer, default=0)
    created_book_id: Mapped[int | None] = mapped_column(ForeignKey("books.id", ondelete="SET NULL"), nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="PENDING", index=True)
    staff_note: Mapped[str] = mapped_column(String(300), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)

    user: Mapped["User"] = relationship()


class InventoryAudit(Base):
    """Biên bản kiểm kê kho định kỳ theo từng kệ (Stocktaking)."""
    __tablename__ = "inventory_audits"

    id: Mapped[int] = mapped_column(primary_key=True)
    shelf_id: Mapped[int] = mapped_column(ForeignKey("shelves.id", ondelete="CASCADE"), index=True)
    librarian_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    expected_count: Mapped[int] = mapped_column(Integer, default=0)
    scanned_count: Mapped[int] = mapped_column(Integer, default=0)
    missing_barcodes: Mapped[str] = mapped_column(Text, default="")
    misplaced_barcodes: Mapped[str] = mapped_column(Text, default="")
    note: Mapped[str] = mapped_column(String(300), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    shelf: Mapped["Shelf"] = relationship()
    librarian: Mapped["User | None"] = relationship()


class SpaceResource(Base):
    """Không gian thư viện: Máy tính Internet (90 phút), Phòng học nhóm, Tủ gửi đồ (Locker)."""
    __tablename__ = "space_resources"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(30), unique=True)
    name: Mapped[str] = mapped_column(String(120))
    kind: Mapped[str] = mapped_column(String(20), index=True)  # PC | GROUP_ROOM | LOCKER
    location: Mapped[str] = mapped_column(String(120), default="")
    capacity: Mapped[int] = mapped_column(Integer, default=1)
    status: Mapped[str] = mapped_column(String(20), default="AVAILABLE")


class SpaceBooking(Base):
    """Lượt đặt lịch / sử dụng máy tính, phòng học nhóm, tủ gửi đồ (tự hủy sau 5 phút nếu không Check-in)."""
    __tablename__ = "space_bookings"

    id: Mapped[int] = mapped_column(primary_key=True)
    resource_id: Mapped[int] = mapped_column(ForeignKey("space_resources.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    scheduled_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True, index=True)
    checked_in_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True, default=utcnow)
    due_at: Mapped[datetime] = mapped_column(DateTime)
    checked_out_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="ACTIVE", index=True)  # BOOKED | ACTIVE | COMPLETED | NO_SHOW
    seats: Mapped[int] = mapped_column(Integer, default=1)
    note: Mapped[str] = mapped_column(String(200), default="")

    resource: Mapped["SpaceResource"] = relationship()
    user: Mapped["User"] = relationship()


class DigitalUnlock(Base):
    """Lịch sử mở khóa đọc toàn văn tài liệu Hạn chế (bằng lượt thưởng 3 bài duyệt = 5 lượt hoặc chuyển khoản QR có Thủ thư xác thực)."""
    __tablename__ = "digital_unlocks"
    __table_args__ = (UniqueConstraint("user_id", "book_id", name="uq_digital_unlock_user_book"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    book_id: Mapped[int] = mapped_column(ForeignKey("books.id", ondelete="CASCADE"), index=True)
    unlock_type: Mapped[str] = mapped_column(String(20), default="CREDIT")  # CREDIT | PURCHASE
    status: Mapped[str] = mapped_column(String(20), default="APPROVED", index=True)  # PENDING | APPROVED | REJECTED
    amount_paid: Mapped[int] = mapped_column(Integer, default=0)
    transfer_note: Mapped[str] = mapped_column(String(200), default="")
    verified_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    verified_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    user: Mapped["User"] = relationship(foreign_keys=[user_id])
    book: Mapped["Book"] = relationship()
