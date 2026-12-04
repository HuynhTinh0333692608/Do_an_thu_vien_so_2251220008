import tempfile
import time
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload, selectinload

from .. import config
from ..database import get_db
from ..deps import get_current_user, require_roles
from ..models import Book, BookCopy, BookReview, BorrowRecord, Category, Favorite, Holiday, Reservation, SearchHistory, Shelf, User
from ..services import ai_extract, groq_ai, search
from ..services.audit import write_log
from ..services.serializers import book_out, ms
from ..services.settings_service import get_settings

router = APIRouter(tags=["Sách & Tìm kiếm"])
STAFF = ("librarian", "admin")
DOC_EXT = {".pdf", ".docx", ".doc"}
ACCESS_LEVELS = ("public", "restricted", "internal")


def _load_books(db: Session, include_hidden: bool = False):
    q = select(Book).options(selectinload(Book.copies), joinedload(Book.shelf)).order_by(Book.id.desc())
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
                    notes.append("Đã nhận dạng ảnh bìa và phân tích nội dung bằng Groq Vision AI (Llama 4).")
            if not groq_data:
                try:
                    text, info = ai_extract.extract_text(path, ext, notes)
                except Exception as exc:  # noqa: BLE001
                    notes.append(f"Không trích xuất được nội dung tự động ({exc}). Bạn vẫn có thể nhập thông tin thủ công.")
                if ext in DOC_EXT and text and config.GROQ_API_KEY:
                    groq_data = groq_ai.analyze_document_text(text, file.filename or "", cat_names)
                    if groq_data:
                        notes.append("Đã phân tích & tóm tắt nội dung tệp bằng Groq AI (Llama 3.3 70B).")

    result = ai_extract.infer_metadata(text, info, file.filename or "", categories, shelves, cfg["confidenceThreshold"])

    if groq_data:
        g_title = str(groq_data.get("title") or "").strip()
        g_author = str(groq_data.get("author") or "").strip()
        g_summary = str(groq_data.get("summary") or "").strip()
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

    result.update(
        {
            "rawText": text[:1800],
            "textLength": len(text),
            "fileKind": "image" if ext in ai_extract.IMAGE_EXT else "document",
            "ocrAvailable": bool(config.GROQ_API_KEY) or ai_extract.ocr_available(),
            "aiEngine": "groq" if groq_data else "local",
            "notes": notes,
        }
    )
    return result


# ---------------------------------------------------------------- Xuất bản / quản lý sách
def _parse_barcodes(raw: str) -> list[str]:
    seen, out = set(), []
    for part in (raw or "").replace("\n", ",").split(","):
        code = part.strip()
        if code and code.lower() not in seen:
            seen.add(code.lower())
            out.append(code)
    return out


@router.post("/books", status_code=201)
async def publish_book(
    title: str = Form(...),
    author: str = Form(""),
    year: int | None = Form(None),
    summary: str = Form(""),
    category_id: int | None = Form(None),
    shelf_id: int | None = Form(None),
    price: int = Form(0),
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
        book = Book(
            title=title[:300],
            author=author.strip()[:250],
            publish_year=year,
            summary=summary.strip(),
            category_id=category_id,
            shelf_id=shelf_id if codes else None,
            price=price if codes else 0,
            access_level=access_level if has_file else None,
            is_visible=True,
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
    year: int | None = None
    summary: str = ""
    categoryId: int | None = None
    shelfId: int | None = None
    price: int = 0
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
    b.category_id = data.categoryId
    if b.copies or data.shelfId:
        b.shelf_id, b.price = data.shelfId, data.price
    if b.file_path and data.access:
        b.access_level = data.access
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
