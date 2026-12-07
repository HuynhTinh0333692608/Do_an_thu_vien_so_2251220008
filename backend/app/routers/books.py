import tempfile
import time
import uuid
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload, selectinload

from .. import config
from ..database import get_db
from ..deps import ensure_active, get_current_user, require_roles
from ..models import Book, BookCopy, BookReview, BorrowRecord, Category, Favorite, Holiday, Reservation, SearchHistory, Shelf, User
from ..services import ai_extract, book_codes, book_lookup, groq_ai, search
from ..services.audit import write_log
from ..services.notifications import push_notification
from ..services.serializers import book_out, ms
from ..services.settings_service import get_settings

router = APIRouter(tags=["Sách & Tìm kiếm"])
STAFF = ("librarian", "admin")
DOC_EXT = {".pdf", ".docx", ".doc"}
ACCESS_LEVELS = ("public", "restricted", "internal")


def _load_books(db: Session, include_hidden: bool = False):
    q = (
        select(Book)
        .options(selectinload(Book.copies), joinedload(Book.shelf))
        .where(Book.approval_status == "APPROVED")
        .order_by(Book.id.desc())
    )
    if not include_hidden:
        q = q.where(Book.is_visible.is_(True))
    return db.scalars(q).unique().all()


def _is_staff(user: User) -> bool:
    return user.role in STAFF


