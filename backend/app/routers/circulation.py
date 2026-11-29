from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user, require_roles
from ..models import BookCopy, BorrowRecord, Penalty, Reservation, User, utcnow
from ..services import circulation
from ..services.serializers import borrow_out, penalty_out, reservation_out, user_out
from ..services.settings_service import get_settings

router = APIRouter(tags=["Lưu thông & Giữ chỗ"])
STAFF = ("librarian", "admin")


class ReserveIn(BaseModel):
    bookId: int


class CodeIn(BaseModel):
    code: str


class WalkInIn(BaseModel):
    userId: int
    barcode: str


class ReturnIn(BaseModel):
    borrowId: str
    condition: str = "ok"
    damageFee: int | None = None
    lockWeeks: int = 0


# ---------------------------------------------------------------- Độc giả
@router.post("/reservations", status_code=201)
def create_reservation(data: ReserveIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    cfg = get_settings(db)
    res = circulation.reserve(db, user, data.bookId, cfg)
    return {"message": f"Đặt giữ chỗ thành công! Mã đặt chỗ: {res.code} (hiệu lực {cfg['reservationHours']} giờ).", "code": res.code}


@router.delete("/reservations/{code}")
def cancel(code: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    circulation.cancel_reservation(db, user, code)
    return {"message": f"Đã hủy phiếu giữ chỗ {code}."}


@router.get("/reservations")
def list_reservations(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    q = select(Reservation).where(Reservation.status == "ACTIVE").order_by(Reservation.id.desc())
    if user.role == "reader":
        q = q.where(Reservation.user_id == user.id)
    return [reservation_out(r) for r in db.scalars(q).all()]


@router.get("/borrows")
def list_borrows(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    q = select(BorrowRecord).where(BorrowRecord.status.in_(circulation.ACTIVE_BORROW)).order_by(BorrowRecord.id.desc())
    if user.role == "reader":
        q = q.where(BorrowRecord.user_id == user.id)
    return [borrow_out(b) for b in db.scalars(q).all()]


@router.get("/me/borrow-history")
def borrow_history(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Lịch sử các phiếu mượn đã trả của độc giả."""
    rows = db.scalars(
        select(BorrowRecord)
        .where(BorrowRecord.user_id == user.id, BorrowRecord.status == "RETURNED")
        .order_by(BorrowRecord.returned_at.desc())
        .limit(100)
    ).all()
    return [borrow_out(b) for b in rows]


@router.post("/borrows/{code}/renew")
def renew(code: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rec, days = circulation.renew_borrow(db, user, code, get_settings(db))
    return {
        "message": f"Gia hạn phiếu {rec.code} thành công (+{days} ngày). Hạn trả mới: {rec.due_at.strftime('%d/%m/%Y')}.",
        "dueAt": borrow_out(rec)["dueAt"],
    }


@router.get("/penalties")
def list_penalties(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    q = select(Penalty).order_by(Penalty.paid, Penalty.id.desc())
    if user.role == "reader":
        q = q.where(Penalty.user_id == user.id)
    return [penalty_out(p) for p in db.scalars(q).all()]


# ---------------------------------------------------------------- Thủ thư
@router.get("/circulation/readers")
def readers(db: Session = Depends(get_db), user: User = Depends(require_roles(*STAFF))):
    rows = db.scalars(select(User).where(User.role == "reader").order_by(User.full_name)).all()
    out = []
    for u in rows:
        d = user_out(u)
        d["used"] = circulation.used_quota(db, u.id)
        d["unpaid"] = circulation.unpaid_total(db, u.id)
        d["hasOverdue"] = circulation.has_overdue_borrow(db, u.id)
        out.append(d)
    return out


@router.get("/circulation/copy/{barcode}")
def lookup_copy(barcode: str, db: Session = Depends(get_db), user: User = Depends(require_roles(*STAFF))):
    copy = db.scalar(select(BookCopy).where(BookCopy.barcode == barcode.strip()))
    if not copy:
        raise HTTPException(404, f'Không tìm thấy mã cá biệt "{barcode.strip()}".')
    return {"barcode": copy.barcode, "status": copy.status, "bookId": copy.book_id, "title": copy.book.title}


@router.post("/circulation/borrow/reservation")
def borrow_reservation(data: CodeIn, db: Session = Depends(get_db), user: User = Depends(require_roles(*STAFF))):
    cfg = get_settings(db)
    rec = circulation.borrow_by_reservation(db, user, data.code, cfg)
    days = (rec.due_at - rec.borrowed_at).days
    return {"message": f"Đã giao sách cho {rec.user.full_name}. Phiếu mượn {rec.code}, hạn trả sau {days} ngày."}


@router.post("/circulation/borrow/walk-in")
def borrow_walk_in(data: WalkInIn, db: Session = Depends(get_db), user: User = Depends(require_roles(*STAFF))):
    cfg = get_settings(db)
    rec = circulation.borrow_walk_in(db, user, data.userId, data.barcode, cfg)
    days = (rec.due_at - rec.borrowed_at).days
    return {
        "message": f'Mượn Walk-in thành công: "{rec.book.title}" cho {rec.user.full_name}. Phiếu {rec.code}, hạn trả sau {days} ngày.'
    }


@router.post("/circulation/return")
def return_book(data: ReturnIn, db: Session = Depends(get_db), user: User = Depends(require_roles(*STAFF))):
    cfg = get_settings(db)
    rec, pen = circulation.return_book(db, user, data.borrowId, data.condition, cfg, data.damageFee, data.lockWeeks)
    if pen["total"] > 0:
        msg = f"Đã nhận trả sách. Phát sinh phiếu phạt {circulation.fmt_vnd(pen['total'])}."
    elif pen["lecturerLateNote"]:
        msg = f"Đã nhận trả sách. {pen['lecturerLateNote']}."
    else:
        msg = "Đã nhận trả sách, không phát sinh phí phạt."
    if data.lockWeeks:
        msg += f" Đã khóa quyền mượn {data.lockWeeks} tuần."
    return {"message": msg, "total": pen["total"], "excludedHolidays": pen["excludedHolidays"]}


@router.post("/penalties/{code}/pay")
def pay_penalty(code: str, db: Session = Depends(get_db), user: User = Depends(require_roles(*STAFF))):
    p = db.scalar(select(Penalty).where(Penalty.code == code))
    if not p:
        raise HTTPException(404, "Không tìm thấy phiếu phạt.")
    if p.paid:
        raise HTTPException(400, "Phiếu phạt này đã được thu.")
    p.paid = True
    p.paid_at = utcnow()
    db.commit()
    return {"message": f"Đã ghi nhận thu {circulation.fmt_vnd(p.amount)} cho phiếu {p.code}."}
