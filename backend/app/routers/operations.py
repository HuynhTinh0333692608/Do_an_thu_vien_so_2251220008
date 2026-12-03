"""4 quy trình thư viện đại học mở rộng:
1. Đề xuất bổ sung sách (Acquisitions)
2. Kiểm kê, Bảo quản & Thanh lọc kho (Inventory, Preservation & Weeding)
3. Xác nhận hoàn thành nghĩa vụ thư viện / Ra trường (Library Clearance + PDF)
4. Quản lý Phòng máy tính (90 phút/lượt), Phòng học nhóm & Tủ gửi đồ (Space Management)
"""
from datetime import timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import ensure_active, get_current_user, require_roles
from ..models import (
    Book, BookCopy, BookRequest, BorrowRecord, InventoryAudit, Penalty, Reservation, Shelf, SpaceBooking, SpaceResource, User, utcnow,
)
from ..services import circulation, receipts
from ..services.audit import write_log
from ..services.notifications import push_notification
from ..services.serializers import ms, user_out

router = APIRouter(prefix="/operations", tags=["Nghiệp vụ mở rộng"])
STAFF = ("librarian", "admin")

REQ_STATUS_LABEL = {
    "PENDING": "Chờ duyệt",
    "APPROVED": "Đã duyệt mua",
    "ORDERED": "Đã đặt hàng",
    "RECEIVED": "Đã nhập kho",
    "REJECTED": "Từ chối",
}


# ================================================================ 1. ĐỀ XUẤT BỔ SUNG SÁCH
class BookRequestIn(BaseModel):
    title: str = Field(min_length=2, max_length=300)
    author: str = Field(default="", max_length=200)
    year: int | None = None
    reason: str = Field(default="", max_length=500)


class BookRequestReview(BaseModel):
    status: Literal["PENDING", "APPROVED", "ORDERED", "RECEIVED", "REJECTED"]
    staffNote: str = Field(default="", max_length=300)


def _req_out(r: BookRequest) -> dict:
    return {
        "id": r.id,
        "userId": r.user_id,
        "userName": r.user.full_name,
        "userCode": r.user.code,
        "userType": r.user.user_type,
        "title": r.title,
        "author": r.author,
        "year": r.publish_year,
        "reason": r.reason,
        "status": r.status,
        "staffNote": r.staff_note,
        "createdAt": ms(r.created_at),
        "updatedAt": ms(r.updated_at),
    }


