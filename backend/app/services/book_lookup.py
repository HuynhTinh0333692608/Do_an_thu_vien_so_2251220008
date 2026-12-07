"""Tra cứu đối chiếu metadata & mô tả sách thật từ Google Books API, Open Library API và tìm link web đối chiếu."""
import logging
import os
import re
import unicodedata
from urllib.parse import quote_plus

import httpx

log = logging.getLogger("book_lookup")
GOOGLE_BOOKS_URL = "https://www.googleapis.com/books/v1/volumes"
OPEN_LIBRARY_URL = "https://openlibrary.org/search.json"


def _fold(text: str) -> str:
    s = unicodedata.normalize("NFD", text or "")
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return s.replace("đ", "d").replace("Đ", "d").lower()


def _tokens(text: str) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9]+", _fold(text)) if len(w) > 1}


def _extract_year(val: str | int | None) -> int | None:
    if val is None:
        return None
    m = re.search(r"\b(19\d{2}|20\d{2})\b", str(val))
    return int(m.group(1)) if m else None


def _score_match(query_title: str, query_author: str, cand_title: str, cand_author: str) -> float:
    qt = _tokens(query_title)
    ct = _tokens(cand_title)
    if not qt or not ct:
        return 0.0
    overlap = len(qt & ct) / max(1, min(len(qt), len(ct)))
    jaccard = len(qt & ct) / max(1, len(qt | ct))
    score = 0.65 * overlap + 0.35 * jaccard
    qa = _tokens(query_author)
    ca = _tokens(cand_author)
    if qa and ca and (qa & ca):
        score += 0.15
    return score


def _search_google_books(title: str, author: str = "") -> dict | None:
    q = f'intitle:"{title}"' if len(title) <= 60 else title
    if author:
        q = f"{q} {author}"
    try:
        with httpx.Client(timeout=6.0) as client:
            r = client.get(GOOGLE_BOOKS_URL, params={"q": q, "maxResults": 5, "printType": "books"})
            if r.status_code != 200:
                return None
            items = r.json().get("items") or []
            if not items and author:
                r = client.get(GOOGLE_BOOKS_URL, params={"q": title, "maxResults": 5, "printType": "books"})
                if r.status_code == 200:
                    items = r.json().get("items") or []
    except Exception as exc:  # noqa: BLE001
        log.warning("Google Books API không truy cập được: %s", exc)
        return None

    best: tuple[float, dict] | None = None
    for item in items:
        vi = item.get("volumeInfo") or {}
        c_title = str(vi.get("title") or "").strip()
        c_authors = ", ".join(vi.get("authors") or [])
        desc = re.sub(r"<[^>]+>", " ", str(vi.get("description") or "")).strip()
        desc = re.sub(r"\s+", " ", desc)
        sc = _score_match(title, author, c_title, c_authors)
        if desc:
            sc += 0.12
        if sc >= 0.45 and (best is None or sc > best[0]):
            isbns = vi.get("industryIdentifiers") or []
            isbn_val = ""
            for ident in isbns:
                if ident.get("type") == "ISBN_13" and ident.get("identifier"):
                    isbn_val = str(ident["identifier"]).strip()
                    break
            if not isbn_val and isbns:
                isbn_val = str(isbns[0].get("identifier") or "").strip()
            best = (
                sc,
                {
                    "source": "google_books",
                    "title": c_title,
                    "author": c_authors,
                    "isbn": isbn_val[:32],
                    "year": _extract_year(vi.get("publishedDate")),
                    "description": desc[:2500],
                    "infoLink": vi.get("infoLink") or "",
                },
            )
    return best[1] if best else None


def _search_open_library(title: str, author: str = "") -> dict | None:
    params = {"title": title, "limit": 4}
    if author:
        params["author"] = author
    try:
        with httpx.Client(timeout=5.0) as client:
            r = client.get(OPEN_LIBRARY_URL, params=params)
            if r.status_code != 200:
                return None
            docs = r.json().get("docs") or []
            best: tuple[float, dict] | None = None
            for d in docs:
                c_title = str(d.get("title") or "").strip()
                c_authors = ", ".join((d.get("author_name") or [])[:3])
                sc = _score_match(title, author, c_title, c_authors)
                if sc >= 0.48 and (best is None or sc > best[0]):
                    best = (sc, d)
            if not best:
                return None
            d = best[1]
            desc = ""
            key = d.get("key")
            if key:
                wr = client.get(f"https://openlibrary.org{key}.json")
                if wr.status_code == 200:
                    raw_desc = wr.json().get("description")
                    if isinstance(raw_desc, dict):
                        desc = str(raw_desc.get("value") or "")
                    elif isinstance(raw_desc, str):
                        desc = raw_desc
            desc = re.sub(r"\s+", " ", desc).strip()
            return {
                "source": "open_library",
                "title": str(d.get("title") or "").strip(),
                "author": ", ".join((d.get("author_name") or [])[:3]),
                "year": _extract_year(d.get("first_publish_year")),
                "description": desc[:2500],
                "infoLink": f"https://openlibrary.org{key}" if key else "",
            }
    except Exception as exc:  # noqa: BLE001
        log.warning("Open Library API không truy cập được: %s", exc)
        return None


