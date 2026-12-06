"""Dịch vụ Thông báo trong ứng dụng (In-app Notification) & Waitlist."""
import math
from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Book, BorrowRecord, Notification, Reservation, Waitlist, utcnow
from .settings_service import get_settings


def push_notification(
    db: Session,
    user_id: int,
    title: str,
    message: str,
    kind: str = "info",
    ref_key: str | None = None,
) -> bool:
    if ref_key:
        exists = db.scalar(
            select(Notification.id).where(Notification.user_id == user_id, Notification.ref_key == ref_key).limit(1)
        )
        if exists:
            return False
    db.add(Notification(user_id=user_id, title=title[:160], message=message[:500], kind=kind, ref_key=ref_key))
    return True


def notify_waitlist(db: Session, book: Book) -> int:
    """Thông báo ngay cho độc giả đã đăng ký Waitlist khi sách hết bản có người trả."""
    rows = db.scalars(select(Waitlist).where(Waitlist.book_id == book.id)).all()
    if not rows:
        return 0
    for w in rows:
        push_notification(
            db,
            w.user_id,
            title="Sách bạn chờ đã có sẵn!",
            message=f'Cuốn "{book.title}" vừa được trả về kệ ({book.shelf.code if book.shelf else "Thư viện"}). Bạn có thể đặt giữ chỗ ngay.',
            kind="waitlist",
        )
        db.delete(w)
    return len(rows)


def run_reminder_notifications(db: Session) -> int:
    """Cronjob nhắc trước 2 ngày sắp đến hạn trả & trước 2 giờ sắp hết hạn giữ chỗ."""
    now = utcnow()
    sent = 0
    # 1. Nhắc trước 2 ngày khi sắp đến hạn trả sách
    soon_due = now + timedelta(days=2)
    borrows = db.scalars(
        select(BorrowRecord).where(
            BorrowRecord.status == "BORROWED",
            BorrowRecord.due_at > now,
            BorrowRecord.due_at <= soon_due,
        )
    ).all()
    for b in borrows:
        if push_notification(
            db,
            b.user_id,
            title="Sắp đến hạn trả sách",
            message=f'Phiếu {b.code} ("{b.book.title}") sẽ đến hạn trả vào ngày {b.due_at.strftime("%d/%m/%Y")}. Bạn có thể gia hạn trực tuyến trước khi hết hạn.',
            kind="due_soon",
            ref_key=f"due_soon:{b.code}:{b.due_at.date().isoformat()}",
        ):
            sent += 1

    # 2. Báo trước 2 giờ khi phiếu đặt giữ chỗ 24h sắp hết hạn
    soon_exp = now + timedelta(hours=2)
    res_list = db.scalars(
        select(Reservation).where(
            Reservation.status == "ACTIVE",
            Reservation.expires_at > now,
            Reservation.expires_at <= soon_exp,
        )
    ).all()
    for r in res_list:
        if push_notification(
            db,
            r.user_id,
            title="Phiếu giữ chỗ sắp hết hạn",
            message=f'Mã giữ chỗ {r.code} ("{r.book.title}") sẽ hết hạn lúc {r.expires_at.strftime("%H:%M %d/%m/%Y")}. Vui lòng đến quầy nhận sách.',
            kind="res_soon",
            ref_key=f"res_soon:{r.code}",
        ):
            sent += 1

    # 3. Cảnh báo quá hạn trả sách (nhắc 1 lần/ngày cho mọi phiếu đã quá hạn due_at < now)
    cfg = get_settings(db)
    late_fee = int(cfg.get("lateFeePerDay") or 2000)
    overdues = db.scalars(
        select(BorrowRecord).where(
            BorrowRecord.status.in_(("BORROWED", "OVERDUE")),
            BorrowRecord.due_at < now,
        )
    ).all()
    for b in overdues:
        if b.status == "BORROWED":
            b.status = "OVERDUE"
        days_late = max(1, math.ceil((now - b.due_at).total_seconds() / 86400))
        if b.user and b.user.user_type == "lecturer":
            fee_note = "Vui lòng sớm hoàn trả sách cho thư viện (Giảng viên không áp dụng phạt tiền mặt)."
        else:
            est = f"{days_late * late_fee:,}đ".replace(",", ".")
            fee_note = f"Phạt tạm tính: {est} (chưa trừ ngày Lễ/Tết). Vui lòng đến quầy trả sách sớm để tránh tăng phí phạt!"
        if push_notification(
            db,
            b.user_id,
            title=f"Cảnh báo quá hạn trả sách ({days_late} ngày)",
            message=f'Phiếu {b.code} ("{b.book.title}") đã quá hạn từ ngày {b.due_at.strftime("%d/%m/%Y")}. {fee_note}',
            kind="overdue",
            ref_key=f"overdue:{b.code}:{now.date().isoformat()}",
        ):
            sent += 1
    return sent