@router.get("/requests")
def list_requests(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    q = select(BookRequest).order_by(BookRequest.id.desc())
    if user.role == "reader":
        q = q.where(BookRequest.user_id == user.id)
    return [_req_out(r) for r in db.scalars(q).all()]


@router.post("/requests", status_code=201)
def create_request(data: BookRequestIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    ensure_active(user)
    req = BookRequest(
        user_id=user.id,
        title=data.title.strip(),
        author=data.author.strip(),
        publish_year=data.year,
        reason=data.reason.strip(),
        status="PENDING",
    )
    db.add(req)
    db.commit()
    return {"id": req.id, "message": f'Đã gửi đề xuất bổ sung sách "{req.title}".'}


@router.put("/requests/{req_id}")
def review_request(
    req_id: int,
    data: BookRequestReview,
    db: Session = Depends(get_db),
    staff: User = Depends(require_roles(*STAFF)),
):
    req = db.get(BookRequest, req_id)
    if not req:
        raise HTTPException(404, "Không tìm thấy đề xuất.")
    req.status = data.status
    req.staff_note = data.staffNote.strip()
    label = REQ_STATUS_LABEL[data.status]
    push_notification(
        db,
        req.user_id,
        title=f"Cập nhật đề xuất sách: {label}",
        message=f'Đề xuất "{req.title}" đã chuyển sang trạng thái "{label}".' + (f" Ghi chú: {req.staff_note}" if req.staff_note else ""),
        kind="info",
    )
    write_log(db, staff, "REVIEW_BOOK_REQUEST", f"DX-{req.id}", f'{label} "{req.title}"')
    db.commit()
    return {"message": f'Đã cập nhật đề xuất sang "{label}".'}


# ================================================================ 2. KIỂM KÊ & THANH LỌC KHO
class InventoryAuditIn(BaseModel):
    shelfId: int
    barcodes: list[str]
    note: str = Field(default="", max_length=300)


@router.get("/inventory/audits")
def list_audits(db: Session = Depends(get_db), staff: User = Depends(require_roles(*STAFF))):
    rows = db.scalars(select(InventoryAudit).order_by(InventoryAudit.id.desc()).limit(30)).all()
    return [
        {
            "id": a.id,
            "shelfId": a.shelf_id,
            "shelfCode": a.shelf.code,
            "librarianName": a.librarian.full_name if a.librarian else "—",
            "expectedCount": a.expected_count,
            "scannedCount": a.scanned_count,
            "missing": [x for x in a.missing_barcodes.split(",") if x],
            "misplaced": [x for x in a.misplaced_barcodes.split(",") if x],
            "note": a.note,
            "at": ms(a.created_at),
        }
        for a in rows
    ]


@router.post("/inventory/audit", status_code=201)
def run_audit(data: InventoryAuditIn, db: Session = Depends(get_db), staff: User = Depends(require_roles(*STAFF))):
    """Đối chiếu danh sách mã cá biệt quét thực tế trên kệ với CSDL để phát hiện thất lạc / nhầm kệ."""
    shelf = db.get(Shelf, data.shelfId)
    if not shelf:
        raise HTTPException(404, "Không tìm thấy kệ sách.")
    # Các bản sao kỳ vọng đang nằm trên kệ này (trạng thái AVAILABLE hoặc RESERVED)
    expected_copies = db.scalars(
        select(BookCopy)
        .join(Book, Book.id == BookCopy.book_id)
        .where(Book.shelf_id == shelf.id, BookCopy.status.in_(("AVAILABLE", "RESERVED")))
    ).all()
    expected_map = {c.barcode.upper(): c.barcode for c in expected_copies}
    scanned_clean = {b.strip().upper(): b.strip() for b in data.barcodes if b.strip()}

    missing = [orig for k, orig in expected_map.items() if k not in scanned_clean]
    misplaced = [orig for k, orig in scanned_clean.items() if k not in expected_map]

    audit = InventoryAudit(
        shelf_id=shelf.id,
        librarian_id=staff.id,
        expected_count=len(expected_map),
        scanned_count=len(scanned_clean),
        missing_barcodes=",".join(missing),
        misplaced_barcodes=",".join(misplaced),
        note=data.note.strip(),
    )
    db.add(audit)
    write_log(db, staff, "INVENTORY_AUDIT", shelf.code, f"Kỳ vọng {len(expected_map)}, quét {len(scanned_clean)}, thiếu {len(missing)}, nhầm kệ {len(misplaced)}")
    db.commit()
    return {
        "id": audit.id,
        "expectedCount": len(expected_map),
        "scannedCount": len(scanned_clean),
        "missing": missing,
        "misplaced": misplaced,
        "message": f"Kiểm kê kệ {shelf.code} hoàn tất: thiếu {len(missing)} bản, xếp nhầm/lạ {len(misplaced)} bản.",
    }


# ================================================================ 3. XÁC NHẬN RA TRƯỜNG (LIBRARY CLEARANCE)
def _clearance_check(db: Session, user: User) -> dict:
    active_borrows = db.scalars(
        select(BorrowRecord).where(BorrowRecord.user_id == user.id, BorrowRecord.status.in_(circulation.ACTIVE_BORROW))
    ).all()
    active_res = db.scalars(
        select(Reservation).where(Reservation.user_id == user.id, Reservation.status == "ACTIVE")
    ).all()
    unpaid = circulation.unpaid_total(db, user.id)
    issues = []
    if active_borrows:
        issues.append(f"Còn {len(active_borrows)} cuốn sách đang mượn chưa trả.")
    if active_res:
        issues.append(f"Còn {len(active_res)} phiếu giữ chỗ đang hiệu lực.")
    if unpaid > 0:
        issues.append(f"Còn nợ {circulation.fmt_vnd(unpaid)} tiền phạt chưa thanh toán.")
    return {
        "user": user_out(user),
        "eligible": len(issues) == 0,
        "borrowingCount": len(active_borrows),
        "reservingCount": len(active_res),
        "unpaidTotal": unpaid,
        "issues": issues,
    }


@router.get("/clearance/me")
def my_clearance(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return _clearance_check(db, user)


@router.get("/clearance/{user_id}")
def check_clearance(user_id: int, db: Session = Depends(get_db), staff: User = Depends(require_roles(*STAFF))):
    u = db.get(User, user_id)
    if not u:
        raise HTTPException(404, "Không tìm thấy người dùng.")
    return _clearance_check(db, u)


@router.get("/clearance/{user_id}/pdf")
def clearance_pdf(user_id: int, db: Session = Depends(get_db), staff: User = Depends(require_roles(*STAFF))):
    u = db.get(User, user_id)
    if not u:
        raise HTTPException(404, "Không tìm thấy người dùng.")
    info = _clearance_check(db, u)
    if not info["eligible"]:
        raise HTTPException(400, "Chưa đủ điều kiện cấp giấy xác nhận: " + " ".join(info["issues"]))
    write_log(db, staff, "ISSUE_CLEARANCE", u.code, f"Cấp giấy xác nhận hoàn thành nghĩa vụ thư viện cho {u.full_name}")
    db.commit()
    pdf = receipts.clearance_certificate_pdf(u)
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="xac-nhan-thu-vien-{u.code}.pdf"'},
    )


# ================================================================ 4. PHÒNG MÁY (90 PHÚT) & PHÒNG HỌC NHÓM / TỦ ĐỒ
class SpaceCreateIn(BaseModel):
    code: str = Field(min_length=2, max_length=30)
    name: str = Field(min_length=2, max_length=120)
    kind: Literal["PC", "GROUP_ROOM", "LOCKER"] = "PC"
    location: str = Field(default="", max_length=120)
    capacity: int = Field(default=1, ge=1, le=50)


class SpaceBookIn(BaseModel):
    userId: int | None = None
    minutes: int = Field(default=90, ge=15, le=240)
    note: str = Field(default="", max_length=200)


@router.get("/spaces")
def list_spaces(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    resources = db.scalars(select(SpaceResource).order_by(SpaceResource.kind, SpaceResource.code)).all()
    active_bookings = db.scalars(select(SpaceBooking).where(SpaceBooking.status == "ACTIVE")).all()
    by_res = {b.resource_id: b for b in active_bookings}
    out = []
    for r in resources:
        b = by_res.get(r.id)
        out.append(
            {
                "id": r.id,
                "code": r.code,
                "name": r.name,
                "kind": r.kind,
                "location": r.location,
                "capacity": r.capacity,
                "status": "IN_USE" if b else r.status,
                "booking": (
                    {
                        "id": b.id,
                        "userId": b.user_id,
                        "userName": b.user.full_name,
                        "userCode": b.user.code,
                        "checkedInAt": ms(b.checked_in_at),
                        "dueAt": ms(b.due_at),
                        "note": b.note,
                    }
                    if b
                    else None
                ),
            }
        )
    return out


@router.post("/spaces", status_code=201)
def create_space(data: SpaceCreateIn, db: Session = Depends(get_db), staff: User = Depends(require_roles(*STAFF))):
    code = data.code.strip().upper()
    if db.scalar(select(SpaceResource).where(func.upper(SpaceResource.code) == code)):
        raise HTTPException(400, "Mã tài nguyên không gian đã tồn tại.")
    r = SpaceResource(code=code, name=data.name.strip(), kind=data.kind, location=data.location.strip(), capacity=data.capacity)
    db.add(r)
    db.commit()
    return {"id": r.id, "message": f"Đã thêm {r.name} ({r.code})."}


@router.post("/spaces/{resource_id}/book", status_code=201)
def book_space(resource_id: int, data: SpaceBookIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    res = db.get(SpaceResource, resource_id)
    if not res:
        raise HTTPException(404, "Không tìm thấy máy tính/phòng/tủ đồ.")
    if res.status == "MAINTENANCE":
        raise HTTPException(400, f"{res.name} đang bảo trì.")
    target_user = user
    if user.role in STAFF and data.userId:
        target_user = db.get(User, data.userId)
        if not target_user:
            raise HTTPException(404, "Không tìm thấy độc giả.")
    ensure_active(target_user)
    if db.scalar(select(SpaceBooking.id).where(SpaceBooking.resource_id == res.id, SpaceBooking.status == "ACTIVE").limit(1)):
        raise HTTPException(400, f"{res.name} hiện đang có người sử dụng.")
    # Quy định: mỗi độc giả tối đa 01 máy tính cùng lúc (90 phút/lượt)
    if res.kind == "PC":
        existing_pc = db.scalar(
            select(SpaceBooking.id)
            .join(SpaceResource, SpaceResource.id == SpaceBooking.resource_id)
            .where(SpaceBooking.user_id == target_user.id, SpaceBooking.status == "ACTIVE", SpaceResource.kind == "PC")
            .limit(1)
        )
        if existing_pc:
            raise HTTPException(400, "Mỗi độc giả chỉ được sử dụng tối đa 01 máy tính tại một thời điểm (90 phút/lượt).")
    minutes = min(data.minutes, 90) if res.kind == "PC" else data.minutes
    now = utcnow()
    b = SpaceBooking(
        resource_id=res.id,
        user_id=target_user.id,
        checked_in_at=now,
        due_at=now + timedelta(minutes=minutes),
        status="ACTIVE",
        note=data.note.strip(),
    )
    res.status = "IN_USE"
    db.add(b)
    db.commit()
    return {"id": b.id, "message": f"Đã nhận {res.name} ({res.code}) cho {target_user.full_name} ({minutes} phút)."}


@router.post("/spaces/bookings/{booking_id}/checkout")
def checkout_space(booking_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    b = db.get(SpaceBooking, booking_id)
    if not b or b.status != "ACTIVE":
        raise HTTPException(404, "Không tìm thấy lượt sử dụng đang hoạt động.")
    if user.role == "reader" and b.user_id != user.id:
        raise HTTPException(403, "Bạn không thể trả chỗ của người khác.")
    b.status = "COMPLETED"
    b.checked_out_at = utcnow()
    b.resource.status = "AVAILABLE"
    db.commit()
    return {"message": f"Đã trả {b.resource.name} ({b.resource.code})."}