# ---------------------------------------------------------------- Meta
@router.get("/meta")
def meta(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    cats = db.scalars(select(Category).order_by(Category.name)).all()
    shelves = db.scalars(select(Shelf).order_by(Shelf.floor, Shelf.aisle, Shelf.code)).all()
    holidays = db.scalars(select(Holiday).order_by(Holiday.holiday_date)).all()
    return {
        "categories": [{"id": c.id, "name": c.name, "parentId": c.parent_id} for c in cats],
        "shelves": [
            {
                "id": s.id,
                "code": s.code,
                "floor": s.floor,
                "aisle": s.aisle or "",
                "categoryId": s.category_id,
                "capacity": s.capacity,
            }
            for s in shelves
        ],
        "holidays": [{"id": h.id, "date": h.holiday_date.isoformat(), "name": h.name} for h in holidays],
        "config": get_settings(db),
    }


# ---------------------------------------------------------------- Sách
@router.get("/books")
def list_books(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    staff = _is_staff(user)
    rows = db.execute(
        select(BookReview.book_id, func.avg(BookReview.rating), func.count(BookReview.id)).group_by(BookReview.book_id)
    ).all()
    ratings = {bid: (round(float(avg), 1), int(cnt)) for bid, avg, cnt in rows}
    out = []
    for b in _load_books(db, include_hidden=staff):
        d = book_out(b, staff)
        avg, cnt = ratings.get(b.id, (0.0, 0))
        d["ratingAvg"] = avg
        d["ratingCount"] = cnt
        out.append(d)
    return out


@router.get("/books/{book_id}")
def get_book(book_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    b = db.get(Book, book_id)
    if not b or (not b.is_visible and not _is_staff(user)):
        raise HTTPException(404, "Không tìm thấy sách.")
    return book_out(b, _is_staff(user))


@router.get("/search")
def search_books(
    q: str,
    mode: str = "keyword",
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    q = q.strip()
    if not q:
        return {"items": [], "ms": 0, "mode": mode}
    started = time.perf_counter()
    cfg = get_settings(db)
    staff = _is_staff(user)
    if mode == "semantic":
        found = search.semantic_search(db, q, cfg["semanticMinScore"], include_hidden=staff)
        items = [{"bookId": bid, "score": score, "snippet": snippet} for bid, score, snippet in found]
    else:
        books = _load_books(db, include_hidden=staff)
        names = {c.id: c.name for c in db.scalars(select(Category)).all()}
        items = [
            {"bookId": bid, "score": None, "snippet": snippet}
            for bid, _, snippet in search.keyword_search(books, q, names)
        ]
    elapsed = round((time.perf_counter() - started) * 1000)
    db.add(
        SearchHistory(
            user_id=user.id,
            query=q[:500],
            mode="semantic" if mode == "semantic" else "keyword",
            result_count=len(items),
            latency_ms=elapsed,
        )
    )
    db.commit()
    return {"items": items, "ms": elapsed, "mode": mode}


@router.get("/me/search-history")
def search_history(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = db.scalars(
        select(SearchHistory).where(SearchHistory.user_id == user.id).order_by(SearchHistory.id.desc()).limit(50)
    ).all()
    return [{"id": r.id, "query": r.query, "mode": r.mode, "results": r.result_count, "at": ms(r.created_at)} for r in rows]


@router.get("/me/recommendations")
def recommendations(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    recs = search.recommend_books(db, user.id, limit=4)
    return [{"bookId": bid, "reason": reason} for bid, reason in recs]


# ---------------------------------------------------------------- Yêu thích
@router.get("/me/favorites")
def favorites(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return [f.book_id for f in db.scalars(select(Favorite).where(Favorite.user_id == user.id)).all()]


@router.post("/books/{book_id}/favorite")
def toggle_favorite(book_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if not db.get(Book, book_id):
        raise HTTPException(404, "Không tìm thấy sách.")
    fav = db.scalar(select(Favorite).where(Favorite.user_id == user.id, Favorite.book_id == book_id))
    if fav:
        db.delete(fav)
    else:
        db.add(Favorite(user_id=user.id, book_id=book_id))
    db.commit()
    return {"favorite": fav is None}


# ---------------------------------------------------------------- AI biên mục
async def _save_upload(file: UploadFile, dest: Path) -> int:
    size = 0
    limit = config.MAX_UPLOAD_MB * 1024 * 1024
    with open(dest, "wb") as out:
        while chunk := await file.read(1024 * 1024):
            size += len(chunk)
            if size > limit:
                out.close()
                dest.unlink(missing_ok=True)
                raise HTTPException(413, f"Tệp vượt quá {config.MAX_UPLOAD_MB}MB.")
            out.write(chunk)
    return size


def _match_category(name: str, categories: list[Category]) -> int | None:
    if not name or not categories:
        return None
    target = search.fold(name)
    for c in categories:
        if search.fold(c.name) == target or target in search.fold(c.name) or search.fold(c.name) in target:
            return c.id
    return None


@router.post("/ai/analyze")
async def analyze(
    file: UploadFile = File(...),
    ocr_text: str = Form(""),
    db: Session = Depends(get_db),
    user: User = Depends(require_roles(*STAFF)),
):
    ext = Path(file.filename or "").suffix.lower()
    if ext not in DOC_EXT | ai_extract.IMAGE_EXT:
        raise HTTPException(400, "Chỉ hỗ trợ PDF, Word (.doc/.docx) và ảnh (JPG, PNG…).")
    cfg = get_settings(db)
    categories = db.scalars(select(Category)).all()
    shelves = db.scalars(select(Shelf)).all()
    cat_names = [c.name for c in categories]

    notes: list[str] = []
    text, info = "", {}
    groq_data: dict | None = None

    if ocr_text and ocr_text.strip():
        text = ocr_text.strip()
        notes.append("Đã nhận dạng chữ trên ảnh bằng Tesseract.js OCR (trình duyệt).")
        groq_data = groq_ai.analyze_document_text(text, file.filename or "", cat_names)
    else:
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / f"upload{ext}"
            await _save_upload(file, path)
            if ext in ai_extract.IMAGE_EXT and config.GROQ_API_KEY:
                groq_data = groq_ai.analyze_book_cover_image(path, cat_names)
                if groq_data:
                    text = (groq_data.get("raw_text") or groq_data.get("title") or "").strip()
                    notes.append("Đã nhận dạng ảnh bìa và phân tích nội dung bằng Groq Vision AI (Qwen 3.8).")
            if not groq_data:
                try:
                    text, info = ai_extract.extract_text(path, ext, notes)
                except Exception as exc:  # noqa: BLE001
                    notes.append(f"Không trích xuất được nội dung tự động ({exc}). Bạn vẫn có thể nhập thông tin thủ công.")
                if ext in DOC_EXT and text and config.GROQ_API_KEY:
                    groq_data = groq_ai.analyze_document_text(text, file.filename or "", cat_names)
                    if groq_data:
                        notes.append("Đã phân tích & tóm tắt nội dung tệp bằng Groq AI.")

    result = ai_extract.infer_metadata(text, info, file.filename or "", categories, shelves, cfg["confidenceThreshold"])

    isbn_val = ""
    if groq_data:
        g_title = str(groq_data.get("title") or "").strip()
        g_author = str(groq_data.get("author") or "").strip()
        g_summary = str(groq_data.get("summary") or "").strip()
        isbn_val = str(groq_data.get("isbn") or "").strip()[:32]
        g_year = groq_data.get("year")
        try:
            g_year = int(g_year) if g_year is not None and str(g_year).strip().isdigit() else None
            if g_year and not (1800 <= g_year <= 2100):
                g_year = None
        except Exception:  # noqa: BLE001
            g_year = None
        g_cat_id = _match_category(str(groq_data.get("category") or ""), categories)

        if g_title:
            result["title"] = g_title[:250]
            result["confidence"]["title"] = 0.96
        if g_author:
            result["author"] = g_author[:200]
            result["confidence"]["author"] = 0.94
        if g_year:
            result["year"] = g_year
            result["confidence"]["year"] = 0.95
        if g_summary:
            result["summary"] = g_summary[:1500]
            result["confidence"]["summary"] = 0.95
        if g_cat_id:
            result["categoryId"] = g_cat_id
            result["confidence"]["category"] = 0.94
            matched_shelf = next((s.id for s in shelves if s.category_id == g_cat_id), None)
            if matched_shelf:
                result["shelfId"] = matched_shelf
        result["lowConfidence"] = any(v < cfg["confidenceThreshold"] for v in result["confidence"].values())

    is_image = ext in ai_extract.IMAGE_EXT
    summary_source = "document_text" if not is_image else "ai_inferred"
    summary_source_label = (
        "Tóm tắt trực tiếp từ nội dung tệp"
        if not is_image
        else "AI suy diễn từ ảnh bìa (Thủ thư nên rà soát lại)"
    )

    # Đối chiếu Google Books API (+ dự phòng Open Library) cho ảnh bìa sách giấy
    looked_direct_url = ""
    looked_direct_src = ""
    if is_image and result.get("title"):
        looked = book_lookup.lookup_book_metadata(result["title"], result.get("author") or "")
        if looked:
            looked_direct_url = looked.get("infoLink") or ""
            looked_direct_src = looked.get("source") or "google_books"
            if not isbn_val and looked.get("isbn"):
                isbn_val = str(looked["isbn"])[:32]
            if not result.get("author") and looked.get("author"):
                result["author"] = looked["author"][:200]
                result["confidence"]["author"] = 0.93
            if not result.get("year") and looked.get("year"):
                result["year"] = looked["year"]
                result["confidence"]["year"] = 0.93
            desc = (looked.get("description") or "").strip()
            if len(desc) >= 35:
                edited = groq_ai.summarize_grounded_description(
                    result["title"], result.get("author") or "", desc
                )
                result["summary"] = (edited or desc)[:1500]
                result["confidence"]["summary"] = 0.97
                src = looked.get("source") or "google_books"
                summary_source = src
                src_name = "Google Books" if src == "google_books" else "Open Library"
                summary_source_label = f"Tra cứu {src_name} + AI biên tập"
                notes.append(f"Đã đối chiếu thông tin sách thật từ {src_name} API (chống AI suy diễn sai).")
            else:
                notes.append("Tìm thấy đầu sách trên Google Books/Open Library nhưng chưa có mô tả chi tiết — dùng AI suy diễn từ ảnh bìa.")
        else:
            notes.append("Không tìm thấy đầu sách trên Google Books — sử dụng tóm tắt AI suy diễn từ ảnh bìa.")
        result["lowConfidence"] = any(v < cfg["confidenceThreshold"] for v in result["confidence"].values())

    cat_obj = next((c for c in categories if c.id == result.get("categoryId")), None)
    shelf_obj = next((s for s in shelves if s.id == result.get("shelfId")), None)
    call_no = book_codes.build_call_number(cat_obj.name if cat_obj else "", result.get("author") or "", result.get("year"), result.get("title") or "")
    suggested_barcodes = book_codes.generate_next_barcodes(db, cat_obj.name if cat_obj else "", shelf_obj.code if shelf_obj else "", 1)

    ref_links = book_lookup.find_reference_links(
        result.get("title") or "",
        result.get("author") or "",
        isbn_val,
        direct_url=looked_direct_url,
        direct_source=looked_direct_src,
    )

    result.update(
        {
            "isbn": isbn_val,
            "callNumber": call_no,
            "suggestedBarcode": suggested_barcodes[0] if suggested_barcodes else "",
            "rawText": text[:1800],
            "textLength": len(text),
            "fileKind": "image" if is_image else "document",
            "ocrAvailable": bool(config.GROQ_API_KEY) or ai_extract.ocr_available(),
            "aiEngine": "groq" if groq_data else "local",
            "summarySource": summary_source,
            "summarySourceLabel": summary_source_label,
            "referenceLinks": ref_links,
            "notes": notes,
        }
    )
    return result


class ReferenceLinksIn(BaseModel):
    title: str = ""
    author: str = ""
    isbn: str = ""


@router.post("/ai/reference-links")
def get_reference_links(
    data: ReferenceLinksIn,
    user: User = Depends(require_roles(*STAFF)),
):
    """Tìm các link web liên quan (Google, Wikipedia, Google Books, Fahasa, Goodreads, Open Library) để Thủ thư đối chiếu nội dung sách."""
    return {
        "referenceLinks": book_lookup.find_reference_links(data.title, data.author, data.isbn),
    }


class IsbnLookupIn(BaseModel):
    isbn: str = Field(min_length=8, max_length=40)


@router.post("/ai/lookup-isbn")
def lookup_isbn_ai(
    data: IsbnLookupIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles(*STAFF)),
):
    """Tra cứu sách tự động từ mã vạch ngang (ISBN-10 / ISBN-13) kết hợp Open Library, Google Books và Groq AI."""
    import re as _re

    clean_isbn = _re.sub(r"[^0-9Xx]", "", data.isbn or "").upper()
    if len(clean_isbn) not in (10, 13):
        raise HTTPException(400, "Mã ISBN chưa hợp lệ (cần đúng 10 hoặc 13 chữ số in trên mã vạch ngang sau bìa sách).")

    cfg = get_settings(db)
    categories = db.scalars(select(Category)).all()
    shelves = db.scalars(select(Shelf)).all()
    cat_names = [c.name for c in categories]

    notes: list[str] = []
    dup = db.scalar(select(Book).where(func.upper(Book.isbn) == clean_isbn).limit(1))
    if dup:
        notes.append(f'Lưu ý: Mã ISBN {clean_isbn} đã có trong kho (đầu sách TV-{dup.id:04d}: "{dup.title}"). Bạn có thể vào Quản lý sách để thêm bản sao mới thay vì tạo trùng.')

    looked = book_lookup.lookup_by_isbn(clean_isbn)
    title = author = summary = cover_url = ""
    year = None
    cat_id = categories[0].id if categories else None
    shelf_id = shelves[0].id if shelves else None
    conf = {"title": 0.5, "author": 0.5, "year": 0.5, "summary": 0.5, "category": 0.5}
    summary_source = "ai_inferred"
    summary_source_label = "Chưa tìm thấy trên kho quốc tế — Thủ thư bổ sung thông tin"

    if looked and looked.get("title"):
        title = str(looked.get("title") or "").strip()[:250]
        author = str(looked.get("author") or "").strip()[:200]
        year = looked.get("year")
        cover_url = looked.get("coverUrl") or ""
        desc = (looked.get("description") or "").strip()
        src = looked.get("source") or "open_library"
        src_name = "Google Books" if src == "google_books" else "Open Library"
        summary_source = src
        summary_source_label = f"Quét mã vạch ISBN ({src_name}) + AI biên tập"
        conf.update({"title": 0.98, "author": 0.96 if author else 0.6, "year": 0.95 if year else 0.6})
        notes.append(f"Đã tra cứu thành công mã vạch ISBN {clean_isbn} từ {src_name}.")

        if desc and config.GROQ_API_KEY:
            edited = groq_ai.summarize_grounded_description(title, author, desc)
            summary = (edited or desc)[:1500]
            conf["summary"] = 0.96
        elif desc:
            summary = desc[:1500]
            conf["summary"] = 0.9

        # Phân loại chuyên ngành tự động bằng Groq AI hoặc keyword
        if config.GROQ_API_KEY:
            g_meta = groq_ai.analyze_document_text(f"Nhan đề: {title}\nTác giả: {author}\nMô tả: {desc or summary}", title, cat_names)
            if g_meta:
                g_cat = _match_category(str(g_meta.get("category") or ""), categories)
                if g_cat:
                    cat_id = g_cat
                    conf["category"] = 0.93
                if not summary and g_meta.get("summary"):
                    summary = str(g_meta["summary"])[:1500]
                    conf["summary"] = 0.9
    else:
        notes.append(
            f"Không tìm thấy mã ISBN {clean_isbn} trên Open Library / Google Books (thường gặp với sách Việt Nam đầu mã 978-604 hoặc giáo trình nội bộ). "
            "Hệ thống đã điền sẵn mã ISBN — bạn chỉ cần nhập Nhan đề hoặc chụp ảnh bìa để AI đọc tiếp."
        )

    matched_shelf = next((s.id for s in shelves if s.category_id == cat_id), None)
    if matched_shelf:
        shelf_id = matched_shelf
    cat_obj = next((c for c in categories if c.id == cat_id), None)
    shelf_obj = next((s for s in shelves if s.id == shelf_id), None)
    call_no = book_codes.build_call_number(cat_obj.name if cat_obj else "", author, year, title)
    suggested_barcodes = book_codes.generate_next_barcodes(db, cat_obj.name if cat_obj else "", shelf_obj.code if shelf_obj else "", 1)

    ref_links = book_lookup.find_reference_links(
        title,
        author,
        clean_isbn,
        direct_url=(looked.get("infoLink") or "") if looked else "",
        direct_source=(looked.get("source") or "") if looked else "",
    )

    return {
        "found": bool(looked and looked.get("title")),
        "title": title,
        "author": author,
        "year": year,
        "summary": summary,
        "categoryId": cat_id,
        "shelfId": shelf_id,
        "isbn": clean_isbn,
        "callNumber": call_no,
        "suggestedBarcode": suggested_barcodes[0] if suggested_barcodes else "",
        "coverUrl": cover_url,
        "confidence": conf,
        "lowConfidence": any(v < cfg["confidenceThreshold"] for v in conf.values()),
        "rawText": f"ISBN: {clean_isbn}\nNhan đề: {title}\nTác giả: {author}",
        "textLength": len(title) + len(summary),
        "fileKind": "isbn",
        "ocrAvailable": True,
        "aiEngine": "groq" if config.GROQ_API_KEY else "local",
        "summarySource": summary_source,
        "summarySourceLabel": summary_source_label,
        "referenceLinks": ref_links,
        "notes": notes,
    }


# ---------------------------------------------------------------- Xuất bản / quản lý sách
def _parse_barcodes(raw: str) -> list[str]:
    seen, out = set(), []
    for part in (raw or "").replace("\n", ",").split(","):
        code = part.strip()
        if code and code.lower() not in seen:
            seen.add(code.lower())
            out.append(code)
    return out


@router.get("/books/next-barcode")
def next_barcode(
    category_id: int | None = None,
    shelf_id: int | None = None,
    copies: int = 1,
    author: str = "",
    year: int | None = None,
    title: str = "",
    db: Session = Depends(get_db),
    user: User = Depends(require_roles(*STAFF)),
):
    """Sinh tự động mã cá biệt chuẩn `DAU-<NGANH>-<KE>-<STT>` (không trùng) và Ký hiệu xếp giá DDC."""
    cat = db.get(Category, category_id) if category_id else None
    sh = db.get(Shelf, shelf_id) if shelf_id else None
    barcodes = book_codes.generate_next_barcodes(db, cat.name if cat else "", sh.code if sh else "", copies)
    call_no = book_codes.build_call_number(cat.name if cat else "", author, year, title)
    return {"barcodes": barcodes, "callNumber": call_no}


@router.post("/books", status_code=201)
async def publish_book(
    title: str = Form(...),
    author: str = Form(""),
    isbn: str = Form(""),
    call_number: str = Form(""),
    year: int | None = Form(None),
    summary: str = Form(""),
    category_id: int | None = Form(None),
    shelf_id: int | None = Form(None),
    price: int = Form(0),
    digital_price: int = Form(0),
    access_level: str = Form(""),
    barcodes: str = Form(""),
    file: UploadFile | None = File(None),
    cover: UploadFile | None = File(None),
    db: Session = Depends(get_db),
    user: User = Depends(require_roles(*STAFF)),
):
    title = title.strip()
    if not title:
        raise HTTPException(400, "Vui lòng nhập nhan đề.")
    codes = _parse_barcodes(barcodes)
    has_file = file is not None and bool(file.filename)
    if not codes and not has_file:
        raise HTTPException(400, "Cần có ít nhất bản giấy (mã cá biệt) hoặc tệp tài liệu số.")
    if codes:
        if not shelf_id or not db.get(Shelf, shelf_id):
            raise HTTPException(400, "Sách giấy cần chọn vị trí kệ. Hãy tạo kệ trong Admin > Kệ sách nếu chưa có.")
        if price <= 0:
            raise HTTPException(400, "Sách giấy cần nhập giá bìa hợp lệ.")
        existing = db.scalars(select(BookCopy.barcode).where(BookCopy.barcode.in_(codes))).all()
        if existing:
            raise HTTPException(400, f'Mã cá biệt "{existing[0]}" đã tồn tại trong hệ thống.')
    if has_file and access_level not in ACCESS_LEVELS:
        raise HTTPException(400, "Tài liệu số cần chọn 1 trong 3 cấp độ truy cập (Công khai nội bộ / Hạn chế / Nội bộ tại chỗ).")
    if category_id and not db.get(Category, category_id):
        raise HTTPException(400, "Chuyên ngành không hợp lệ.")

    file_path = file_name = cover_path = None
    file_blob = cover_blob = None
    text = ""
    saved: list[Path] = []
    try:
        if has_file:
            ext = Path(file.filename).suffix.lower()
            if ext not in DOC_EXT:
                raise HTTPException(400, "Tài liệu số chỉ hỗ trợ PDF hoặc Word.")
            file_path = f"{uuid.uuid4().hex}{ext}"
            dest = config.DOCUMENTS_DIR / file_path
            saved.append(dest)
            size = await _save_upload(file, dest)
            if size <= 30 * 1024 * 1024:
                file_blob = dest.read_bytes()
            file_name = Path(file.filename).name
            try:
                text, _ = ai_extract.extract_text(dest, ext, [])
            except Exception:  # noqa: BLE001
                text = ""
            from .digital import calc_digital_price, estimate_page_count
            pages_cnt = estimate_page_count(dest, ext, text)
        else:
            pages_cnt = 0
        if cover is not None and cover.filename:
            cext = Path(cover.filename).suffix.lower()
            if cext not in ai_extract.IMAGE_EXT:
                raise HTTPException(400, "Ảnh bìa phải là JPG/PNG…")
            cover_path = f"{uuid.uuid4().hex}{cext}"
            cdest = config.COVERS_DIR / cover_path
            saved.append(cdest)
            csize = await _save_upload(cover, cdest)
            if csize <= 10 * 1024 * 1024:
                cover_blob = cdest.read_bytes()
        cat_obj = db.get(Category, category_id) if category_id else None
        final_call_no = call_number.strip()[:60] or book_codes.build_call_number(cat_obj.name if cat_obj else "", author, year, title)
        book = Book(
            title=title[:300],
            author=author.strip()[:250],
            isbn=isbn.strip()[:32],
            call_number=final_call_no,
            publish_year=year,
            summary=summary.strip(),
            category_id=category_id,
            shelf_id=shelf_id if codes else None,
            price=price if codes else 0,
            digital_price=(calc_digital_price(pages_cnt, digital_price) if (has_file and access_level == "restricted") else 0),
            page_count=pages_cnt,
            access_level=access_level if has_file else None,
            is_visible=True,
            approval_status="APPROVED",
            file_path=file_path,
            file_name=file_name,
            file_blob=file_blob,
            cover_path=cover_path,
            cover_blob=cover_blob,
            content_text=text[:200000],
        )
        book.copies = [BookCopy(barcode=c, status="AVAILABLE") for c in codes]
        db.add(book)
        db.flush()
        write_log(db, user, "PUBLISH_BOOK", f"TV-{book.id:04d}", f'Xuất bản "{book.title}" ({len(codes)} bản giấy)')
        db.commit()
    except Exception:
        for p in saved:
            p.unlink(missing_ok=True)
        raise
    db.refresh(book)
    return book_out(book, True)


class BookUpdate(BaseModel):
    title: str
    author: str = ""
    isbn: str | None = None
    callNumber: str | None = None
    year: int | None = None
    summary: str = ""
    categoryId: int | None = None
    shelfId: int | None = None
    price: int = 0
    digitalPrice: int | None = None
    access: str | None = None
    isVisible: bool | None = None


@router.put("/books/{book_id}")
def update_book(book_id: int, data: BookUpdate, db: Session = Depends(get_db), user: User = Depends(require_roles(*STAFF))):
    b = db.get(Book, book_id)
    if not b:
        raise HTTPException(404, "Không tìm thấy sách.")
    if not data.title.strip():
        raise HTTPException(400, "Nhan đề không được để trống.")
    if data.access is not None and data.access not in ACCESS_LEVELS:
        raise HTTPException(400, "Cấp độ truy cập không hợp lệ.")
    b.title, b.author, b.publish_year, b.summary = data.title.strip(), data.author.strip(), data.year, data.summary.strip()
    if data.isbn is not None:
        b.isbn = data.isbn.strip()[:32]
    if data.callNumber is not None:
        b.call_number = data.callNumber.strip()[:60]
    b.category_id = data.categoryId
    if b.copies or data.shelfId:
        b.shelf_id, b.price = data.shelfId, data.price
    if b.file_path and data.access:
        b.access_level = data.access
    if b.file_path and data.digitalPrice is not None:
        b.digital_price = max(0, int(data.digitalPrice))
    if data.isVisible is not None:
        b.is_visible = data.isVisible
    db.commit()
    db.refresh(b)
    return book_out(b, True)


@router.post("/books/{book_id}/toggle-visibility")
def toggle_visibility(book_id: int, db: Session = Depends(get_db), user: User = Depends(require_roles(*STAFF))):
    b = db.get(Book, book_id)
    if not b:
        raise HTTPException(404, "Không tìm thấy sách.")
    b.is_visible = not b.is_visible
    write_log(db, user, "TOGGLE_BOOK", f"TV-{b.id:04d}", f'{"Hiện" if b.is_visible else "Ẩn"} sách "{b.title}"')
    db.commit()
    return {"message": f'Đã {"hiển thị" if b.is_visible else "ẩn"} "{b.title}".', "isVisible": b.is_visible}


@router.delete("/books/{book_id}")
def delete_book(book_id: int, db: Session = Depends(get_db), user: User = Depends(require_roles(*STAFF))):
    b = db.get(Book, book_id)
    if not b:
        raise HTTPException(404, "Không tìm thấy sách.")
    active = db.scalar(
        select(BorrowRecord.id).where(BorrowRecord.book_id == book_id, BorrowRecord.status.in_(("BORROWED", "OVERDUE"))).limit(1)
    ) or db.scalar(select(Reservation.id).where(Reservation.book_id == book_id, Reservation.status == "ACTIVE").limit(1))
    if active:
        raise HTTPException(400, "Sách đang được mượn/giữ chỗ nên không thể xóa.")
    history = db.scalar(select(BorrowRecord.id).where(BorrowRecord.book_id == book_id).limit(1))
    if history:
        raise HTTPException(400, "Sách đã có lịch sử mượn trả nên không thể xóa; hãy dùng chức năng Ẩn tài liệu.")
    for res in db.scalars(select(Reservation).where(Reservation.book_id == book_id)).all():
        db.delete(res)
    for fav in db.scalars(select(Favorite).where(Favorite.book_id == book_id)).all():
        db.delete(fav)
    for p in (b.file_path and config.DOCUMENTS_DIR / b.file_path, b.cover_path and config.COVERS_DIR / b.cover_path):
        if p:
            Path(p).unlink(missing_ok=True)
    title = b.title
    db.delete(b)
    write_log(db, user, "DELETE_BOOK", f"TV-{book_id:04d}", f'Xóa sách "{title}"')
    db.commit()
    return {"message": "Đã xóa sách."}


class CopiesIn(BaseModel):
    barcodes: list[str]


@router.post("/books/{book_id}/copies", status_code=201)
def add_copies(book_id: int, data: CopiesIn, db: Session = Depends(get_db), user: User = Depends(require_roles(*STAFF))):
    b = db.get(Book, book_id)
    if not b:
        raise HTTPException(404, "Không tìm thấy sách.")
    codes = _parse_barcodes(",".join(data.barcodes))
    if not codes:
        raise HTTPException(400, "Vui lòng nhập mã cá biệt.")
    if not b.copies and not b.shelf_id:
        raise HTTPException(400, "Hãy gán vị trí kệ và giá bìa cho sách (nút Sửa) trước khi thêm bản giấy.")
    existing = db.scalars(select(BookCopy.barcode).where(BookCopy.barcode.in_(codes))).all()
    if existing:
        raise HTTPException(400, f'Mã cá biệt "{existing[0]}" đã tồn tại.')
    for c in codes:
        b.copies.append(BookCopy(barcode=c, status="AVAILABLE"))
    db.commit()
    db.refresh(b)
    return book_out(b, True)


class CopyStatusIn(BaseModel):
    status: str


@router.put("/copies/{copy_id}")
def set_copy_status(copy_id: int, data: CopyStatusIn, db: Session = Depends(get_db), user: User = Depends(require_roles(*STAFF))):
    c = db.get(BookCopy, copy_id)
    if not c:
        raise HTTPException(404, "Không tìm thấy bản sao.")
    if data.status not in ("AVAILABLE", "DAMAGED", "LOST", "MAINTENANCE", "WEEDED"):
        raise HTTPException(400, "Trạng thái không hợp lệ.")
    if c.status in ("RESERVED", "BORROWED"):
        raise HTTPException(400, "Bản sao đang được giữ chỗ/mượn, không thể đổi trạng thái.")
    c.status = data.status
    db.commit()
    return {"id": c.id, "barcode": c.barcode, "status": c.status}


@router.delete("/copies/{copy_id}")
def delete_copy(copy_id: int, db: Session = Depends(get_db), user: User = Depends(require_roles(*STAFF))):
    c = db.get(BookCopy, copy_id)
    if not c:
        raise HTTPException(404, "Không tìm thấy bản sao.")
    if c.status in ("RESERVED", "BORROWED"):
        raise HTTPException(400, "Bản sao đang được giữ chỗ/mượn, không thể xóa.")
    if db.scalar(select(BorrowRecord.id).where(BorrowRecord.copy_id == c.id).limit(1)) or db.scalar(
        select(Reservation.id).where(Reservation.copy_id == c.id).limit(1)
    ):
        raise HTTPException(400, "Bản sao đã có lịch sử mượn/giữ chỗ nên không thể xóa; hãy đổi trạng thái sang LOST.")
    db.delete(c)
    db.commit()
    return {"message": "Đã xóa bản sao."}


# ---------------------------------------------------------------- Độc giả đóng góp tài liệu số (báo cáo, đồ án tham khảo)
def _submission_out(b: Book, uploader: User | None) -> dict:
    d = book_out(b, staff=False)
    d["submitterName"] = uploader.full_name if uploader else "Độc giả"
    d["submitterCode"] = uploader.code if uploader else ""
    d["submitterType"] = uploader.user_type if uploader else "student"
    d["submitterClass"] = (uploader.class_name or "") if uploader else ""
    return d


@router.post("/books/submissions", status_code=201)
async def submit_digital_document(
    title: str = Form(...),
    author: str = Form(""),
    year: int | None = Form(None),
    summary: str = Form(""),
    category_id: int | None = Form(None),
    access_level: str = Form("internal"),  # internal (Lưu hành - chỉ xem không tải) | restricted (Hạn chế - 10 trang đầu) | public
    digital_price: int = Form(0),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Độc giả (Sinh viên / Giảng viên) đăng tải tài liệu số / báo cáo tham khảo để Thủ thư phê duyệt."""
    ensure_active(user)
    title = title.strip()
    if len(title) < 3:
        raise HTTPException(400, "Vui lòng nhập nhan đề tài liệu (ít nhất 3 ký tự).")
    if access_level not in ACCESS_LEVELS:
        access_level = "internal"
    ext = Path(file.filename or "").suffix.lower()
    if ext not in DOC_EXT:
        raise HTTPException(400, "Tài liệu số chỉ hỗ trợ định dạng PDF hoặc Word (.docx).")
    if category_id and not db.get(Category, category_id):
        category_id = None

    file_path = f"{uuid.uuid4().hex}{ext}"
    dest = config.DOCUMENTS_DIR / file_path
    file_blob = None
    text = ""
    try:
        size = await _save_upload(file, dest)
        if size <= 30 * 1024 * 1024:
            file_blob = dest.read_bytes()
        try:
            text, _ = ai_extract.extract_text(dest, ext, [])
        except Exception:  # noqa: BLE001
            text = ""
        from .digital import calc_digital_price, estimate_page_count
        pages_cnt = estimate_page_count(dest, ext, text)
        price_val = calc_digital_price(pages_cnt, max(0, int(digital_price or 0))) if access_level == "restricted" else 0
        book = Book(
            title=title[:300],
            author=(author.strip() or user.full_name)[:250],
            publish_year=year,
            summary=summary.strip(),
            category_id=category_id,
            shelf_id=None,
            price=0,
            digital_price=price_val,
            page_count=pages_cnt,
            access_level=access_level,
            is_visible=False,
            submitted_by_id=user.id,
            approval_status="PENDING",
            file_path=file_path,
            file_name=Path(file.filename or f"tailieu{ext}").name,
            file_blob=file_blob,
            content_text=text[:200000],
        )
        db.add(book)
        db.flush()
        write_log(db, user, "SUBMIT_DIGITAL", f"TV-{book.id:04d}", f'Độc giả gửi tài liệu số "{book.title}" chờ duyệt')
        db.commit()
    except Exception:
        dest.unlink(missing_ok=True)
        raise
    return {
        "id": book.id,
        "message": f'Đã gửi tài liệu "{book.title}" thành công! Vui lòng chờ Thủ thư phê duyệt (đủ 3 tài liệu được duyệt sẽ được tặng 5 lượt đọc tài liệu hạn chế).',
    }


@router.get("/books/submissions/mine")
def my_submissions(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = db.scalars(
        select(Book)
        .options(selectinload(Book.copies), joinedload(Book.shelf))
        .where(Book.submitted_by_id == user.id)
        .order_by(Book.id.desc())
    ).unique().all()
    approved = int(user.approved_uploads_count or 0)
    return {
        "approvedUploadsCount": approved,
        "restrictedReadCredits": int(user.restricted_read_credits or 0),
        "nextRewardRemaining": 3 - (approved % 3),
        "items": [_submission_out(b, user) for b in rows],
    }


@router.get("/books/submissions/pending")
def list_pending_submissions(db: Session = Depends(get_db), staff: User = Depends(require_roles(*STAFF))):
    rows = db.scalars(
        select(Book)
        .options(selectinload(Book.copies), joinedload(Book.shelf))
        .where(Book.submitted_by_id.is_not(None))
        .order_by(Book.id.desc())
    ).unique().all()
    uids = {b.submitted_by_id for b in rows if b.submitted_by_id}
    users_map = {u.id: u for u in db.scalars(select(User).where(User.id.in_(uids))).all()} if uids else {}
    return [_submission_out(b, users_map.get(b.submitted_by_id)) for b in rows]


class SubmissionReviewIn(BaseModel):
    action: Literal["APPROVE", "REJECT"]
    accessLevel: Literal["public", "restricted", "internal"] | None = None
    digitalPrice: int | None = None
    note: str = ""


@router.post("/books/submissions/{book_id}/review")
def review_submission(
    book_id: int,
    data: SubmissionReviewIn,
    db: Session = Depends(get_db),
    staff: User = Depends(require_roles(*STAFF)),
):
    """Thủ thư / Admin phê duyệt hoặc từ chối tài liệu số do độc giả đóng góp (duyệt đủ 3 bài → tặng 5 lượt đọc hạn chế)."""
    b = db.get(Book, book_id)
    if not b or not b.submitted_by_id:
        raise HTTPException(404, "Không tìm thấy tài liệu đóng góp.")
    if b.approval_status == "APPROVED" and data.action == "APPROVE":
        raise HTTPException(400, "Tài liệu này đã được phê duyệt trước đó.")

    uploader = db.get(User, b.submitted_by_id)
    if data.action == "APPROVE":
        b.approval_status = "APPROVED"
        b.is_visible = True
        if data.accessLevel:
            b.access_level = data.accessLevel
        if data.digitalPrice is not None:
            b.digital_price = max(0, int(data.digitalPrice))
        elif b.access_level == "restricted" and not b.digital_price:
            b.digital_price = 20000

        reward_msg = ""
        if uploader:
            uploader.approved_uploads_count = int(uploader.approved_uploads_count or 0) + 1
            cnt = uploader.approved_uploads_count
            if cnt % 3 == 0:
                uploader.restricted_read_credits = int(uploader.restricted_read_credits or 0) + 5
                reward_msg = " Độc giả đạt mốc 3 bài duyệt và đã được cộng +5 lượt đọc tài liệu hạn chế!"
                push_notification(
                    db,
                    uploader.id,
                    "Tặng 5 lượt đọc tài liệu hạn chế!",
                    f'Chúc mừng! Tài liệu "{b.title}" đã được duyệt (tổng {cnt} tài liệu được duyệt). Bạn vừa được tặng +5 lượt đọc tài liệu Hạn chế miễn phí!',
                    "SUCCESS",
                )
            else:
                rem = 3 - (cnt % 3)
                push_notification(
                    db,
                    uploader.id,
                    "Tài liệu đóng góp đã được phê duyệt",
                    f'Tài liệu "{b.title}" của bạn đã được Thủ thư phê duyệt và xuất bản. Cần thêm {rem} bài được duyệt để nhận 5 lượt đọc tài liệu hạn chế.',
                    "INFO",
                )
        write_log(db, staff, "APPROVE_SUBMISSION", f"TV-{b.id:04d}", f'Phê duyệt tài liệu đóng góp "{b.title}"')
        db.commit()
        return {"message": f'Đã phê duyệt & xuất bản "{b.title}".{reward_msg}'}

    b.approval_status = "REJECTED"
    b.is_visible = False
    if uploader:
        push_notification(
            db,
            uploader.id,
            "Tài liệu đóng góp chưa được phê duyệt",
            f'Tài liệu "{b.title}" chưa đạt yêu cầu xuất bản.' + (f" Lý do: {data.note.strip()}" if data.note.strip() else ""),
            "WARNING",
        )
    write_log(db, staff, "REJECT_SUBMISSION", f"TV-{b.id:04d}", f'Từ chối tài liệu đóng góp "{b.title}"')
    db.commit()
    return {"message": f'Đã từ chối tài liệu "{b.title}".'}
