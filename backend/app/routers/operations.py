"""4 quy trình thư viện đại học mở rộng:
1. Đề xuất bổ sung sách (Acquisitions)
2. Kiểm kê, Bảo quản & Thanh lọc kho (Inventory, Preservation & Weeding)
3. Xác nhận hoàn thành nghĩa vụ thư viện / Ra trường (Library Clearance + PDF)
4. Quản lý Phòng máy tính (90 phút/lượt), Phòng học nhóm & Tủ gửi đồ (Space Management)
"""
import io
from datetime import datetime, timedelta
from typing import Literal

import qrcode
from fastapi import APIRouter, Depends, HTTPException, Query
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
        from ..models import Category
        from ..services import book_codes

        sh_obj = db.get(Shelf, shelf_id) if shelf_id else None
        cat_obj = db.get(Category, cat_id) if cat_id else None
        book = Book(
            title=req.title,
            author=req.author or "",
            call_number=book_codes.build_call_number(cat_obj.name if cat_obj else "", req.author or "", req.publish_year, req.title),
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
        qty = max(1, int(req.quantity or 1))
        if (data.barcodePrefix or "").strip():
            prefix = data.barcodePrefix.strip().upper()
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
        else:
            created_codes = book_codes.generate_next_barcodes(db, cat_obj.name if cat_obj else "", sh_obj.code if sh_obj else "", qty)
            for code in created_codes:
                db.add(BookCopy(book_id=book.id, barcode=code, status="AVAILABLE"))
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


def _sync_space_status(db: Session, res: SpaceResource | None) -> int:
    """Đồng bộ trạng thái tài nguyên theo tổng số chỗ đang được sử dụng/đặt trước. Trả về số chỗ còn trống."""
    if not res:
        return 0
    if res.status == "MAINTENANCE":
        return 0
    live = db.scalars(
        select(SpaceBooking).where(SpaceBooking.resource_id == res.id, SpaceBooking.status.in_(("ACTIVE", "BOOKED")))
    ).all()
    used = sum(max(1, b.seats or 1) for b in live)
    avail = max(0, (res.capacity or 1) - used)
    if avail == 0:
        res.status = "IN_USE" if any(b.status == "ACTIVE" for b in live) else "RESERVED"
    else:
        res.status = "AVAILABLE"
    return avail


def release_expired_space_bookings(db: Session) -> int:
    """Tự động hủy lượt đặt trước quá 5 phút không Check-in và giải phóng lượt sử dụng đã hết giờ."""
    now = utcnow()
    released = 0
    touched_resources: set[int] = set()
    # 1. Quá 5 phút từ thời gian đặt (scheduled_at) mà chưa đến Check-in → Hủy & trả vị trí trống
    pending = db.scalars(select(SpaceBooking).where(SpaceBooking.status == "BOOKED")).all()
    for b in pending:
        sched = b.scheduled_at or b.due_at
        if sched and now > sched + timedelta(minutes=NO_SHOW_MINUTES):
            b.status = "NO_SHOW"
            b.checked_out_at = now
            if b.resource:
                touched_resources.add(b.resource_id)
                push_notification(
                    db,
                    b.user_id,
                    f"Hủy đặt chỗ {b.resource.code} do quá 5 phút",
                    f"Lượt đặt {b.seats or 1} chỗ tại {b.resource.name} ({b.resource.code}) đã tự động hủy vì quá {NO_SHOW_MINUTES} phút không đến nhận chỗ. Chỗ trống đã được mở lại.",
                    "warning",
                )
            released += 1
    # 2. Lượt đang sử dụng (ACTIVE) đã hết thời lượng → Hoàn tất & trả vị trí trống
    active = db.scalars(select(SpaceBooking).where(SpaceBooking.status == "ACTIVE", SpaceBooking.due_at < now)).all()
    for b in active:
        b.status = "COMPLETED"
        b.checked_out_at = now
        if b.resource:
            touched_resources.add(b.resource_id)
        released += 1
    if released:
        db.flush()
        for rid in touched_resources:
            _sync_space_status(db, db.get(SpaceResource, rid))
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
    seats: int = Field(default=1, ge=1, le=50)
    scheduledAt: str | None = None  # ISO UTC từ datetime-local; nếu có -> BOOKED (tự hủy sau 5 phút nếu không Check-in)
    note: str = Field(default="", max_length=200)


_KIND_VN = {"PC": "máy tính", "GROUP_ROOM": "phòng học nhóm", "LOCKER": "tủ gửi đồ"}
STUDENT_MAX_TOTAL_SPACES = 2


def _check_space_quota(db: Session, target_user: User, res: SpaceResource) -> None:
    """Giảng viên/Cán bộ đặt chỗ không giới hạn; Sinh viên tối đa 01 vị trí mỗi loại và tối đa 02 vị trí tổng cộng cùng lúc."""
    if target_user.user_type == "lecturer" or target_user.role in STAFF:
        return
    active_rows = db.execute(
        select(SpaceResource.kind)
        .join(SpaceBooking, SpaceBooking.resource_id == SpaceResource.id)
        .where(SpaceBooking.user_id == target_user.id, SpaceBooking.status.in_(("ACTIVE", "BOOKED")))
    ).all()
    kinds = [row[0] for row in active_rows]
    if res.kind in kinds:
        label = _KIND_VN.get(res.kind, "vị trí")
        raise HTTPException(
            400,
            f"Sinh viên chỉ được đặt/sử dụng tối đa 01 {label} tại một thời điểm. Vui lòng trả hoặc hủy chỗ cũ trước khi đặt thêm.",
        )
    if len(kinds) >= STUDENT_MAX_TOTAL_SPACES:
        raise HTTPException(
            400,
            f"Sinh viên chỉ được đặt/sử dụng tối đa {STUDENT_MAX_TOTAL_SPACES} vị trí không gian cùng lúc (VD: 1 máy tính + 1 tủ đồ). Vui lòng trả chỗ cũ trước khi đặt thêm.",
        )


def _fmt_vn_hm(dt: datetime | None) -> str:
    if not dt:
        return ""
    return (dt + timedelta(hours=7)).strftime("%H:%M")


@router.get("/spaces")
def list_spaces(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    release_expired_space_bookings(db)
    resources = db.scalars(select(SpaceResource).order_by(SpaceResource.kind, SpaceResource.code)).all()
    live_bookings = db.scalars(
        select(SpaceBooking)
        .where(SpaceBooking.status.in_(("ACTIVE", "BOOKED")))
        .order_by(SpaceBooking.scheduled_at.asc(), SpaceBooking.id.asc())
    ).all()
    bookings_by_res: dict[int, list[SpaceBooking]] = {}
    for bk in live_bookings:
        bookings_by_res.setdefault(bk.resource_id, []).append(bk)

    def _bk_dict(b: SpaceBooking | None):
        if not b:
            return None
        sched = b.scheduled_at
        return {
            "id": b.id,
            "status": b.status,
            "seats": max(1, b.seats or 1),
            "userId": b.user_id,
            "userName": b.user.full_name,
            "userCode": b.user.code,
            "scheduledAt": ms(sched),
            "noShowDeadline": ms(sched + timedelta(minutes=NO_SHOW_MINUTES)) if (sched and b.status == "BOOKED") else None,
            "checkedInAt": ms(b.checked_in_at),
            "dueAt": ms(b.due_at),
            "note": b.note,
        }

    out = []
    for r in resources:
        bks = bookings_by_res.get(r.id, [])
        used_seats = sum(max(1, b.seats or 1) for b in bks)
        avail_seats = max(0, (r.capacity or 1) - used_seats)
        my_b = next((b for b in bks if b.user_id == user.id), None)
        active_b = next((b for b in bks if b.status == "ACTIVE"), None)
        booked_b = next((b for b in bks if b.status == "BOOKED"), None)
        primary = my_b or active_b or booked_b
        if r.status == "MAINTENANCE":
            st = "MAINTENANCE"
        elif avail_seats == 0:
            st = "IN_USE" if active_b else "BOOKED"
        elif used_seats > 0:
            st = "PARTIAL"
        else:
            st = "AVAILABLE"
        out.append(
            {
                "id": r.id,
                "code": r.code,
                "name": r.name,
                "kind": r.kind,
                "location": r.location,
                "capacity": r.capacity,
                "usedSeats": used_seats,
                "availableSeats": avail_seats,
                "status": st,
                "booking": _bk_dict(primary),
                "myBooking": _bk_dict(my_b),
                "bookings": [_bk_dict(b) for b in bks],
                "upcomingBooking": _bk_dict(booked_b) if (active_b and booked_b) else None,
            }
        )
    return out


class SpaceQrCheckinIn(BaseModel):
    spaceCode: str = Field(min_length=2, max_length=30)
    minutes: int = Field(default=90, ge=15, le=240)
    seats: int = Field(default=1, ge=1, le=50)


@router.get("/spaces/{space_code}/qr")
def space_qr_image(
    space_code: str,
    origin: str = Query(default="https://do-an-thu-vien-so-2251220008.vercel.app"),
    db: Session = Depends(get_db),
):
    """Sinh ảnh QR PNG dán trên bàn máy tính / phòng học để bạn đọc quét Check-in tại chỗ."""
    code = space_code.strip().upper()
    res = db.scalar(select(SpaceResource).where(func.upper(SpaceResource.code) == code))
    if not res:
        raise HTTPException(404, "Không tìm thấy vị trí không gian.")
    clean_origin = origin.rstrip("/")
    url = f"{clean_origin}/?qr_space={res.code}"
    qr = qrcode.QRCode(version=2, box_size=8, border=2)
    qr.add_data(url)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#0f172a", back_color="white")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return Response(content=buf.getvalue(), media_type="image/png", headers={"Cache-Control": "public, max-age=3600"})


@router.post("/spaces/qr-checkin", status_code=201)
def qr_checkin_space(data: SpaceQrCheckinIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Độc giả quét mã QR dán trên bàn để Check-in tại chỗ (tự kiểm tra lịch đặt trước)."""
    ensure_active(user)
    release_expired_space_bookings(db)
    code = data.spaceCode.strip().upper()
    res = db.scalar(select(SpaceResource).where(func.upper(SpaceResource.code) == code))
    if not res:
        raise HTTPException(404, f'Không tìm thấy vị trí "{code}" trong thư viện.')
    if res.status == "MAINTENANCE":
        raise HTTPException(400, f"{res.name} ({res.code}) hiện đang bảo trì.")

    now = utcnow()
    today_vn = (now + timedelta(hours=7)).date()
    hol = db.scalar(select(Holiday).where(Holiday.holiday_date == today_vn))
    if hol:
        raise HTTPException(
            400,
            f"Thư viện đóng cửa ngày {today_vn.strftime('%d/%m/%Y')} ({hol.name}). Không thể check-in hôm nay.",
        )

    live = db.scalars(
        select(SpaceBooking)
        .where(SpaceBooking.resource_id == res.id, SpaceBooking.status.in_(("ACTIVE", "BOOKED")))
        .order_by(SpaceBooking.scheduled_at.asc(), SpaceBooking.id.asc())
    ).all()

    used_seats = sum(max(1, b.seats or 1) for b in live)
    avail_seats = max(0, (res.capacity or 1) - used_seats)
    req_seats = max(1, data.seats) if (res.capacity or 1) > 1 else 1

    # 1. Chính người dùng đang ACTIVE tại vị trí này
    my_active = next((b for b in live if b.status == "ACTIVE" and b.user_id == user.id), None)
    if my_active:
        return {
            "id": my_active.id,
            "status": "ACTIVE",
            "spaceCode": res.code,
            "spaceName": res.name,
            "seats": max(1, my_active.seats or 1),
            "availableSeats": avail_seats,
            "dueAt": ms(my_active.due_at),
            "mustReturnEarly": False,
            "message": f"Bạn đã Check-in {my_active.seats or 1} chỗ tại {res.name} ({res.code}) trước đó. Thời gian sử dụng đến {_fmt_vn_hm(my_active.due_at)}.",
        }

    # 2. Chính người dùng có lịch đặt trước (BOOKED) tại vị trí này -> kích hoạt nhận chỗ
    my_booked = next((b for b in live if b.status == "BOOKED" and b.user_id == user.id), None)
    if my_booked:
        if (res.capacity or 1) == 1:
            other_active = next((b for b in live if b.status == "ACTIVE" and b.user_id != user.id), None)
            if other_active:
                raise HTTPException(
                    400,
                    f"{res.name} ({res.code}) đang có người sử dụng tạm đến {_fmt_vn_hm(other_active.due_at)}. Vui lòng đợi vài phút.",
                )
        duration = max(15, int((my_booked.due_at - (my_booked.scheduled_at or now)).total_seconds() // 60)) if my_booked.due_at else 90
        my_booked.status = "ACTIVE"
        my_booked.checked_in_at = now
        my_booked.due_at = now + timedelta(minutes=duration)
        new_avail = _sync_space_status(db, res)
        db.commit()
        extra = f" (còn trống {new_avail}/{res.capacity} chỗ)" if (res.capacity or 1) > 1 else ""
        return {
            "id": my_booked.id,
            "status": "ACTIVE",
            "spaceCode": res.code,
            "spaceName": res.name,
            "seats": max(1, my_booked.seats or 1),
            "availableSeats": new_avail,
            "dueAt": ms(my_booked.due_at),
            "mustReturnEarly": False,
            "message": f"Check-in QR thành công {my_booked.seats or 1} chỗ cho lịch đặt trước tại {res.name} ({res.code}){extra}. Hạn sử dụng đến {_fmt_vn_hm(my_booked.due_at)}.",
        }

    # 3. Với khu vực nhiều vị trí (capacity > 1): kiểm tra số chỗ còn trống, cho phép nhiều người cùng check-in!
    if (res.capacity or 1) > 1:
        if avail_seats <= 0:
            raise HTTPException(
                400,
                f"{res.name} ({res.code}) hiện đã kín chỗ ({used_seats}/{res.capacity} chỗ). Vui lòng chọn khu vực khác hoặc quay lại sau.",
            )
        if req_seats > avail_seats:
            raise HTTPException(
                400,
                f"{res.name} ({res.code}) hiện chỉ còn trống {avail_seats}/{res.capacity} chỗ. Vui lòng chọn số chỗ tối đa {avail_seats}.",
            )
        _check_space_quota(db, user, res)
        minutes = data.minutes
        due_at = now + timedelta(minutes=minutes)
        b = SpaceBooking(
            resource_id=res.id,
            user_id=user.id,
            scheduled_at=now,
            checked_in_at=now,
            due_at=due_at,
            status="ACTIVE",
            seats=req_seats,
            note=f"Check-in QR tại chỗ ({req_seats} chỗ)",
        )
        db.add(b)
        db.flush()
        new_avail = _sync_space_status(db, res)
        db.commit()
        return {
            "id": b.id,
            "status": "ACTIVE",
            "spaceCode": res.code,
            "spaceName": res.name,
            "seats": req_seats,
            "availableSeats": new_avail,
            "dueAt": ms(due_at),
            "mustReturnEarly": False,
            "message": f"Check-in QR thành công {req_seats} chỗ tại {res.name} ({res.code}) — còn trống {new_avail}/{res.capacity} chỗ cho bạn đọc khác (hạn đến {_fmt_vn_hm(due_at)}).",
        }

    # 4. Với vị trí đơn (capacity == 1): kiểm tra người khác đang sử dụng / lịch đặt trước
    other_active = next((b for b in live if b.status == "ACTIVE" and b.user_id != user.id), None)
    if other_active:
        hm = _fmt_vn_hm(other_active.due_at)
        raise HTTPException(
            400,
            f"Vị trí {res.code} hiện đang có bạn đọc khác sử dụng. Vui lòng quay lại sau {hm}.",
        )

    # Kiểm tra hạn mức đặt chỗ (Giảng viên không giới hạn; Sinh viên tối đa 1 chỗ/loại, tối đa 2 chỗ tổng)
    _check_space_quota(db, user, res)

    minutes = min(data.minutes, 90) if res.kind == "PC" else data.minutes
    due_at = now + timedelta(minutes=minutes)
    must_return_early = False
    msg_extra = ""

    # Kiểm tra lịch đặt trước (BOOKED) của người khác trên vị trí này
    other_booked = next((b for b in live if b.status == "BOOKED" and b.user_id != user.id and b.scheduled_at), None)
    if other_booked and other_booked.scheduled_at:
        gap_min = (other_booked.scheduled_at - now).total_seconds() / 60.0
        sched_hm = _fmt_vn_hm(other_booked.scheduled_at)
        end_hm = _fmt_vn_hm(other_booked.due_at)
        if gap_min < 20:
            raise HTTPException(
                400,
                f"Vị trí {res.code} đã được đặt chỗ trước vào lúc {sched_hm} (quá gần giờ hẹn). Vui lòng quay lại sau {end_hm} khi người đặt trước hết thời gian sử dụng.",
            )
        # Chưa tới giờ hẹn (còn >= 20 phút) -> vẫn cho sử dụng tạm và báo rõ giờ hoàn trả!
        cutoff = other_booked.scheduled_at - timedelta(minutes=5)
        if cutoff < due_at:
            due_at = cutoff
            must_return_early = True
            msg_extra = f" Lưu ý: vị trí này đã được đặt trước lúc {sched_hm}, bạn vui lòng hoàn trả chỗ trước {_fmt_vn_hm(due_at)}!"

    b = SpaceBooking(
        resource_id=res.id,
        user_id=user.id,
        scheduled_at=now,
        checked_in_at=now,
        due_at=due_at,
        status="ACTIVE",
        seats=1,
        note=f"Check-in QR tại chỗ{(' (hoàn trả trước ' + _fmt_vn_hm(due_at) + ')') if must_return_early else ''}",
    )
    res.status = "IN_USE"
    db.add(b)
    db.commit()
    return {
        "id": b.id,
        "status": "ACTIVE",
        "spaceCode": res.code,
        "spaceName": res.name,
        "seats": 1,
        "availableSeats": 0,
        "dueAt": ms(due_at),
        "mustReturnEarly": must_return_early,
        "message": f"Check-in QR thành công tại {res.name} ({res.code}) — sử dụng đến {_fmt_vn_hm(due_at)}.{msg_extra}",
    }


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
    live = db.scalars(
        select(SpaceBooking).where(SpaceBooking.resource_id == res.id, SpaceBooking.status.in_(("ACTIVE", "BOOKED")))
    ).all()
    used_seats = sum(max(1, x.seats or 1) for x in live)
    avail_seats = max(0, (res.capacity or 1) - used_seats)
    req_seats = max(1, data.seats) if (res.capacity or 1) > 1 else 1

    if (res.capacity or 1) > 1:
        if any(x.user_id == target_user.id for x in live):
            raise HTTPException(400, f"Bạn đã có lượt đặt/sử dụng tại {res.name} rồi.")
        if avail_seats <= 0:
            raise HTTPException(400, f"{res.name} hiện đã kín chỗ ({used_seats}/{res.capacity} chỗ).")
        if req_seats > avail_seats:
            raise HTTPException(400, f"{res.name} hiện chỉ còn trống {avail_seats}/{res.capacity} chỗ. Vui lòng chọn ≤ {avail_seats} chỗ.")
    elif live:
        raise HTTPException(400, f"{res.name} hiện đang có người đặt hoặc sử dụng.")

    # Kiểm tra hạn mức đặt chỗ (Giảng viên không giới hạn; Sinh viên tối đa 1 chỗ/loại, tối đa 2 chỗ tổng)
    _check_space_quota(db, target_user, res)
    minutes = min(data.minutes, 90) if (res.kind == "PC" and target_user.user_type != "lecturer") else data.minutes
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
            seats=req_seats,
            note=data.note.strip(),
        )
        db.add(b)
        db.flush()
        new_avail = _sync_space_status(db, res)
        db.commit()
        extra = f" · còn trống {new_avail}/{res.capacity} chỗ" if (res.capacity or 1) > 1 else ""
        return {
            "id": b.id,
            "status": "BOOKED",
            "seats": req_seats,
            "availableSeats": new_avail,
            "message": f"Đã đặt lịch {req_seats} chỗ tại {res.name} ({res.code}) ({minutes} phút{extra}). Vui lòng bấm Check-in trong vòng {NO_SHOW_MINUTES} phút kể từ giờ đặt.",
        }

    b = SpaceBooking(
        resource_id=res.id,
        user_id=target_user.id,
        scheduled_at=now,
        checked_in_at=now,
        due_at=now + timedelta(minutes=minutes),
        status="ACTIVE",
        seats=req_seats,
        note=data.note.strip(),
    )
    db.add(b)
    db.flush()
    new_avail = _sync_space_status(db, res)
    db.commit()
    extra = f" · còn trống {new_avail}/{res.capacity} chỗ" if (res.capacity or 1) > 1 else ""
    return {
        "id": b.id,
        "status": "ACTIVE",
        "seats": req_seats,
        "availableSeats": new_avail,
        "message": f"Đã nhận {req_seats} chỗ tại {res.name} ({res.code}) cho {target_user.full_name} ({minutes} phút{extra}).",
    }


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
    new_avail = _sync_space_status(db, b.resource)
    db.commit()
    extra = f" (còn trống {new_avail}/{b.resource.capacity} chỗ)" if (b.resource.capacity or 1) > 1 else ""
    return {"message": f"Đã Check-in nhận {b.seats or 1} chỗ tại {b.resource.name} ({b.resource.code}){extra}. Chúc bạn học tập hiệu quả!"}


@router.post("/spaces/bookings/{booking_id}/checkout")
def checkout_space(booking_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    b = db.get(SpaceBooking, booking_id)
    if not b or b.status not in ("ACTIVE", "BOOKED"):
        raise HTTPException(404, "Không tìm thấy lượt đặt/sử dụng đang hoạt động.")
    if user.role == "reader" and b.user_id != user.id:
        raise HTTPException(403, "Bạn không thể hủy/trả chỗ của người khác.")
    b.status = "COMPLETED"
    b.checked_out_at = utcnow()
    db.flush()
    new_avail = _sync_space_status(db, b.resource)
    db.commit()
    extra = f" (hiện còn trống {new_avail}/{b.resource.capacity} chỗ)" if (b.resource.capacity or 1) > 1 else ""
    return {"message": f"Đã trả/hủy {b.seats or 1} chỗ tại {b.resource.name} ({b.resource.code}){extra}."}
