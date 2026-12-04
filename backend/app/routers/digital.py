import html
import io
import tempfile
import time
from collections import defaultdict, deque
from pathlib import Path

import docx
import pymupdf as fitz
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse, Response
from PIL import Image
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


def _extract_elem_images(elem, doc_part, img_dir: Path, counter: list[int], max_w_pt: int = 470) -> list[str]:
    """Trích xuất tất cả ảnh nhúng (<a:blip> / <v:imagedata>) trong 1 phần tử XML của Word."""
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
        part = doc_part.related_parts.get(rid)
        if not part:
            continue
        try:
            img = Image.open(io.BytesIO(part.blob))
            if img.mode not in ("RGB", "RGBA"):
                img = img.convert("RGB")
            w_px, h_px = img.size
            # Quy đổi kích thước hiển thị phù hợp khổ A4 (tối đa max_w_pt)
            disp_w = min(max_w_pt, max(80, int(w_px * 0.72)))
            disp_h = max(40, int(disp_w * (h_px / max(1, w_px))))
            if disp_h > 620:
                scale = 620 / disp_h
                disp_w = int(disp_w * scale)
                disp_h = 620
            fname = f"img_{counter[0]}.png"
            counter[0] += 1
            img.save(img_dir / fname, format="PNG")
            tags.append(f'<div class="img-box"><img src="{fname}" width="{disp_w}" height="{disp_h}" /></div>')
        except Exception:  # noqa: BLE001
            continue
    return tags


def _docx_to_pdf_bytes(path, title: str, max_pages: int | None = None) -> bytes:
    """Chuyển tệp Word (.docx) — bao gồm cả văn bản, bảng biểu VÀ ảnh nhúng — sang PDF nhiều trang (A4)."""
    d = docx.Document(str(path))
    parts: list[str] = []
    counter = [0]

    with tempfile.TemporaryDirectory() as tmp:
        img_dir = Path(tmp)
        for child in d.element.body.iterchildren():
            tag = child.tag.rsplit("}", 1)[-1]
            if tag == "p":
                para = docx.text.paragraph.Paragraph(child, d)
                text = para.text.strip()
                if text:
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
                parts.extend(_extract_elem_images(child, d.part, img_dir, counter))
            elif tag == "tbl":
                tbl = docx.table.Table(child, d)
                rows_html = []
                for r in tbl.rows:
                    cells_html = []
                    for c in r.cells:
                        c_txt = html.escape(c.text.strip())
                        c_imgs = "".join(_extract_elem_images(c._tc, d.part, img_dir, counter, max_w_pt=200))
                        cells_html.append(f"<td>{c_txt}{c_imgs}</td>")
                    rows_html.append(f"<tr>{''.join(cells_html)}</tr>")
                if rows_html:
                    parts.append(f"<table>{''.join(rows_html)}</table>")

        if not parts:
            parts.append(f"<h1>{html.escape(title)}</h1><p>(Tài liệu Word không có nội dung hiển thị.)</p>")

        story = fitz.Story(html="".join(parts), user_css=_DOCX_CSS, archive=fitz.Archive(tmp))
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


def _get_doc(db: Session, book_id: int, user: User) -> tuple[Book, Path]:
    ensure_active(user)
    _check_rate_limit(user.id)
    b = db.get(Book, book_id)
    if not b or not b.file_path or (not b.is_visible and user.role == "reader"):
        raise HTTPException(404, "Tài liệu số không tồn tại.")
    path = ensure_local_doc(b)
    if not path:
        raise HTTPException(404, "Tệp tài liệu không còn trên máy chủ. Thủ thư vui lòng tải lại tệp này.")
    return b, path


@router.get("/{book_id}/stream")
def stream(book_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Streaming PDF (hỗ trợ PDF, Word .docx có cả ảnh nhúng và tệp ảnh) kèm Dynamic Watermark theo 3 cấp độ."""
    b, path = _get_doc(db, book_id, user)
    ext = b.file_path.lower().rsplit(".", 1)[-1]
    cfg = get_settings(db)
    limit_pages = cfg["restrictedPreviewPages"] if (b.access_level == "restricted" and user.role == "reader") else None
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
