import html
import io
import tempfile
import time
from collections import defaultdict, deque
from pathlib import Path

import docx
import pymupdf as fitz
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse, Response
from PIL import Image
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import config
from ..database import get_db
from ..deps import ensure_active, get_current_user, require_roles
from ..models import Book, DigitalUnlock, User, utcnow
from ..services.audit import write_log
from ..services.notifications import push_notification
from ..services.serializers import ms
from ..services.settings_service import get_settings

router = APIRouter(prefix="/digital", tags=["Thư viện số"])
STAFF = ("librarian", "admin")

# Rate Limiting chống cào dữ liệu hàng loạt (tối đa 25 lượt / 60 giây mỗi người dùng)
_RATE_WINDOW = 60.0
_RATE_LIMIT = 25
_hits: dict[int, deque[float]] = defaultdict(deque)

_IMAGE_EXTS = {"png", "jpg", "jpeg", "webp", "bmp", "tif", "tiff"}

_DOCX_CSS = """
body { font-family: sans-serif; font-size: 11pt; line-height: 1.55; color: #1e293b; }
h1 { font-size: 17pt; margin: 14pt 0 8pt; color: #0f172a; }
h2 { font-size: 14pt; margin: 12pt 0 6pt; color: #0f172a; }
h3 { font-size: 12pt; margin: 10pt 0 4pt; color: #1e293b; }
p { margin: 0 0 7pt; }
.img-box { text-align: center; margin: 8pt 0; }
table { width: 100%; border-collapse: collapse; margin: 10pt 0; font-size: 10pt; }
th, td { border: 0.5pt solid #cbd5e1; padding: 4pt 6pt; text-align: left; vertical-align: top; }
"""


def _check_rate_limit(user_id: int) -> None:
    now = time.monotonic()
    q = _hits[user_id]
    while q and now - q[0] > _RATE_WINDOW:
        q.popleft()
    if len(q) >= _RATE_LIMIT:
        raise HTTPException(
            429,
            "Phát hiện truy cập tài liệu số quá tần suất cho phép (Rate Limit). Vui lòng thử lại sau ít phút.",
        )
    q.append(now)


def _extract_elem_images(
    elem,
    doc_part,
    img_dir: Path,
    counter: list[int],
    cache: dict[str, tuple[str, int, int]],
    max_w_pt: int = 460,
    max_h_pt: int = 480,
) -> list[str]:
    """Trích xuất ảnh nhúng (<a:blip> / <v:imagedata>), thu gọn & nén JPEG để tránh tràn RAM trên Render."""
    rids: list[str] = []
    for node in elem.iter():
        tag = node.tag.rsplit("}", 1)[-1]
        if tag == "blip":
            for k, v in node.attrib.items():
                if k.endswith("}embed") or k == "embed":
                    rids.append(v)
        elif tag == "imagedata":
            for k, v in node.attrib.items():
                if k.endswith("}id") or k == "id":
                    rids.append(v)

    tags: list[str] = []
    for rid in rids:
        cached = cache.get(rid)
        if cached:
            fname, w_px, h_px = cached
        else:
            part = doc_part.related_parts.get(rid)
            if not part:
                continue
            try:
                img = Image.open(io.BytesIO(part.blob))
                if img.mode in ("RGBA", "LA", "P"):
                    bg = Image.new("RGB", img.size, (255, 255, 255))
                    rgba = img.convert("RGBA")
                    bg.paste(rgba, mask=rgba.split()[-1])
                    img = bg
                elif img.mode != "RGB":
                    img = img.convert("RGB")
                if img.width > 840:
                    ratio = 840 / img.width
                    img = img.resize((840, max(1, int(img.height * ratio))), Image.LANCZOS)
                w_px, h_px = img.size
                fname = f"img_{counter[0]}.jpg"
                counter[0] += 1
                img.save(img_dir / fname, format="JPEG", quality=78, optimize=True)
                cache[rid] = (fname, w_px, h_px)
            except Exception:  # noqa: BLE001
                continue

        disp_w = min(max_w_pt, max(80, int(w_px * 0.65)))
        disp_h = max(40, int(disp_w * (h_px / max(1, w_px))))
        if disp_h > max_h_pt:
            scale = max_h_pt / disp_h
            disp_w = max(40, int(disp_w * scale))
            disp_h = max_h_pt
        tags.append(f'<div class="img-box"><img src="{fname}" width="{disp_w}" height="{disp_h}" /></div>')
    return tags


