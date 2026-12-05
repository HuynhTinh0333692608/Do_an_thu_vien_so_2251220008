"""Tìm kiếm: từ khóa (so khớp không dấu), ngữ nghĩa (TF-IDF + Cosine + Snippet) và gợi ý cá nhân hóa."""
import math
import re
import threading
import unicodedata
from collections import Counter

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from ..models import Book, BorrowRecord, Category, Favorite, SearchHistory

_TOKEN = re.compile(r"[a-z0-9]+")
_STOP = {
    "va", "la", "cua", "cho", "cac", "nhung", "mot", "co", "trong", "voi", "de", "duoc", "khi", "tu", "den",
    "nay", "do", "the", "nao", "gi", "se", "da", "dang", "cung", "nhu", "thi", "ma", "hay", "hoac", "nhung",
    "ve", "tren", "duoi", "sach", "tai", "lieu", "giup", "can", "muon", "tim", "cach",
    "the", "of", "and", "to", "in", "for", "is", "on", "with", "a", "an",
}


def fold(s: str) -> str:
    s = unicodedata.normalize("NFD", s or "")
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return s.replace("đ", "d").replace("Đ", "d").lower()


def tokenize(text: str) -> list[str]:
    words = [w for w in _TOKEN.findall(fold(text)) if w not in _STOP and (len(w) > 1 or w.isdigit())]
    bigrams = [f"{a}_{b}" for a, b in zip(words, words[1:])]
    return words + bigrams


def extract_snippet(book: Book, query: str, max_len: int = 190) -> str:
    """Trích đoạn ngữ cảnh (Snippet) chứa từ khóa liên quan nhất trong tóm tắt hoặc nội dung."""
    source = re.sub(r"\s+", " ", (book.summary or "") + " " + (book.content_text or "")[:6000]).strip()
    if not source:
        return ""
    q_words = [w for w in _TOKEN.findall(fold(query)) if w not in _STOP and len(w) > 1]
    folded = fold(source)
    best_pos = -1
    for w in q_words:
        pos = folded.find(w)
        if pos != -1:
            best_pos = pos
            break
    if best_pos == -1:
        return source[:max_len] + ("…" if len(source) > max_len else "")
    start = max(0, best_pos - 50)
    if start > 0:
        sp = source.find(" ", start)
        if 0 < sp - start < 20:
            start = sp + 1
    end = min(len(source), start + max_len)
    chunk = source[start:end].strip()
    return ("…" if start > 0 else "") + chunk + ("…" if end < len(source) else "")


def keyword_search(books: list[Book], query: str, category_names: dict[int, str]) -> list[tuple[int, None, str]]:
    tokens = _TOKEN.findall(fold(query))
    if not tokens:
        return []
    out = []
    for b in books:
        hay = fold(
            f"TV-{b.id:04d} {b.isbn or ''} {b.call_number or ''} {b.title} {b.author} {b.publish_year or ''} {category_names.get(b.category_id or 0, '')} "
            + " ".join(c.barcode for c in b.copies)
        )
        if all(t in hay for t in tokens):
            out.append((b.id, None, extract_snippet(b, query)))
    return out


_lock = threading.Lock()
_index: dict = {"sig": None, "idf": {}, "vecs": {}, "books": {}}


def _doc_text(b: Book, category_names: dict[int, str]) -> str:
    return " ".join(
        [
            (b.title + " ") * 3,
            (b.author + " ") * 1,
            category_names.get(b.category_id or 0, ""),
            (b.summary + " ") * 2,
            (b.content_text or "")[:30000],
        ]
    )