def lookup_book_metadata(title: str, author: str = "") -> dict | None:
    """Ưu tiên Google Books API; nếu chưa có mô tả thì dự phòng Open Library API."""
    clean_title = (title or "").strip()
    if len(clean_title) < 3:
        return None
    gb = _search_google_books(clean_title, author)
    if gb and len(gb.get("description") or "") >= 35:
        return gb
    ol = _search_open_library(clean_title, author)
    if ol and len(ol.get("description") or "") >= 35:
        return ol
    return gb or ol


def lookup_by_isbn(raw_isbn: str) -> dict | None:
    """Tra cứu dữ liệu sách chính xác theo mã vạch ngang ISBN-10 / ISBN-13 (Open Library + Google Books)."""
    clean = re.sub(r"[^0-9Xx]", "", raw_isbn or "").upper()
    if len(clean) not in (10, 13):
        return None

    # 1. Open Library Books API (miễn phí, không cần API Key, ổn định)
    try:
        with httpx.Client(timeout=7.0, follow_redirects=True) as client:
            r = client.get(
                "https://openlibrary.org/api/books",
                params={"bibkeys": f"ISBN:{clean}", "format": "json", "jscmd": "data"},
            )
            if r.status_code == 200:
                payload = r.json().get(f"ISBN:{clean}")
                if payload and payload.get("title"):
                    authors = ", ".join(a.get("name", "") for a in (payload.get("authors") or []) if a.get("name"))
                    if not authors and payload.get("by_statement"):
                        authors = re.sub(r"^\s*by\s+", "", str(payload["by_statement"]), flags=re.I).strip(" .")
                    desc = ""
                    excerpts = payload.get("excerpts") or []
                    if excerpts and isinstance(excerpts[0], dict):
                        desc = str(excerpts[0].get("text") or "")
                    if not desc and payload.get("notes"):
                        desc = str(payload.get("notes") or "")
                    if not desc:
                        ed_r = client.get(f"https://openlibrary.org/isbn/{clean}.json")
                        if ed_r.status_code == 200:
                            ed = ed_r.json()
                            works = ed.get("works") or []
                            if works and isinstance(works[0], dict) and works[0].get("key"):
                                wr = client.get(f"https://openlibrary.org{works[0]['key']}.json")
                                if wr.status_code == 200:
                                    wd = wr.json().get("description")
                                    if isinstance(wd, dict):
                                        desc = str(wd.get("value") or "")
                                    elif isinstance(wd, str):
                                        desc = wd
                    desc = re.sub(r"\s+", " ", desc).strip()
                    cover = (payload.get("cover") or {}).get("large") or (payload.get("cover") or {}).get("medium") or ""
                    subjects = [s.get("name", "") for s in (payload.get("subjects") or [])[:5] if isinstance(s, dict) and s.get("name")]
                    if not desc and subjects:
                        desc = f"Chủ đề chính: {', '.join(subjects)}."
                    return {
                        "source": "open_library",
                        "title": str(payload.get("title") or "").strip(),
                        "author": authors,
                        "isbn": clean,
                        "year": _extract_year(payload.get("publish_date")),
                        "pageCount": int(payload.get("number_of_pages") or 0),
                        "description": desc[:2500],
                        "coverUrl": cover,
                        "infoLink": payload.get("url") or f"https://openlibrary.org/isbn/{clean}",
                    }
    except Exception as exc:  # noqa: BLE001
        log.warning("Open Library ISBN lookup lỗi: %s", exc)

    # 2. Google Books API (dự phòng hoặc khi có API Key)
    try:
        params = {"q": f"isbn:{clean}", "maxResults": 3}
        gb_key = os.getenv("GOOGLE_BOOKS_API_KEY", "").strip()
        if gb_key:
            params["key"] = gb_key
        with httpx.Client(timeout=6.0) as client:
            r = client.get(GOOGLE_BOOKS_URL, params=params)
            if r.status_code == 200:
                items = r.json().get("items") or []
                if items:
                    vi = items[0].get("volumeInfo") or {}
                    desc = re.sub(r"<[^>]+>", " ", str(vi.get("description") or "")).strip()
                    desc = re.sub(r"\s+", " ", desc)
                    imgs = vi.get("imageLinks") or {}
                    return {
                        "source": "google_books",
                        "title": str(vi.get("title") or "").strip(),
                        "author": ", ".join(vi.get("authors") or []),
                        "isbn": clean,
                        "year": _extract_year(vi.get("publishedDate")),
                        "pageCount": int(vi.get("pageCount") or 0),
                        "description": desc[:2500],
                        "coverUrl": str(imgs.get("thumbnail") or imgs.get("smallThumbnail") or "").replace("http://", "https://"),
                        "infoLink": vi.get("infoLink") or "",
                    }
    except Exception as exc:  # noqa: BLE001
        log.warning("Google Books ISBN lookup lỗi: %s", exc)

    return None


