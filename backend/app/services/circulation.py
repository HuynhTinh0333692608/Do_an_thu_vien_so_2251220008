"""Nghiệp vụ Lưu thông (Circulation), Giữ chỗ (Reservation), Gia hạn (Renewal) & Scheduler.

Các thao tác ghi dùng SELECT ... FOR UPDATE (Database Transaction Lock) trên bản sao sách
để chống tranh chấp "bản sao cuối cùng" khi nhiều người đặt/mượn cùng lúc.
"""
import math
import uuid
from datetime import date, datetime, timedelta

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..models import Book, BookCopy, BorrowRecord, Holiday, Penalty, Reservation, User, utcnow
from .audit import write_log
from .notifications import notify_waitlist, push_notification, run_reminder_notifications
from .settings_service import reader_limits

ACTIVE_BORROW = ("BORROWED", "OVERDUE")
CONDITIONS = ("ok", "damaged", "lost-cash", "lost-replace")


def bad(msg: str, code: int = 400):
    raise HTTPException(status_code=code, detail=msg)


def fmt_vnd(n: int) -> str:
    return f"{n:,}".replace(",", ".") + "đ"


def check_auto_unlock(db: Session, user: User) -> None:
    """Nếu tài khoản bị khóa có thời hạn và đã hết hạn khóa thì tự mở khóa."""
    if user.status == "locked" and user.locked_until and user.locked_until <= utcnow():
        user.status = "active"
        user.locked_until = None
        user.lock_reason = None
        db.flush()


def used_quota(db: Session, user_id: int) -> int:
    borrowing = db.scalar(
        select(func.count()).select_from(BorrowRecord).where(
            BorrowRecord.user_id == user_id, BorrowRecord.status.in_(ACTIVE_BORROW)
        )
    )
    reserving = db.scalar(
        select(func.count()).select_from(Reservation).where(
            Reservation.user_id == user_id, Reservation.status == "ACTIVE"
        )
    )
    return (borrowing or 0) + (reserving or 0)


def has_overdue_borrow(db: Session, user_id: int) -> bool:
    now = utcnow()
    found = db.scalar(
        select(BorrowRecord.id)
        .where(
            BorrowRecord.user_id == user_id,
            BorrowRecord.status.in_(ACTIVE_BORROW),
            (BorrowRecord.status == "OVERDUE") | (BorrowRecord.due_at < now),
        )
        .limit(1)
    )
    return found is not None


def unpaid_total(db: Session, user_id: int) -> int:
    return db.scalar(
        select(func.coalesce(func.sum(Penalty.amount), 0)).where(Penalty.user_id == user_id, Penalty.paid.is_(False))
    ) or 0


def _temp_code() -> str:
    return "TMP-" + uuid.uuid4().hex[:20]


def _check_reader_eligible(db: Session, reader: User) -> None:
    check_auto_unlock(db, reader)
    if reader.status == "locked":
        until = f" đến {reader.locked_until.strftime('%d/%m/%Y')}" if reader.locked_until else ""
        reason = f" ({reader.lock_reason})" if reader.lock_reason else ""
        bad(f"Tài khoản {reader.full_name} đang bị đình chỉ{until}{reason}.")
    if unpaid_total(db, reader.id):
        bad(f"{reader.full_name} còn khoản phạt chưa thanh toán tại quầy thủ thư.")
    if has_overdue_borrow(db, reader.id):
        bad(f"{reader.full_name} đang có sách quá hạn chưa trả. Vui lòng trả sách trước.")