def _build(books: list[Book], category_names: dict[int, str]) -> None:
    docs = {b.id: Counter(tokenize(_doc_text(b, category_names))) for b in books}
    n = max(1, len(docs))
    df: Counter = Counter()
    for tf in docs.values():
        df.update(tf.keys())
    idf = {t: math.log((1 + n) / (1 + c)) + 1 for t, c in df.items()}
    vecs = {}
    for bid, tf in docs.items():
        w = {t: (1 + math.log(c)) * idf[t] for t, c in tf.items()}
        norm = math.sqrt(sum(v * v for v in w.values())) or 1.0
        vecs[bid] = {t: v / norm for t, v in w.items()}
    _index.update(idf=idf, vecs=vecs, books={b.id: b for b in books})


def _ensure_index(db: Session):
    sig = db.execute(select(func.count(Book.id), func.max(Book.updated_at))).one()
    with _lock:
        if _index["sig"] != tuple(sig):
            books = db.scalars(select(Book).options(selectinload(Book.copies))).all()
            names = {c.id: c.name for c in db.scalars(select(Category)).all()}
            _build(books, names)
            _index["sig"] = tuple(sig)
        return _index["idf"], _index["vecs"], _index["books"]


def semantic_search(
    db: Session, query: str, min_score: float, limit: int = 12, include_hidden: bool = False
) -> list[tuple[int, float, str]]:
    idf, vecs, book_map = _ensure_index(db)
    q_tf = Counter(t for t in tokenize(query) if t in idf)
    if not q_tf:
        return []
    qw = {t: (1 + math.log(c)) * idf[t] for t, c in q_tf.items()}
    qn = math.sqrt(sum(v * v for v in qw.values())) or 1.0
    results = []
    for bid, vec in vecs.items():
        b = book_map.get(bid)
        if not b or (not include_hidden and not b.is_visible):
            continue
        score = sum(qw[t] * vec.get(t, 0.0) for t in qw) / qn
        if score >= min_score:
            results.append((bid, round(min(score, 0.99), 4), extract_snippet(b, query)))
    results.sort(key=lambda x: x[1], reverse=True)
    return results[:limit]


def recommend_books(db: Session, user_id: int, limit: int = 4) -> list[tuple[int, str]]:
    """Gợi ý học liệu cá nhân hóa dựa trên lịch sử tìm kiếm, sách yêu thích và sách đã mượn."""
    idf, vecs, book_map = _ensure_index(db)
    fav_ids = set(db.scalars(select(Favorite.book_id).where(Favorite.user_id == user_id)).all())
    borrowed_ids = set(db.scalars(select(BorrowRecord.book_id).where(BorrowRecord.user_id == user_id)).all())
    seen = fav_ids | borrowed_ids

    queries = db.scalars(
        select(SearchHistory.query).where(SearchHistory.user_id == user_id).order_by(SearchHistory.id.desc()).limit(10)
    ).all()
    preferred_cats = Counter(book_map[bid].category_id for bid in seen if bid in book_map and book_map[bid].category_id)
    query_tokens = Counter()
    for q in queries:
        query_tokens.update(t for t in tokenize(q) if t in idf)

    scored: list[tuple[float, int, str]] = []
    qw = {t: (1 + math.log(c)) * idf[t] for t, c in query_tokens.items()}
    qn = math.sqrt(sum(v * v for v in qw.values())) or 1.0

    for bid, b in book_map.items():
        if not b.is_visible or bid in seen:
            continue
        score = 0.0
        reason = "Tài liệu mới cập nhật"
        if qw and bid in vecs:
            s = sum(qw[t] * vecs[bid].get(t, 0.0) for t in qw) / qn
            if s > 0.02:
                score += s * 2.0
                reason = "Phù hợp lịch sử tra cứu của bạn"
        if b.category_id and preferred_cats.get(b.category_id):
            score += 0.5 + 0.15 * preferred_cats[b.category_id]
            if reason == "Tài liệu mới cập nhật":
                reason = "Cùng chuyên ngành bạn quan tâm"
        if score > 0:
            scored.append((score, bid, reason))

    scored.sort(key=lambda x: x[0], reverse=True)
    return [(bid, reason) for _, bid, reason in scored[:limit]]
