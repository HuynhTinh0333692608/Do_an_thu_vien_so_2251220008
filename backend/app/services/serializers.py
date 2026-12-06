from datetime import datetime, timezone

from ..models import Book, BorrowRecord, Penalty, Reservation, SystemLog, User


def ms(dt: datetime | None) -> int | None:
    if dt is None:
        return None
    return int(dt.replace(tzinfo=timezone.utc).timestamp() * 1000)


def user_out(u: User) -> dict:
    return {
        "id": u.id,
        "name": u.full_name,
        "email": u.email,
        "code": u.code,
        "role": u.role,
        "type": u.user_type,
        "className": u.class_name or "",
        "subject": u.subject or "",
        "mustChangePassword": bool(u.must_change_password),
        "status": u.status,
        "lockedUntil": ms(u.locked_until),
        "lockReason": u.lock_reason,
        "approvedUploadsCount": int(u.approved_uploads_count or 0),
        "restrictedReadCredits": int(u.restricted_read_credits or 0),
        "createdAt": ms(u.created_at),
    }


def shelf_label(book: Book) -> str:
    if not book.shelf:
        return "Kho số (không có bản giấy)"
    parts = [f"Tầng {book.shelf.floor}"]
    if book.shelf.aisle:
        parts.append(f"Dãy {book.shelf.aisle}")
    parts.append(f"Kệ {book.shelf.code}")
    return " - ".join(parts)


def book_out(b: Book, staff: bool = False) -> dict:
    copies = b.copies
    count = lambda st: sum(1 for c in copies if c.status == st)  # noqa: E731
    ext = (b.file_name or "").rsplit(".", 1)[-1].lower() if b.file_name else None
    data = {
        "id": b.id,
        "code": f"TV-{b.id:04d}",
        "title": b.title,
        "author": b.author,
        "isbn": b.isbn or "",
        "callNumber": b.call_number or "",
        "year": b.publish_year,
        "categoryId": b.category_id,
        "shelfId": b.shelf_id,
        "shelfCode": b.shelf.code if b.shelf else None,
        "shelfLabel": shelf_label(b),
        "price": b.price,
        "digitalPrice": int(b.digital_price or 0),
        "pageCount": int(b.page_count or 0),
        "access": b.access_level,
        "isVisible": bool(b.is_visible),
        "submittedById": b.submitted_by_id,
        "approvalStatus": b.approval_status or "APPROVED",
        "hasDigital": bool(b.file_path),
        "fileName": b.file_name,
        "fileKind": ext,
        "coverUrl": f"/api/files/covers/{b.cover_path}" if b.cover_path else None,
        "summary": b.summary,
        "hue": (b.id * 47) % 360,
        "counts": {
            "total": len(copies),
            "available": count("AVAILABLE"),
            "reserved": count("RESERVED"),
            "borrowed": count("BORROWED"),
        },
        "createdAt": ms(b.created_at),
    }
    if staff:
        data["copies"] = [{"id": c.id, "barcode": c.barcode, "status": c.status} for c in copies]
    return data


def reservation_out(r: Reservation) -> dict:
    return {
        "code": r.code,
        "bookId": r.book_id,
        "bookTitle": r.book.title,
        "barcode": r.copy.barcode,
        "userId": r.user_id,
        "userName": r.user.full_name,
        "userCode": r.user.code,
        "createdAt": ms(r.created_at),
        "expiresAt": ms(r.expires_at),
        "status": r.status,
    }


def borrow_out(b: BorrowRecord) -> dict:
    return {
        "id": b.code,
        "bookId": b.book_id,
        "bookTitle": b.book.title,
        "bookPrice": b.book.price,
        "barcode": b.copy.barcode,
        "userId": b.user_id,
        "userName": b.user.full_name,
        "userCode": b.user.code,
        "userType": b.user.user_type,
        "borrowedAt": ms(b.borrowed_at),
        "dueAt": ms(b.due_at),
        "returnedAt": ms(b.returned_at),
        "renewedCount": b.renewed_count,
        "status": b.status,
        "condition": b.condition,
        "source": b.source,
    }


def penalty_out(p: Penalty) -> dict:
    return {
        "id": p.code,
        "userId": p.user_id,
        "userName": p.user.full_name,
        "userCode": p.user.code,
        "bookId": p.book_id,
        "bookTitle": p.book.title,
        "reason": p.reason,
        "amount": p.amount,
        "paid": p.paid,
        "paymentStatus": "PAID" if p.paid else (p.payment_status or "UNPAID"),
        "transferNote": p.transfer_note or f"PHAT {p.user.code} {p.code.replace('-', '')}",
        "createdAt": ms(p.created_at),
        "paidAt": ms(p.paid_at),
    }


def log_out(item: SystemLog) -> dict:
    return {
        "id": item.id,
        "actorName": item.actor_name,
        "action": item.action,
        "target": item.target,
        "detail": item.detail,
        "at": ms(item.created_at),
    }