def _docx_to_pdf_bytes(path: Path, title: str, max_pages: int | None = None) -> bytes:
    """Chuyển tệp Word (.docx) — văn bản, bảng biểu & ảnh nhúng — sang PDF A4, có cache trên đĩa."""
    cache_tag = f"p{max_pages}" if max_pages is not None else "all"
    cache_path = path.parent / f"{path.stem}.render_{cache_tag}.pdf"
    if cache_path.exists() and cache_path.stat().st_size > 0:
        return cache_path.read_bytes()

    d = docx.Document(str(path))
    parts: list[str] = []
    counter = [0]
    img_cache: dict[str, tuple[str, int, int]] = {}
    hard_limit = max_pages if max_pages is not None else 150
    # Với chế độ xem giới hạn (VD: 10 trang đầu), dừng parse sớm khi đã đủ nội dung (~4500 ký tự/trang)
    approx_chars = 0
    char_budget = max_pages * 4500 if max_pages is not None else None

    with tempfile.TemporaryDirectory() as tmp:
        img_dir = Path(tmp)
        for child in d.element.body.iterchildren():
            if char_budget is not None and approx_chars >= char_budget:
                break
            tag = child.tag.rsplit("}", 1)[-1]
            if tag == "p":
                para = docx.text.paragraph.Paragraph(child, d)
                text = para.text.strip()
                if text:
                    approx_chars += len(text) + 40
                    style = (para.style.name or "").lower() if para.style else ""
                    escaped = html.escape(text)
                    if "heading 1" in style or "title" in style:
                        parts.append(f"<h1>{escaped}</h1>")
                    elif "heading 2" in style:
                        parts.append(f"<h2>{escaped}</h2>")
                    elif "heading" in style:
                        parts.append(f"<h3>{escaped}</h3>")
                    else:
                        parts.append(f"<p>{escaped}</p>")
                img_tags = _extract_elem_images(child, d.part, img_dir, counter, img_cache)
                if img_tags:
                    approx_chars += len(img_tags) * 1800
                    parts.extend(img_tags)
            elif tag == "tbl":
                tbl = docx.table.Table(child, d)
                # Chia nhỏ bảng lớn thành từng khối 8 dòng để tránh lỗi vòng lặp vô hạn của fitz.Story
                chunk: list[str] = []
                for r in tbl.rows:
                    cells_html = []
                    for c in r.cells:
                        c_txt = html.escape(c.text.strip()[:800])
                        approx_chars += len(c_txt) + 15
                        c_imgs = "".join(
                            _extract_elem_images(
                                c._tc, d.part, img_dir, counter, img_cache, max_w_pt=180, max_h_pt=180
                            )
                        )
                        cells_html.append(f"<td>{c_txt}{c_imgs}</td>")
                    chunk.append(f"<tr>{''.join(cells_html)}</tr>")
                    if len(chunk) >= 8:
                        parts.append(f"<table>{''.join(chunk)}</table>")
                        chunk = []
                if chunk:
                    parts.append(f"<table>{''.join(chunk)}</table>")

        if not parts:
            parts.append(f"<h1>{html.escape(title)}</h1><p>(Tài liệu Word không có nội dung hiển thị.)</p>")

        story = fitz.Story(html="".join(parts), user_css=_DOCX_CSS, archive=fitz.Archive(tmp))
        buf = io.BytesIO()
        writer = fitz.DocumentWriter(buf)
        mediabox = fitz.paper_rect("a4")
        where = mediabox + (48, 50, -48, -50)
        more = 1
        page_count = 0
        while more and page_count < hard_limit:
            dev = writer.begin_page(mediabox)
            more, _ = story.place(where)
            story.draw(dev)
            writer.end_page()
            page_count += 1
        writer.close()
        pdf_bytes = buf.getvalue()

    try:
        cache_path.write_bytes(pdf_bytes)
    except OSError:
        pass
    return pdf_bytes