# ------------------------------------------------------------------ Giữ chỗ
def reserve(db: Session, user: User, book_id: int, cfg: dict) -> Reservation:
    if user.role != "reader":
        bad("Chỉ độc giả mới có thể đặt giữ chỗ.")
    today_vn = (utcnow() + timedelta(hours=7)).date()
    hol = db.scalar(select(Holiday).where(Holiday.holiday_date == today_vn))
    if hol:
        bad(f"Hôm nay ({today_vn.strftime('%d/%m/%Y')} – {hol.name}) thư viện đóng cửa nghỉ lễ, tạm ngưng đặt giữ chỗ sách giấy.")
    _check_reader_eligible(db, user)
    book = db.get(Book, book_id)
    if not book or not book.is_visible:
        bad("Không tìm thấy sách.", 404)
    if not book.copies:
        bad("Tài liệu này chỉ có bản số, không thể đặt giữ chỗ.")
    dup_res = db.scalar(
        select(func.count()).select_from(Reservation).where(
            Reservation.user_id == user.id, Reservation.book_id == book_id, Reservation.status == "ACTIVE"
        )
    )
    dup_borrow = db.scalar(
        select(func.count()).select_from(BorrowRecord).where(
            BorrowRecord.user_id == user.id, BorrowRecord.book_id == book_id, BorrowRecord.status.in_(ACTIVE_BORROW)
        )
    )
    if dup_res or dup_borrow:
        bad("Bạn đã đặt giữ chỗ hoặc đang mượn cuốn sách này.")
    limit, _, _ = reader_limits(user, cfg)
    if used_quota(db, user.id) >= limit:
        bad(f"Vượt hạn mức gộp: tối đa {limit} cuốn (đang mượn + đang giữ chỗ).")

    # Database Transaction Lock: khóa dòng bản sao AVAILABLE đầu tiên
    copy = db.execute(
        select(BookCopy)
        .where(BookCopy.book_id == book_id, BookCopy.status == "AVAILABLE")
        .order_by(BookCopy.id)
        .limit(1)
        .with_for_update()
    ).scalar_one_or_none()
    if not copy:
        db.rollback()
        bad("Rất tiếc, hiện không còn bản sao nào có sẵn (bản cuối cùng vừa được giữ chỗ).")

    now = utcnow()
    copy.status = "RESERVED"
    res = Reservation(
        code=_temp_code(),
        book_id=book_id,
        copy_id=copy.id,
        user_id=user.id,
        created_at=now,
        expires_at=now + timedelta(hours=cfg["reservationHours"]),
        status="ACTIVE",
    )
    db.add(res)
    db.flush()
    res.code = f"GC-{res.id:04d}"
    db.commit()
    return res


def cancel_reservation(db: Session, user: User, code: str) -> Reservation:
    res = db.scalar(select(Reservation).where(Reservation.code == code, Reservation.status == "ACTIVE"))
    if not res:
        bad("Không tìm thấy phiếu giữ chỗ đang hiệu lực.", 404)
    if user.role == "reader" and res.user_id != user.id:
        bad("Bạn không thể hủy phiếu của người khác.", 403)
    copy = db.execute(select(BookCopy).where(BookCopy.id == res.copy_id).with_for_update()).scalar_one()
    if copy.status == "RESERVED":
        copy.status = "AVAILABLE"
    res.status = "CANCELLED"
    db.commit()
    return res