def find_reference_links(title: str = "", author: str = "", isbn: str = "", direct_url: str = "", direct_source: str = "") -> list[dict]:
    """Tạo danh sách link web đối chiếu thực tế (Wikipedia, Open Library, Google, Google Books, Fahasa, Goodreads)
    để Thủ thư bấm mở đọc nội dung thật và kiểm chứng phần AI tóm tắt trước khi duyệt xuất bản."""
    clean_title = (title or "").strip()
    clean_author = (author or "").strip()
    clean_isbn = re.sub(r"[^0-9Xx]", "", isbn or "").upper()
    links: list[dict] = []
    seen_urls: set[str] = set()

    def _add(label: str, url: str, badge: str, desc: str):
        if not url or url in seen_urls:
            return
        seen_urls.add(url)
        links.append({"label": label, "url": url, "badge": badge, "desc": desc})

    # 1. Link trực tiếp đã khớp từ Open Library / Google Books (nếu có)
    if direct_url:
        src_name = "Google Books" if direct_source == "google_books" else "Open Library"
        _add(f"Trang sách gốc trên {src_name}", direct_url, "Khớp trực tiếp", "Mở trực tiếp biểu ghi sách thật đã đối chiếu")

    # 2. Tra cứu bài viết Wikipedia (Việt + Anh) theo nhan đề sách (API miễn phí, không cần Key)
    if len(clean_title) >= 3:
        for lang, lang_label in (("vi", "Wikipedia Tiếng Việt"), ("en", "Wikipedia Tiếng Anh")):
            try:
                with httpx.Client(timeout=3.5) as client:
                    r = client.get(
                        f"https://{lang}.wikipedia.org/w/api.php",
                        params={"action": "opensearch", "search": clean_title, "limit": 2, "namespace": 0, "format": "json"},
                        headers={"User-Agent": "DAU-Library-AI/1.0"},
                    )
                    if r.status_code == 200:
                        arr = r.json()
                        if isinstance(arr, list) and len(arr) >= 4 and arr[1] and arr[3]:
                            _add(f"{lang_label}: {arr[1][0]}", arr[3][0], "Wikipedia", "Đọc bài viết bách khoa liên quan tới cuốn sách")
            except Exception:  # noqa: BLE001
                pass

    # 3. Các link tra cứu Google & nhà sách điền sẵn nhan đề / tác giả / ISBN
    q_full = " ".join(x for x in [clean_title, clean_author] if x).strip() or clean_isbn
    if q_full:
        _add(
            f'Google: "{clean_title or clean_isbn}" (giới thiệu & tóm tắt)',
            f"https://www.google.com/search?q={quote_plus(q_full + ' giới thiệu tóm tắt sách')}",
            "Google Search",
            "Tìm bài viết, mục lục và review sách trên Google",
        )
        _add(
            "Google Books (Xem thông tin & trích đoạn)",
            f"https://www.google.com/search?tbm=bks&q={quote_plus(q_full)}",
            "Google Books",
            "Đối chiếu NXB, tác giả, năm xuất bản và mô tả sách",
        )
        _add(
            "Nhà sách Fahasa (Sách tiếng Việt & giá bìa)",
            f"https://www.fahasa.com/searchengine?q={quote_plus(clean_title or clean_isbn)}",
            "Fahasa VN",
            "Kiểm tra tóm tắt tiếng Việt, nhà xuất bản và giá bìa tại Việt Nam",
        )
        _add(
            "Goodreads (Tóm tắt & Đánh giá độc giả)",
            f"https://www.goodreads.com/search?q={quote_plus(clean_isbn or q_full)}",
            "Goodreads",
            "Xem mô tả gốc và đánh giá cộng đồng độc giả",
        )
    if clean_isbn and not any("openlibrary.org" in x["url"] for x in links):
        _add(
            f"Open Library (ISBN {clean_isbn})",
            f"https://openlibrary.org/isbn/{clean_isbn}",
            "Open Library",
            "Xem hồ sơ xuất bản quốc tế theo mã ISBN",
        )

    return links