def _apply_watermark(src: fitz.Document, text: str, max_pages: int | None = None) -> bytes:
    """Chèn Dynamic Watermark (MSSV/Email người đọc) lên mọi trang; nếu max_pages != None chỉ xuất N trang đầu."""
    if max_pages is not None and len(src) > max_pages:
        doc = fitz.open()
        doc.insert_pdf(src, from_page=0, to_page=max_pages - 1)
        src.close()
    else:
        doc = src
    for page in doc:
        rect = page.rect
        y = 60.0
        row = 0
        while y < rect.height + 120:
            x = -120.0 + (row % 2) * 140
            while x < rect.width + 60:
                p = fitz.Point(x, y)
                page.insert_text(
                    p, text, fontsize=11, color=(0.35, 0.35, 0.35), fill_opacity=0.22, morph=(p, fitz.Matrix(-30)), overlay=True
                )
                x += 300
            y += 130
            row += 1
    data = doc.tobytes(garbage=3, deflate=True)
    doc.close()
    return data


def _ascii(s: str) -> str:
    return "".join(c if ord(c) < 128 else "?" for c in s)


def ensure_local_doc(b: Book) -> Path | None:
    """Đảm bảo tệp tài liệu có trên ổ đĩa (tự khôi phục từ MySQL file_blob nếu Render vừa khởi động lại)."""
    if not b.file_path:
        return None
    path = config.DOCUMENTS_DIR / b.file_path
    if path.exists():
        return path
    if b.file_blob:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b.file_blob)
        return path
    return None


def estimate_page_count(path: Path | None, ext: str, content_text: str = "") -> int:
    """Đếm số trang chính xác cho PDF hoặc ước lượng sát thực tế cho Word (.docx)."""
    ext = (ext or "").lower().lstrip(".")
    if path and path.exists():
        if ext == "pdf":
            try:
                d = fitz.open(path)
                n = len(d)
                d.close()
                if n > 0:
                    return n
            except Exception:  # noqa: BLE001
                pass
        elif ext == "docx":
            cached = path.parent / f"{path.stem}.render_all.pdf"
            if cached.exists() and cached.stat().st_size > 0:
                try:
                    d = fitz.open(cached)
                    n = len(d)
                    d.close()
                    if n > 0:
                        return n
                except Exception:  # noqa: BLE001
                    pass
            try:
                w = docx.Document(str(path))
                chars = sum(len(p.text) for p in w.paragraphs)
                tbl_rows = sum(len(t.rows) for t in w.tables)
                return max(1, round(chars / 1900) + round(tbl_rows / 18))
            except Exception:  # noqa: BLE001
                pass
    if content_text:
        return max(1, round(len(content_text) / 1900))
    return 15


def calc_digital_price(page_count: int, custom_price: int = 0) -> int:
    """Định giá mở khóa đọc toàn văn tài liệu Hạn chế tùy theo độ dài (số trang) nếu chưa nhập giá riêng."""
    if custom_price and custom_price > 0:
        return int(custom_price)
    p = max(1, int(page_count or 15))
    if p <= 15:
        return 10000
    if p <= 30:
        return 15000
    if p <= 50:
        return 25000
    if p <= 80:
        return 35000
    return 50000


def _ensure_page_count(db: Session, b: Book) -> int:
    if b.page_count and b.page_count > 0:
        return int(b.page_count)
    path = ensure_local_doc(b) if b.file_path else None
    ext = (b.file_path or "").rsplit(".", 1)[-1].lower() if b.file_path else ""
    pages = estimate_page_count(path, ext, b.content_text or "")
    b.page_count = pages
    db.commit()
    return pages