# ------------------------------------------------------------------ Gia hạn trực tuyến
def renew_borrow(db: Session, user: User, borrow_code: str, cfg: dict) -> tuple[BorrowRecord, int]:
    """Gia hạn tối đa 1 lần (+5 ngày SV / +7 ngày GV), trước hạn, không nợ phạt, còn bản rảnh."""
    rec = db.scalar(select(BorrowRecord).where(BorrowRecord.code == borrow_code, BorrowRecord.status.in_(ACTIVE_BORROW)))
    if not rec:
        bad("Không tìm thấy phiếu mượn đang hoạt động.", 404)
    if user.role == "reader" and rec.user_id != user.id:
        bad("Bạn không có quyền gia hạn phiếu mượn của người khác.", 403)
    reader = db.get(User, rec.user_id)
    check_auto_unlock(db, reader)
    if reader.status == "locked":
        bad("Tài khoản đang bị đình chỉ, không thể gia hạn.")
    if unpaid_total(db, reader.id):
        bad("Bạn còn khoản phạt chưa thanh toán, không thể gia hạn.")
    now = utcnow()
    if now > rec.due_at or rec.status == "OVERDUE":
        bad("Sách đã quá hạn trả, không thể gia hạn trực tuyến. Vui lòng mang sách đến quầy.")
    max_renew = cfg["maxRenewals"]
    if rec.renewed_count >= max_renew:
        bad(f"Phiếu mượn này đã được gia hạn tối đa ({max_renew} lần).")
    # Kiểm tra đầu sách còn ít nhất 1 bản sao rảnh (AVAILABLE)
    free_copy = db.scalar(
        select(BookCopy.id).where(BookCopy.book_id == rec.book_id, BookCopy.status == "AVAILABLE").limit(1)
    )
    if not free_copy:
        bad("Đầu sách này hiện không còn bản sao rảnh (hoặc đang có người đặt giữ chỗ), không thể gia hạn.")

    _, _, renew_days = reader_limits(reader, cfg)
    rec.due_at = rec.due_at + timedelta(days=renew_days)
    rec.renewed_count += 1
    write_log(db, user, "RENEW_BORROW", rec.code, f"Gia hạn +{renew_days} ngày cho {reader.code}")
    db.commit()
    return rec, renew_days


# ------------------------------------------------------------------ Mượn
def _new_borrow(db: Session, *, copy: BookCopy, user: User, librarian: User, cfg: dict, source: str) -> BorrowRecord:
    _, days, _ = reader_limits(user, cfg)
    now = utcnow()
    copy.status = "BORROWED"
    rec = BorrowRecord(
        code=_temp_code(),
        book_id=copy.book_id,
        copy_id=copy.id,
        user_id=user.id,
        librarian_id=librarian.id,
        borrowed_at=now,
        due_at=now + timedelta(days=days),
        status="BORROWED",
        source=source,
    )
    db.add(rec)
    db.flush()
    rec.code = f"PM-{rec.id:04d}"
    return rec


def borrow_by_reservation(db: Session, librarian: User, code: str, cfg: dict) -> BorrowRecord:
    res = db.scalar(
        select(Reservation).where(func.lower(Reservation.code) == code.strip().lower(), Reservation.status == "ACTIVE")
    )
    if not res:
        bad("Mã giữ chỗ không hợp lệ hoặc đã được sử dụng/hết hạn.", 404)
    if res.expires_at <= utcnow():
        bad("Phiếu giữ chỗ đã hết hạn, bản sao sẽ được giải phóng.")
    reader = db.get(User, res.user_id)
    _check_reader_eligible(db, reader)
    copy = db.execute(select(BookCopy).where(BookCopy.id == res.copy_id).with_for_update()).scalar_one()
    rec = _new_borrow(db, copy=copy, user=reader, librarian=librarian, cfg=cfg, source="RESERVATION")
    res.status = "FULFILLED"
    db.commit()
    return rec


def borrow_walk_in(db: Session, librarian: User, reader_id: int, barcode: str, cfg: dict) -> BorrowRecord:
    reader = db.get(User, reader_id)
    if not reader or reader.role != "reader":
        bad("Vui lòng chọn độc giả hợp lệ.")
    if not barcode.strip():
        bad("Vui lòng quét hoặc nhập mã cá biệt (barcode) của sách.")
    _check_reader_eligible(db, reader)
    copy = db.execute(
        select(BookCopy).where(func.lower(BookCopy.barcode) == barcode.strip().lower()).with_for_update()
    ).scalar_one_or_none()
    if not copy:
        bad(f'Không tìm thấy mã cá biệt "{barcode.strip()}" trong hệ thống.', 404)
    if copy.status == "RESERVED":
        bad(
            f'CHẶN WALK-IN: bản "{copy.barcode}" đang ở trạng thái RESERVED (đã có độc giả giữ chỗ). '
            'Hãy dùng chức năng "Nhận sách đã đặt".'
        )
    if copy.status != "AVAILABLE":
        bad(f'Bản "{copy.barcode}" không sẵn sàng cho mượn (trạng thái: {copy.status}).')
    # Không cho mượn 2 cuốn cùng nhan đề
    dup = db.scalar(
        select(BorrowRecord.id)
        .where(BorrowRecord.user_id == reader.id, BorrowRecord.book_id == copy.book_id, BorrowRecord.status.in_(ACTIVE_BORROW))
        .limit(1)
    )
    if dup:
        bad(f"{reader.full_name} đang mượn một bản khác của đầu sách này (không được mượn trùng nhan đề).")
    limit, _, _ = reader_limits(reader, cfg)
    if used_quota(db, reader.id) >= limit:
        who = "GV" if reader.user_type == "lecturer" else "SV"
        bad(f"Vượt hạn mức gộp: {reader.full_name} ({who}) tối đa {limit} cuốn.")
    rec = _new_borrow(db, copy=copy, user=reader, librarian=librarian, cfg=cfg, source="WALKIN")
    db.commit()
    return rec


