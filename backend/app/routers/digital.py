import html
import io
import time
from collections import defaultdict, deque

import docx
import pymupdf as fitz
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse, Response
from sqlalchemy.orm import Session

from .. import config
from ..database import get_db
from ..deps import ensure_active, get_current_user
from ..models import Book, User
from ..services.settings_service import get_settings

router = APIRouter(prefix="/digital", tags=["Thư viện số"])

# Rate Limiting chống cào dữ liệu hàng loạt (tối đa 25 lượt / 60 giây mỗi người dùng)
_RATE_WINDOW = 60.0
_RATE_LIMIT = 25
_hits: dict[int, deque[float]] = defaultdict(deque)

_DOCX_CSS = """
body { font-family: sans-serif; font-size: 11pt; line-height: 1.55; color: #1e293b; }
h1 { font-size: 17pt; margin: 14pt 0 8pt; color: #0f172a; }
h2 { font-size: 14pt; margin: 12pt 0 6pt; color: #0f172a; }
h3 { font-size: 12pt; margin: 10pt 0 4pt; color: #1e293b; }
p { margin: 0 0 7pt; }
table { width: 100%; border-collapse: collapse; margin: 10pt 0; font-size: 10pt; }
th, td { border: 0.5pt solid #cbd5e1; padding: 4pt 6pt; text-align: left; }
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


def _docx_to_pdf_bytes(path, title: str, max_pages: int | None = None) -> bytes:
    """Chuyển tệp Word (.docx) sang PDF nhiều trang (A4) trong bộ nhớ để xem trực tuyến + đóng dấu Watermark."""
    d = docx.Document(str(path))
    parts: list[str] = []

    for child in d.element.body.iterchildren():
        tag = child.tag.rsplit("}", 1)[-1]
        if tag == "p":
            para = docx.text.paragraph.Paragraph(child, d)
            text = para.text.strip()
            if not text:
                continue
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
        elif tag == "tbl":
            tbl = docx.table.Table(child, d)
            rows_html = []
            for r in tbl.rows:
                cells = "".join(f"<td>{html.escape(c.text.strip())}</td>" for c in r.cells)
                rows_html.append(f"<tr>{cells}</tr>")
            if rows_html:
                parts.append(f"<table>{''.join(rows_html)}</table>")

    if not parts:
        parts.append(f"<h1>{html.escape(title)}</h1><p>(Tài liệu Word không có nội dung văn bản.)</p>")

    story = fitz.Story(html="".join(parts), user_css=_DOCX_CSS)
    buf = io.BytesIO()
    writer = fitz.DocumentWriter(buf)
    mediabox = fitz.paper_rect("a4")
    where = mediabox + (48, 50, -48, -50)
    more = 1
    page_count = 0
    while more:
        if max_pages is not None and page_count >= max_pages:
            break
        dev = writer.begin_page(mediabox)
        more, _ = story.place(where)
        story.draw(dev)
        writer.end_page()
        page_count += 1
    writer.close()
    return buf.getvalue()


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


def _get_doc(db: Session, book_id: int, user: User) -> Book:
    ensure_active(user)
    _check_rate_limit(user.id)
    b = db.get(Book, book_id)
    if not b or not b.file_path or (not b.is_visible and user.role == "reader"):
        raise HTTPException(404, "Tài liệu số không tồn tại.")
    if not (config.DOCUMENTS_DIR / b.file_path).exists():
        raise HTTPException(404, "Tệp tài liệu không còn trên máy chủ.")
    return b


@router.get("/{book_id}/stream")
def stream(book_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Streaming PDF (hỗ trợ cả PDF và Word .docx tự chuyển sang PDF) kèm Dynamic Watermark theo 3 cấp độ."""
    b = _get_doc(db, book_id, user)
    path = config.DOCUMENTS_DIR / b.file_path
    ext = b.file_path.lower().rsplit(".", 1)[-1]
    cfg = get_settings(db)
    limit_pages = cfg["restrictedPreviewPages"] if (b.access_level == "restricted" and user.role == "reader") else None
    wm = _ascii(f"{user.code} - {user.email}")

    if ext == "pdf":
        data = _apply_watermark(fitz.open(path), wm, max_pages=limit_pages)
    elif ext == "docx":
        raw_pdf = _docx_to_pdf_bytes(path, b.title, max_pages=limit_pages)
        data = _apply_watermark(fitz.open(stream=raw_pdf, filetype="pdf"), wm)
    else:
        raise HTTPException(415, "Định dạng .doc cũ chưa hỗ trợ xem trực tuyến. Vui lòng lưu lại thành .docx hoặc PDF.")

    return Response(
        content=data,
        media_type="application/pdf",
        headers={"Content-Disposition": "inline", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
    )


@router.get("/{book_id}/download")
def download(book_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    b = _get_doc(db, book_id, user)
    if b.access_level != "public":
        raise HTTPException(403, "Tài liệu này không cho phép tải xuống (chỉ xem trực tuyến có Watermark).")
    path = config.DOCUMENTS_DIR / b.file_path
    name = b.file_name or b.file_path
    if b.file_path.lower().endswith(".pdf"):
        data = _apply_watermark(fitz.open(path), _ascii(f"{user.code} - {user.email}"))
        return Response(
            content=data,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{_ascii(name)}"', "Cache-Control": "no-store"},
        )
    return FileResponse(path, filename=name)
