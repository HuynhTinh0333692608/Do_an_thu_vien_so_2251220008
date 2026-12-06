"""Các API mở rộng: Chat with PDF (RAG), Tóm tắt 3 ý chính, Thông báo, Waitlist, Tiến độ đọc, Đánh giá & Xuất PDF/Excel."""
import csv
import io

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import config
from ..database import get_db
from ..deps import ensure_active, get_current_user, require_roles
from ..models import Book, BookReview, BorrowRecord, Notification, Penalty, ReadingProgress, User, Waitlist, utcnow
from ..services import circulation, doc_ai, receipts
from .digital import ensure_local_doc
from ..services.serializers import ms
from ..services.settings_service import get_settings

router = APIRouter(tags=["AI & Tiện ích nâng cao"])
STAFF = ("librarian", "admin")


# ---------------------------------------------------------------- AI Chat PDF & Quick Summary
class ChatIn(BaseModel):
    question: str = Field(min_length=2, max_length=500)


@router.post("/digital/{book_id}/chat")
def chat_pdf(book_id: int, data: ChatIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    from .digital import _has_full_access

    ensure_active(user)
    b = db.get(Book, book_id)
    is_owner = bool(b and b.submitted_by_id and b.submitted_by_id == user.id)
    if not b or (not b.is_visible and user.role == "reader" and not is_owner):
        raise HTTPException(404, "Không tìm thấy tài liệu.")
    path = ensure_local_doc(b)
    ext = (b.file_path or "").lower().rsplit(".", 1)[-1] if b.file_path else ""
    cfg = get_settings(db)
    full = _has_full_access(db, b, user)
    limit_pages = None if full else cfg["restrictedPreviewPages"]
    safe_text = b.content_text if full else (b.content_text or "")[:18000]
    return doc_ai.chat_with_document(path, ext, b.title, b.summary, safe_text, data.question.strip(), max_pages=limit_pages)


@router.get("/digital/{book_id}/summary")
def quick_summary(book_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    from .digital import _has_full_access

    b = db.get(Book, book_id)
    is_owner = bool(b and b.submitted_by_id and b.submitted_by_id == user.id)
    if not b or (not b.is_visible and user.role == "reader" and not is_owner):
        raise HTTPException(404, "Không tìm thấy tài liệu.")
    path = ensure_local_doc(b)
    ext = (b.file_path or "").lower().rsplit(".", 1)[-1] if b.file_path else ""
    full = _has_full_access(db, b, user)
    safe_text = b.content_text if full else (b.content_text or "")[:18000]
    return doc_ai.quick_summary(path if full else None, ext, b.title, b.summary, safe_text)


# ---------------------------------------------------------------- Thông báo (In-app Bell)
@router.get("/me/notifications")
def list_notifications(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    from ..services.notifications import run_reminder_notifications

    if run_reminder_notifications(db) > 0:
        db.commit()
    rows = db.scalars(
        select(Notification).where(Notification.user_id == user.id).order_by(Notification.id.desc()).limit(40)
    ).all()
    return [
        {"id": n.id, "title": n.title, "message": n.message, "kind": n.kind, "isRead": n.is_read, "at": ms(n.created_at)}
        for n in rows
    ]


@router.post("/me/notifications/{notif_id}/read")
def read_notification(notif_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    n = db.get(Notification, notif_id)
    if n and n.user_id == user.id:
        n.is_read = True
        db.commit()
    return {"ok": True}


@router.post("/me/notifications/read-all")
def read_all_notifications(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    for n in db.scalars(select(Notification).where(Notification.user_id == user.id, Notification.is_read.is_(False))).all():
        n.is_read = True
    db.commit()
    return {"ok": True}


# ---------------------------------------------------------------- Waitlist (Nhận tin khi có sách)
@router.get("/me/waitlist")
def list_waitlist(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return [w.book_id for w in db.scalars(select(Waitlist).where(Waitlist.user_id == user.id)).all()]


@router.post("/books/{book_id}/waitlist")
def toggle_waitlist(book_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    b = db.get(Book, book_id)
    if not b or not b.is_visible:
        raise HTTPException(404, "Không tìm thấy sách.")
    existing = db.scalar(select(Waitlist).where(Waitlist.user_id == user.id, Waitlist.book_id == book_id))
    if existing:
        db.delete(existing)
        db.commit()
        return {"waiting": False, "message": f'Đã hủy đăng ký nhận tin cho "{b.title}".'}
    db.add(Waitlist(user_id=user.id, book_id=book_id))
    db.commit()
    return {"waiting": True, "message": f'Đã đăng ký! Hệ thống sẽ báo ngay khi "{b.title}" có bản trả về kệ.'}


# ---------------------------------------------------------------- Tiến độ đọc PDF
class ProgressIn(BaseModel):
    page: int = Field(ge=1, le=10000)


@router.get("/books/{book_id}/progress")
def get_progress(book_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    row = db.scalar(select(ReadingProgress).where(ReadingProgress.user_id == user.id, ReadingProgress.book_id == book_id))
    return {"page": row.page if row else 1, "updatedAt": ms(row.updated_at) if row else None}


@router.put("/books/{book_id}/progress")
def save_progress(book_id: int, data: ProgressIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    row = db.scalar(select(ReadingProgress).where(ReadingProgress.user_id == user.id, ReadingProgress.book_id == book_id))
    if row:
        row.page = data.page
        row.updated_at = utcnow()
    else:
        db.add(ReadingProgress(user_id=user.id, book_id=book_id, page=data.page))
    db.commit()
    return {"page": data.page}


# ---------------------------------------------------------------- Đánh giá & Bình luận
class ReviewIn(BaseModel):
    rating: int = Field(ge=1, le=5)
    comment: str = Field(default="", max_length=600)


@router.get("/books/{book_id}/reviews")
def list_reviews(book_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = db.scalars(select(BookReview).where(BookReview.book_id == book_id).order_by(BookReview.id.desc())).all()
    avg = round(sum(r.rating for r in rows) / len(rows), 1) if rows else 0.0
    return {
        "avg": avg,
        "count": len(rows),
        "items": [
            {
                "id": r.id,
                "userId": r.user_id,
                "userName": r.user.full_name,
                "userCode": r.user.code,
                "rating": r.rating,
                "comment": r.comment,
                "at": ms(r.created_at),
            }
            for r in rows
        ],
    }


@router.post("/books/{book_id}/reviews")
def save_review(book_id: int, data: ReviewIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if not db.get(Book, book_id):
        raise HTTPException(404, "Không tìm thấy sách.")
    row = db.scalar(select(BookReview).where(BookReview.user_id == user.id, BookReview.book_id == book_id))
    if row:
        row.rating = data.rating
        row.comment = data.comment.strip()
        row.created_at = utcnow()
    else:
        db.add(BookReview(user_id=user.id, book_id=book_id, rating=data.rating, comment=data.comment.strip()))
    db.commit()
    return {"message": "Đã lưu đánh giá của bạn."}


# ---------------------------------------------------------------- In Phiếu mượn & Biên lai phạt PDF
@router.get("/circulation/receipt/borrow/{code}")
def borrow_receipt(code: str, db: Session = Depends(get_db), user: User = Depends(require_roles(*STAFF))):
    b = db.scalar(select(BorrowRecord).where(BorrowRecord.code == code))
    if not b:
        raise HTTPException(404, "Không tìm thấy phiếu mượn.")
    pdf = receipts.borrow_receipt_pdf(b)
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="phieu-muon-{b.code}.pdf"'},
    )


@router.get("/circulation/receipt/penalty/{code}")
def penalty_receipt(code: str, db: Session = Depends(get_db), user: User = Depends(require_roles(*STAFF))):
    p = db.scalar(select(Penalty).where(Penalty.code == code))
    if not p:
        raise HTTPException(404, "Không tìm thấy phiếu phạt.")
    pdf = receipts.penalty_receipt_pdf(p)
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="bien-lai-{p.code}.pdf"'},
    )


# ---------------------------------------------------------------- Xuất báo cáo Excel (CSV UTF-8 BOM)
def _csv_response(filename: str, header: list[str], rows: list[list]) -> Response:
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(header)
    w.writerows(rows)
    # UTF-8 BOM để Microsoft Excel hiển thị đúng tiếng Việt có dấu
    data = ("\ufeff" + buf.getvalue()).encode("utf-8")
    return Response(
        content=data,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/admin/export/overdue")
def export_overdue(db: Session = Depends(get_db), user: User = Depends(require_roles(*STAFF))):
    now = utcnow()
    rows = db.scalars(
        select(BorrowRecord)
        .where(BorrowRecord.status.in_(circulation.ACTIVE_BORROW), (BorrowRecord.status == "OVERDUE") | (BorrowRecord.due_at < now))
        .order_by(BorrowRecord.due_at)
    ).all()
    data = [
        [
            b.code,
            b.user.full_name,
            b.user.code,
            "Giảng viên" if b.user.user_type == "lecturer" else "Sinh viên",
            b.user.email,
            b.book.title,
            b.copy.barcode,
            b.borrowed_at.strftime("%d/%m/%Y"),
            b.due_at.strftime("%d/%m/%Y"),
        ]
        for b in rows
    ]
    return _csv_response(
        "bao-cao-qua-han.csv",
        ["Mã phiếu", "Độc giả", "MSSV/Mã GV", "Đối tượng", "Email", "Nhan đề sách", "Mã cá biệt", "Ngày mượn", "Hạn trả"],
        data,
    )


@router.get("/admin/export/penalties")
def export_penalties(db: Session = Depends(get_db), user: User = Depends(require_roles(*STAFF))):
    rows = db.scalars(select(Penalty).order_by(Penalty.id.desc())).all()
    data = [
        [
            p.code,
            p.user.full_name,
            p.user.code,
            p.book.title,
            p.reason,
            p.amount,
            "Đã thu" if p.paid else "Chưa thu",
            p.created_at.strftime("%d/%m/%Y %H:%M"),
            p.paid_at.strftime("%d/%m/%Y %H:%M") if p.paid_at else "",
        ]
        for p in rows
    ]
    return _csv_response(
        "bao-cao-tien-phat.csv",
        ["Mã phạt", "Độc giả", "MSSV/Mã GV", "Sách", "Lý do", "Số tiền (VND)", "Trạng thái", "Ngày lập", "Ngày thu"],
        data,
    )