def _has_full_access(db: Session, b: Book, user: User) -> bool:
    """Thủ thư, Admin, Giảng viên và Tác giả luôn xem đầy đủ; Sinh viên xem đủ khi không bị hạn chế hoặc đã được duyệt mở khóa."""
    if user.role in ("admin", "librarian") or user.user_type == "lecturer":
        return True
    if b.submitted_by_id and b.submitted_by_id == user.id:
        return True
    if b.access_level != "restricted":
        return True
    return bool(
        db.scalar(
            select(DigitalUnlock.id)
            .where(DigitalUnlock.user_id == user.id, DigitalUnlock.book_id == b.id, DigitalUnlock.status == "APPROVED")
            .limit(1)
        )
    )


def _get_doc(db: Session, book_id: int, user: User) -> tuple[Book, Path]:
    ensure_active(user)
    _check_rate_limit(user.id)
    b = db.get(Book, book_id)
    is_owner = bool(b and b.submitted_by_id and b.submitted_by_id == user.id)
    if not b or not b.file_path or (not b.is_visible and user.role == "reader" and not is_owner):
        raise HTTPException(404, "Tài liệu số không tồn tại.")
    path = ensure_local_doc(b)
    if not path:
        raise HTTPException(404, "Tệp tài liệu không còn trên máy chủ. Thủ thư vui lòng tải lại tệp này.")
    return b, path