# ------------------------------------------------------------------ Trả & phạt (trừ Lễ/Tết)
def count_overdue_days(due_at: datetime, now: datetime, holidays: set[date]) -> tuple[int, int]:
    """Trả về (số ngày tính phạt sau khi trừ Lễ/Tết, số ngày Lễ/Tết đã trừ)."""
    if now <= due_at:
        return 0, 0
    raw_days = math.ceil((now - due_at).total_seconds() / 86400)
    excluded = 0
    for i in range(1, raw_days + 1):
        day = (due_at + timedelta(days=i)).date()
        if day in holidays:
            excluded += 1
    return max(0, raw_days - excluded), excluded


def calc_penalty(
    borrow: BorrowRecord,
    book: Book,
    condition: str,
    cfg: dict,
    now: datetime,
    holidays: set[date] | None = None,
    damage_fee: int | None = None,
    user_type: str = "student",
) -> dict:
    items: list[dict] = []
    overdue_days, excluded = count_overdue_days(borrow.due_at, now, holidays or set())
    lecturer_late_note = None
    if overdue_days > 0:
        if user_type == "lecturer":
            # Giảng viên: ghi nhận vào danh sách vi phạm định kỳ, không tính phạt tiền mặt
            lecturer_late_note = f"Trả trễ {overdue_days} ngày (Giảng viên – ghi nhận vi phạm định kỳ)"
        else:
            note = f" (đã trừ {excluded} ngày lễ/Tết)" if excluded else ""
            items.append(
                {
                    "label": f"Trả trễ {overdue_days} ngày{note} × {fmt_vnd(cfg['lateFeePerDay'])}",
                    "amount": overdue_days * cfg["lateFeePerDay"],
                }
            )
    if condition == "damaged":
        if damage_fee is not None and damage_fee > 0:
            items.append({"label": f"Rách/hỏng trang – chi phí tái tạo ({fmt_vnd(damage_fee)})", "amount": int(damage_fee)})
        else:
            items.append(
                {
                    "label": f"Hư hỏng ({cfg['damagedPercent']}% giá bìa {fmt_vnd(book.price)})",
                    "amount": round(book.price * cfg["damagedPercent"] / 100),
                }
            )
    if condition == "lost-cash":
        items.append(
            {
                "label": f"Mất sách – đền {cfg['lostMultiplier']}× giá bìa ({fmt_vnd(book.price)})",
                "amount": int(book.price * cfg["lostMultiplier"]),
            }
        )
    if condition == "lost-replace":
        items.append(
            {
                "label": "Mất sách – đền sách mới (độc giả mang sách mới) + phí xử lý",
                "amount": cfg["lostReplaceFee"],
            }
        )
    return {
        "items": items,
        "overdueDays": overdue_days,
        "excludedHolidays": excluded,
        "lecturerLateNote": lecturer_late_note,
        "total": sum(i["amount"] for i in items),
    }


