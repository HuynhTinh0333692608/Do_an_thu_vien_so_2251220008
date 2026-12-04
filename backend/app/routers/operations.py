"""4 quy trình thư viện đại học mở rộng:
1. Đề xuất bổ sung sách (Acquisitions)
2. Kiểm kê, Bảo quản & Thanh lọc kho (Inventory, Preservation & Weeding)
3. Xác nhận hoàn thành nghĩa vụ thư viện / Ra trường (Library Clearance + PDF)
4. Quản lý Phòng máy tính (90 phút/lượt), Phòng học nhóm & Tủ gửi đồ (Space Management)
"""
from datetime import datetime, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import ensure_active, get_current_user, require_roles
from ..models import (
    Book, BookCopy, BookRequest, BorrowRecord, Holiday, InventoryAudit, Penalty, Reservation, Shelf, SpaceBooking, SpaceResource, User, utcnow,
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
    quantity: int = Field(default=1, ge=1, le=500)
    unitPrice: int = Field(default=0, ge=0)


class BookRequestReview(BaseModel):
    status: Literal["PENDING", "APPROVED", "ORDERED", "RECEIVED", "REJECTED"]
    staffNote: str = Field(default="", max_length=300)
    quantity: int | None = Field(default=None, ge=1, le=500)
    unitPrice: int | None = Field(default=None, ge=0)
    categoryId: int | None = None
    shelfId: int | None = None
    barcodePrefix: str = Field(default="", max_length=40)


def _req_out(r: BookRequest) -> dict:
    qty = max(1, int(r.quantity or 1))
    price = max(0, int(r.unit_price or 0))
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
        "quantity": qty,
        "unitPrice": price,
        "totalCost": qty * price,
        "createdBookId": r.created_book_id,
        "createdBookCode": f"TV-{r.created_book_id:04d}" if r.created_book_id else None,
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
        quantity=data.quantity,
        unit_price=data.unitPrice,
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
    if data.quantity is not None:
        req.quantity = data.quantity
    if data.unitPrice is not None:
        req.unit_price = data.unitPrice
    req.status = data.status
    req.staff_note = data.staffNote.strip()
    label = REQ_STATUS_LABEL[data.status]

    created_msg = ""
    # Khi xác nhận ĐÃ NHẬP KHO (RECEIVED) → Tự động tạo đầu sách & bản sao trong kho sách giấy!
    if data.status == "RECEIVED" and not req.created_book_id:
        shelf_id = data.shelfId
        cat_id = data.categoryId
        if not shelf_id:
            first_shelf = db.scalar(select(Shelf).order_by(Shelf.id).limit(1))
            shelf_id = first_shelf.id if first_shelf else None
        if not cat_id and shelf_id:
            sh = db.get(Shelf, shelf_id)
            if sh and sh.category_id:
                cat_id = sh.category_id
        book = Book(
            title=req.title,
            author=req.author or "",
            publish_year=req.publish_year,
            summary=req.reason or f"Sách bổ sung từ phiếu đề xuất DX-{req.id}.",
            category_id=cat_id,
            shelf_id=shelf_id,
            price=max(0, int(req.unit_price or 0)),
            access_level=None,
            is_visible=True,
        )
        db.add(book)
        db.flush()
        prefix = (data.barcodePrefix or f"DX{req.id}").strip().upper()
        qty = max(1, int(req.quantity or 1))
        existing_barcodes = {c.upper() for c in db.scalars(select(BookCopy.barcode)).all()}
        created_codes = []
        seq = 1
        while len(created_codes) < qty:
            code = f"{prefix}-{seq:02d}" if qty > 1 or seq > 1 else prefix
            seq += 1
            if code.upper() in existing_barcodes:
                continue
            existing_barcodes.add(code.upper())
            db.add(BookCopy(book_id=book.id, barcode=code, status="AVAILABLE"))
            created_codes.append(code)
        req.created_book_id = book.id
        created_msg = f" Đã tự động nhập kho thành đầu sách TV-{book.id:04d} ({qty} bản: {', '.join(created_codes[:5])}{'…' if len(created_codes) > 5 else ''})."

    push_notification(
        db,
        req.user_id,
        title=f"Cập nhật đề xuất sách: {label}",
        message=(
            f'Đề xuất "{req.title}" đã chuyển sang trạng thái "{label}".'
            + (f" Sách đã có trên kệ (Mã TV-{req.created_book_id:04d}), bạn có thể tra cứu và đặt mượn ngay!" if created_msg else "")
            + (f" Ghi chú: {req.staff_note}" if req.staff_note else "")
        ),
        kind="success" if data.status == "RECEIVED" else "info",
    )
    write_log(db, staff, "REVIEW_BOOK_REQUEST", f"DX-{req.id}", f'{label} "{req.title}" (SL: {req.quantity}, Đơn giá: {req.unit_price}đ)')
    db.commit()
    return {"message": f'Đã cập nhật đề xuất sang "{label}".{created_msg}', "createdBookId": req.created_book_id}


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
NO_SHOW_MINUTES = 5


def release_expired_space_bookings(db: Session) -> int:
    """Tự động hủy lượt đặt trước quá 5 phút không Check-in và giải phóng lượt sử dụng đã hết giờ."""
    now = utcnow()
    released = 0
    # 1. Quá 5 phút từ thời gian đặt (scheduled_at) mà chưa đến Check-in → Hủy & trả vị trí trống
    pending = db.scalars(select(SpaceBooking).where(SpaceBooking.status == "BOOKED")).all()
    for b in pending:
        sched = b.scheduled_at or b.due_at
        if sched and now > sched + timedelta(minutes=NO_SHOW_MINUTES):
            b.status = "NO_SHOW"
            b.checked_out_at = now
            if b.resource:
                b.resource.status = "AVAILABLE"
                push_notification(
                    db,
                    b.user_id,
                    f"Hủy đặt chỗ {b.resource.code} do quá 5 phút",
                    f"Lượt đặt {b.resource.name} ({b.resource.code}) đã tự động hủy vì quá {NO_SHOW_MINUTES} phút không đến nhận chỗ. Vị trí đã được mở trống trở lại.",
                    "warning",
                )
            released += 1
    # 2. Lượt đang sử dụng (ACTIVE) đã hết thời lượng → Hoàn tất & trả vị trí trống
    active = db.scalars(select(SpaceBooking).where(SpaceBooking.status == "ACTIVE", SpaceBooking.due_at < now)).all()
    for b in active:
        b.status = "COMPLETED"
        b.checked_out_at = now
        if b.resource:
            b.resource.status = "AVAILABLE"
        released += 1
    if released:
        db.commit()
    return released


def _parse_iso_utc(raw: str | None) -> datetime | None:
    if not raw or not raw.strip():
        return None
    s = raw.strip().replace("Z", "+00:00")
    try:
        dt = datetime.fromisoformat(s)
        if dt.tzinfo is not None:
            from datetime import timezone as _tz

            dt = dt.astimezone(_tz.utc).replace(tzinfo=None)
        return dt
    except ValueError as exc:
        raise HTTPException(400, "Định dạng ngày giờ đặt chỗ không hợp lệ.") from exc


class SpaceCreateIn(BaseModel):
    code: str = Field(min_length=2, max_length=30)
    name: str = Field(min_length=2, max_length=120)
    kind: Literal["PC", "GROUP_ROOM", "LOCKER"] = "PC"
    location: str = Field(default="", max_length=120)
    capacity: int = Field(default=1, ge=1, le=50)


class SpaceBookIn(BaseModel):
    userId: int | None = None
    minutes: int = Field(default=90, ge=15, le=240)
    scheduledAt: str | None = None  # ISO UTC từ datetime-local; nếu có -> BOOKED (tự hủy sau 5 phút nếu không Check-in)
    note: str = Field(default="", max_length=200)


@router.get("/spaces")
def list_spaces(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    release_expired_space_bookings(db)
    resources = db.scalars(select(SpaceResource).order_by(SpaceResource.kind, SpaceResource.code)).all()
    live_bookings = db.scalars(select(SpaceBooking).where(SpaceBooking.status.in_(("ACTIVE", "BOOKED")))).all()
    by_res = {b.resource_id: b for b in live_bookings}
    out = []
    for r in resources:
        b = by_res.get(r.id)
        if b:
            st = "BOOKED" if b.status == "BOOKED" else "IN_USE"
        else:
            st = "MAINTENANCE" if r.status == "MAINTENANCE" else "AVAILABLE"
        sched = b.scheduled_at if b else None
        out.append(
            {
                "id": r.id,
                "code": r.code,
                "name": r.name,
                "kind": r.kind,
                "location": r.location,
                "capacity": r.capacity,
                "status": st,
                "booking": (
                    {
                        "id": b.id,
                        "status": b.status,
                        "userId": b.user_id,
                        "userName": b.user.full_name,
                        "userCode": b.user.code,
                        "scheduledAt": ms(sched),
                        "noShowDeadline": ms(sched + timedelta(minutes=NO_SHOW_MINUTES)) if (sched and b.status == "BOOKED") else None,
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
    release_expired_space_bookings(db)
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
    if db.scalar(select(SpaceBooking.id).where(SpaceBooking.resource_id == res.id, SpaceBooking.status.in_(("ACTIVE", "BOOKED"))).limit(1)):
        raise HTTPException(400, f"{res.name} hiện đang có người đặt hoặc sử dụng.")
    # Quy định: mỗi độc giả tối đa 01 máy tính cùng lúc (90 phút/lượt)
    if res.kind == "PC":
        existing_pc = db.scalar(
            select(SpaceBooking.id)
            .join(SpaceResource, SpaceResource.id == SpaceBooking.resource_id)
            .where(SpaceBooking.user_id == target_user.id, SpaceBooking.status.in_(("ACTIVE", "BOOKED")), SpaceResource.kind == "PC")
            .limit(1)
        )
        if existing_pc:
            raise HTTPException(400, "Mỗi độc giả chỉ được đặt/sử dụng tối đa 01 máy tính tại một thời điểm (90 phút/lượt).")
    minutes = min(data.minutes, 90) if res.kind == "PC" else data.minutes
    now = utcnow()
    sched = _parse_iso_utc(data.scheduledAt)
    # Kiểm tra ngày nghỉ Lễ/Tết theo giờ Việt Nam (UTC+7) — nếu trùng ngày nghỉ lễ → đóng cửa, không cho đặt chỗ!
    target_vn_date = ((sched or now) + timedelta(hours=7)).date()
    hol = db.scalar(select(Holiday).where(Holiday.holiday_date == target_vn_date))
    if hol:
        raise HTTPException(
            400,
            f"Thư viện đóng cửa ngày {target_vn_date.strftime('%d/%m/%Y')} ({hol.name}). Không thể đặt chỗ vào ngày nghỉ lễ!",
        )
    if sched is not None:
        if sched < now - timedelta(minutes=2):
            raise HTTPException(400, "Thời gian đặt chỗ không được ở trong quá khứ.")
        b = SpaceBooking(
            resource_id=res.id,
            user_id=target_user.id,
            scheduled_at=sched,
            checked_in_at=None,
            due_at=sched + timedelta(minutes=minutes),
            status="BOOKED",
            note=data.note.strip(),
        )
        res.status = "RESERVED"
        db.add(b)
        db.commit()
        return {
            "id": b.id,
            "status": "BOOKED",
            "message": f"Đã đặt lịch {res.name} ({res.code}) ({minutes} phút). Vui lòng bấm Check-in trong vòng {NO_SHOW_MINUTES} phút kể từ giờ đặt, nếu không hệ thống sẽ tự hủy và mở trống vị trí.",
        }

    b = SpaceBooking(
        resource_id=res.id,
        user_id=target_user.id,
        scheduled_at=now,
        checked_in_at=now,
        due_at=now + timedelta(minutes=minutes),
        status="ACTIVE",
        note=data.note.strip(),
    )
    res.status = "IN_USE"
    db.add(b)
    db.commit()
    return {"id": b.id, "status": "ACTIVE", "message": f"Đã nhận {res.name} ({res.code}) cho {target_user.full_name} ({minutes} phút)."}


@router.post("/spaces/bookings/{booking_id}/checkin")
def checkin_space(booking_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    release_expired_space_bookings(db)
    b = db.get(SpaceBooking, booking_id)
    if not b or b.status != "BOOKED":
        raise HTTPException(404, "Lượt đặt chỗ không tồn tại hoặc đã tự động hủy do quá 5 phút.")
    if user.role == "reader" and b.user_id != user.id:
        raise HTTPException(403, "Bạn không thể Check-in cho lượt đặt của người khác.")
    now = utcnow()
    duration = max(15, int((b.due_at - (b.scheduled_at or now)).total_seconds() // 60)) if b.due_at else 90
    b.status = "ACTIVE"
    b.checked_in_at = now
    b.due_at = now + timedelta(minutes=duration)
    b.resource.status = "IN_USE"
    db.commit()
    return {"message": f"Đã Check-in nhận {b.resource.name} ({b.resource.code}). Chúc bạn học tập hiệu quả!"}


@router.post("/spaces/bookings/{booking_id}/checkout")
def checkout_space(booking_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    b = db.get(SpaceBooking, booking_id)
    if not b or b.status not in ("ACTIVE", "BOOKED"):
        raise HTTPException(404, "Không tìm thấy lượt đặt/sử dụng đang hoạt động.")
    if user.role == "reader" and b.user_id != user.id:
        raise HTTPException(403, "Bạn không thể hủy/trả chỗ của người khác.")
    b.status = "COMPLETED"
    b.checked_out_at = utcnow()
    b.resource.status = "AVAILABLE"
    db.commit()
    return {"message": f"Đã trả/hủy {b.resource.name} ({b.resource.code}). Vị trí đã trống trở lại."}