@router.get("/my-unlocks")
def my_unlocks(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = db.scalars(select(DigitalUnlock).where(DigitalUnlock.user_id == user.id)).all()
    return {
        "approvedBookIds": [r.book_id for r in rows if r.status == "APPROVED"],
        "pendingBookIds": [r.book_id for r in rows if r.status == "PENDING"],
        "rejectedBookIds": [r.book_id for r in rows if r.status == "REJECTED"],
    }


@router.get("/unlock-requests")
def list_unlock_requests(db: Session = Depends(get_db), staff: User = Depends(require_roles(*STAFF))):
    """Danh sách yêu cầu xác thực chuyển khoản mở khóa đọc toàn văn tài liệu Hạn chế dành cho Thủ thư / Admin."""
    rows = db.scalars(
        select(DigitalUnlock)
        .where(DigitalUnlock.unlock_type == "PURCHASE")
        .order_by(DigitalUnlock.id.desc())
    ).all()
    out = []
    for r in rows:
        out.append(
            {
                "id": r.id,
                "userId": r.user_id,
                "userName": r.user.full_name,
                "userCode": r.user.code,
                "userClass": r.user.class_name or "",
                "bookId": r.book_id,
                "bookCode": f"TV-{r.book_id:04d}",
                "bookTitle": r.book.title,
                "pageCount": int(r.book.page_count or 0),
                "amountPaid": int(r.amount_paid or 0),
                "transferNote": r.transfer_note or "",
                "status": r.status,
                "createdAt": ms(r.created_at),
                "verifiedAt": ms(r.verified_at),
            }
        )
    return out


class UnlockVerifyIn(BaseModel):
    action: Literal["APPROVE", "REJECT"]
    note: str = ""


@router.post("/unlock-requests/{unlock_id}/verify")
def verify_unlock_request(
    unlock_id: int,
    data: UnlockVerifyIn,
    db: Session = Depends(get_db),
    staff: User = Depends(require_roles(*STAFF)),
):
    """Thủ thư xác thực giao dịch chuyển khoản QR: nếu chính xác sẽ cấp quyền đọc toàn văn cho tài khoản sinh viên."""
    r = db.get(DigitalUnlock, unlock_id)
    if not r:
        raise HTTPException(404, "Không tìm thấy yêu cầu xác thực thanh toán.")
    r.status = "APPROVED" if data.action == "APPROVE" else "REJECTED"
    r.verified_by_id = staff.id
    r.verified_at = utcnow()
    if data.action == "APPROVE":
        push_notification(
            db,
            r.user_id,
            "Đã xác thực thanh toán — Mở khóa toàn văn!",
            f'Thủ thư đã xác nhận giao dịch {r.amount_paid:,}đ cho tài liệu "{r.book.title}". Bạn đã có quyền đọc toàn bộ tài liệu này!'.replace(",", "."),
            "SUCCESS",
        )
        write_log(db, staff, "VERIFY_UNLOCK", f"TV-{r.book_id:04d}", f"Xác thực thanh toán {r.amount_paid}đ cho {r.user.code}")
        db.commit()
        return {"message": f'Đã xác thực thành công! Tài khoản {r.user.code} đã có quyền đọc toàn văn "{r.book.title}".'}

    push_notification(
        db,
        r.user_id,
        "Giao dịch chuyển khoản chưa được xác nhận",
        f'Thủ thư chưa thấy khoản thanh toán khớp cho tài liệu "{r.book.title}".' + (f" Ghi chú: {data.note.strip()}" if data.note.strip() else " Vui lòng kiểm tra lại và bấm Yêu cầu xác thực lại."),
        "WARNING",
    )
    write_log(db, staff, "REJECT_UNLOCK", f"TV-{r.book_id:04d}", f"Từ chối xác thực thanh toán của {r.user.code}")
    db.commit()
    return {"message": f'Đã từ chối yêu cầu xác thực thanh toán của {r.user.code}.'}


@router.get("/{book_id}/access-status")
def access_status(book_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Kiểm tra quyền đọc toàn văn, số trang, giá định theo trang, trạng thái xác thực QR và số lượt thưởng."""
    b = db.get(Book, book_id)
    if not b or not b.file_path:
        raise HTTPException(404, "Tài liệu số không tồn tại.")
    cfg = get_settings(db)
    pages = _ensure_page_count(db, b)
    full = _has_full_access(db, b, user)
    price = calc_digital_price(pages, int(b.digital_price or 0)) if b.access_level == "restricted" else 0
    existing = db.scalar(select(DigitalUnlock).where(DigitalUnlock.user_id == user.id, DigitalUnlock.book_id == b.id))
    approved = int(user.approved_uploads_count or 0)
    return {
        "unlocked": full,
        "canDownload": b.access_level == "public",
        "accessLevel": b.access_level,
        "pageCount": pages,
        "limitPages": None if full else cfg["restrictedPreviewPages"],
        "digitalPrice": price,
        "paymentStatus": existing.status if existing else None,
        "transferNote": f"TVS {user.code} TV{b.id:04d}",
        "credits": int(user.restricted_read_credits or 0),
        "approvedUploads": approved,
        "nextRewardRemaining": 3 - (approved % 3),
    }


class UnlockIn(BaseModel):
    mode: Literal["credit", "purchase"] = "credit"
    transferNote: str = ""


@router.post("/{book_id}/unlock")
def unlock_restricted(book_id: int, data: UnlockIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Mở khóa tài liệu Hạn chế: dùng 1 lượt thưởng (mở ngay) hoặc gửi yêu cầu xác thực chuyển khoản QR (Thủ thư duyệt)."""
    ensure_active(user)
    b = db.get(Book, book_id)
    if not b or not b.file_path:
        raise HTTPException(404, "Tài liệu số không tồn tại.")
    if _has_full_access(db, b, user):
        return {"unlocked": True, "status": "APPROVED", "credits": int(user.restricted_read_credits or 0), "message": "Bạn đã có quyền đọc toàn văn tài liệu này."}

    existing = db.scalar(select(DigitalUnlock).where(DigitalUnlock.user_id == user.id, DigitalUnlock.book_id == b.id))

    if data.mode == "credit":
        credits = int(user.restricted_read_credits or 0)
        if credits <= 0:
            raise HTTPException(
                400,
                "Bạn chưa có lượt đọc tài liệu hạn chế miễn phí. Hãy đóng góp đủ 3 tài liệu được Thủ thư duyệt để nhận 5 lượt đọc!",
            )
        user.restricted_read_credits = credits - 1
        if existing:
            existing.unlock_type = "CREDIT"
            existing.status = "APPROVED"
            existing.amount_paid = 0
            existing.verified_at = utcnow()
        else:
            db.add(DigitalUnlock(user_id=user.id, book_id=b.id, unlock_type="CREDIT", status="APPROVED", amount_paid=0, verified_at=utcnow()))
        db.commit()
        return {
            "unlocked": True,
            "status": "APPROVED",
            "credits": user.restricted_read_credits,
            "message": f'Đã dùng 1 lượt đọc miễn phí (còn {user.restricted_read_credits} lượt). Tài liệu "{b.title}" đã mở khóa toàn văn!',
        }

    # Chế độ chuyển khoản QR -> tạo/cập nhật yêu cầu PENDING để Thủ thư xác thực!
    pages = _ensure_page_count(db, b)
    price = calc_digital_price(pages, int(b.digital_price or 0))
    note = (data.transferNote or "").strip()[:200] or f"TVS {user.code} TV{b.id:04d}"
    if existing:
        existing.unlock_type = "PURCHASE"
        existing.status = "PENDING"
        existing.amount_paid = price
        existing.transfer_note = note
        existing.created_at = utcnow()
    else:
        db.add(
            DigitalUnlock(
                user_id=user.id,
                book_id=b.id,
                unlock_type="PURCHASE",
                status="PENDING",
                amount_paid=price,
                transfer_note=note,
            )
        )
    # Gửi thông báo cho tất cả Thủ thư & Admin biết có tài khoản muốn xác thực thanh toán
    staff_users = db.scalars(select(User).where(User.role.in_(STAFF), User.status == "active")).all()
    for st in staff_users:
        push_notification(
            db,
            st.id,
            "Yêu cầu xác thực thanh toán tài liệu số",
            f'Tài khoản {user.full_name} ({user.code}) muốn mở khóa toàn văn "{b.title}" ({pages} trang · {price:,}đ · ND: {note}). Vui lòng kiểm tra và xác thực!'.replace(",", "."),
            "INFO",
        )
    db.commit()
    return {
        "unlocked": False,
        "status": "PENDING",
        "amountPaid": price,
        "pageCount": pages,
        "transferNote": note,
        "credits": int(user.restricted_read_credits or 0),
        "message": f'Đã gửi yêu cầu xác thực chuyển khoản {price:,}đ ({pages} trang) tới Thủ thư! Sau khi Thủ thư kiểm tra chính xác, tài khoản của bạn sẽ tự động mở quyền đọc toàn văn.'.replace(",", "."),
    }


@router.get("/{book_id}/stream")
def stream(book_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Streaming PDF (hỗ trợ PDF, Word .docx có cả ảnh nhúng và tệp ảnh) kèm Dynamic Watermark theo 3 cấp độ."""
    b, path = _get_doc(db, book_id, user)
    ext = b.file_path.lower().rsplit(".", 1)[-1]
    cfg = get_settings(db)
    limit_pages = None if _has_full_access(db, b, user) else cfg["restrictedPreviewPages"]
    wm = _ascii(f"{user.code} - {user.email}")

    if ext == "pdf":
        data = _apply_watermark(fitz.open(path), wm, max_pages=limit_pages)
    elif ext == "docx":
        raw_pdf = _docx_to_pdf_bytes(path, b.title, max_pages=limit_pages)
        data = _apply_watermark(fitz.open(stream=raw_pdf, filetype="pdf"), wm)
    elif ext in _IMAGE_EXTS:
        img_doc = fitz.open(path)
        pdf_bytes = img_doc.convert_to_pdf()
        img_doc.close()
        data = _apply_watermark(fitz.open(stream=pdf_bytes, filetype="pdf"), wm)
    else:
        raise HTTPException(415, "Định dạng .doc cũ chưa hỗ trợ xem trực tuyến. Vui lòng lưu lại thành .docx hoặc PDF.")

    return Response(
        content=data,
        media_type="application/pdf",
        headers={"Content-Disposition": "inline", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
    )


@router.get("/{book_id}/download")
def download(book_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    b, path = _get_doc(db, book_id, user)
    if b.access_level != "public":
        raise HTTPException(403, "Tài liệu này không cho phép tải xuống (chỉ xem trực tuyến có Watermark).")
    name = b.file_name or b.file_path
    if b.file_path.lower().endswith(".pdf"):
        data = _apply_watermark(fitz.open(path), _ascii(f"{user.code} - {user.email}"))
        return Response(
            content=data,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{_ascii(name)}"', "Cache-Control": "no-store"},
        )
    return FileResponse(path, filename=name)