def return_book(
    db: Session,
    librarian: User,
    borrow_code: str,
    condition: str,
    cfg: dict,
    damage_fee: int | None = None,
    lock_weeks: int = 0,
) -> tuple[BorrowRecord, dict]:
    if condition not in CONDITIONS:
        bad("Tình trạng sách không hợp lệ.")
    rec = db.scalar(select(BorrowRecord).where(BorrowRecord.code == borrow_code, BorrowRecord.status.in_(ACTIVE_BORROW)))
    if not rec:
        bad("Không tìm thấy phiếu mượn đang hoạt động.", 404)
    now = utcnow()
    holidays = set(db.scalars(select(Holiday.holiday_date)).all())
    reader = db.get(User, rec.user_id)
    pen = calc_penalty(rec, rec.book, condition, cfg, now, holidays, damage_fee, reader.user_type)
    copy = db.execute(select(BookCopy).where(BookCopy.id == rec.copy_id).with_for_update()).scalar_one()
    copy.status = "AVAILABLE" if condition == "ok" else ("DAMAGED" if condition == "damaged" else "LOST")
    rec.status = "RETURNED"
    rec.returned_at = now
    rec.condition = condition

    if pen["total"] > 0 or pen["lecturerLateNote"]:
        parts = [i["label"] for i in pen["items"]]
        if pen["lecturerLateNote"]:
            parts.insert(0, pen["lecturerLateNote"])
        p = Penalty(
            code=_temp_code(),
            borrow_id=rec.id,
            user_id=rec.user_id,
            book_id=rec.book_id,
            reason="; ".join(parts)[:500],
            amount=pen["total"],
            paid=(pen["total"] == 0),
            created_at=now,
            paid_at=(now if pen["total"] == 0 else None),
        )
        db.add(p)
        db.flush()
        p.code = f"PT-{p.id:04d}"
        if pen["total"] > 0:
            push_notification(
                db,
                rec.user_id,
                title="Phát sinh khoản phạt mới",
                message=f'Phiếu phạt {p.code} ({fmt_vnd(pen["total"])}) cho cuốn "{rec.book.title}": {p.reason}. Vui lòng thanh toán tại quầy.',
                kind="penalty",
            )

    if copy.status == "AVAILABLE":
        notify_waitlist(db, rec.book)

    if lock_weeks and 1 <= lock_weeks <= 4:
        reader.status = "locked"
        reader.locked_until = now + timedelta(weeks=lock_weeks)
        reader.lock_reason = f"Vi phạm nội quy mượn trả ({rec.code})"
        write_log(db, librarian, "LOCK_USER", reader.code, f"Khóa {lock_weeks} tuần sau khi trả phiếu {rec.code}")

    db.commit()
    return rec, pen


# ------------------------------------------------------------------ Scheduler
def run_scheduler(db: Session) -> dict:
    """Giải phóng giữ chỗ quá hạn, đánh dấu Overdue và tự mở khóa tài khoản hết hạn đình chỉ."""
    now = utcnow()
    released = 0
    expired = db.scalars(
        select(Reservation).where(Reservation.status == "ACTIVE", Reservation.expires_at <= now)
    ).all()
    for r in expired:
        copy = db.execute(select(BookCopy).where(BookCopy.id == r.copy_id).with_for_update()).scalar_one()
        if copy.status == "RESERVED":
            copy.status = "AVAILABLE"
        r.status = "EXPIRED"
        released += 1
    overdue = db.scalars(select(BorrowRecord).where(BorrowRecord.status == "BORROWED", BorrowRecord.due_at < now)).all()
    for b in overdue:
        b.status = "OVERDUE"
    unlocked = 0
    to_unlock = db.scalars(
        select(User).where(User.status == "locked", User.locked_until.is_not(None), User.locked_until <= now)
    ).all()
    for u in to_unlock:
        u.status = "active"
        u.locked_until = None
        u.lock_reason = None
        unlocked += 1
    reminders = run_reminder_notifications(db)
    db.commit()
    return {"released": released, "overdue": len(overdue), "unlocked": unlocked, "reminders": reminders}
