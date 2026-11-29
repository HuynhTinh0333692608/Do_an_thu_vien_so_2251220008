"""Ingestion & OCR + Metadata Extraction & Classification (tầng AI Pipeline).

- PDF  : PyMuPDF (văn bản + cỡ chữ để đoán nhan đề)
- Word : python-docx (.docx)
- Ảnh  : Tesseract OCR qua pytesseract (nếu máy đã cài Tesseract)
Việc trích xuất metadata dựa trên luật/heuristic; mỗi trường kèm độ tin cậy để thủ thư đối chiếu.
"""
import re
from datetime import datetime
from pathlib import Path

from .search import fold

IMAGE_EXT = {".png", ".jpg", ".jpeg", ".bmp", ".tif", ".tiff", ".webp"}
DOC_EXT = {".pdf", ".docx", ".doc"}

CATEGORY_KEYWORDS = {
    "cong nghe thong tin": [
        "thuat toan", "lap trinh", "du lieu", "phan mem", "may tinh", "mang may tinh", "python", "java",
        "tri tue nhan tao", "hoc may", "hoc sau", "co so du lieu", "he thong thong tin", "bao mat", "algorithm",
        "software", "database", "network", "machine learning", "programming", "neural",
    ],
    "kinh te": [
        "kinh te", "thi truong", "marketing", "tai chinh", "ke toan", "doanh nghiep", "quan tri", "ngan hang",
        "cung cau", "thuong mai", "economics", "finance", "management", "accounting",
    ],
    "ngoai ngu": [
        "tieng anh", "ielts", "toeic", "ngu phap", "tu vung", "english", "grammar", "vocabulary", "tieng nhat",
        "tieng han", "tieng trung", "toefl",
    ],
    "khoa hoc xa hoi": [
        "lich su", "van hoa", "xa hoi", "triet hoc", "chinh tri", "phap luat", "giao duc", "tam ly", "dia ly",
        "van hoc", "van minh", "history", "culture", "society",
    ],
    "khoa hoc tu nhien": [
        "toan hoc", "vat ly", "hoa hoc", "sinh hoc", "xac suat", "thong ke", "giai tich", "dai so", "calculus",
        "physics", "chemistry", "biology", "mathematics", "statistics",
    ],
}


def _tesseract_langs() -> str:
    try:
        import pytesseract

        langs = set(pytesseract.get_languages(config=""))
        wanted = [l for l in ("vie", "eng") if l in langs]
        return "+".join(wanted) or "eng"
    except Exception:  # noqa: BLE001
        return "eng"


def ocr_available() -> bool:
    try:
        import pytesseract

        pytesseract.get_tesseract_version()
        return True
    except Exception:  # noqa: BLE001
        return False


def extract_text(path: Path, ext: str, notes: list[str]) -> tuple[str, dict]:
    """Trả về (văn bản thô, thông tin metadata có sẵn trong tệp)."""
    info: dict = {}
    if ext == ".pdf":
        import pymupdf as fitz

        doc = fitz.open(path)
        meta = doc.metadata or {}
        info["title"] = (meta.get("title") or "").strip()
        info["author"] = (meta.get("author") or "").strip()
        m = re.search(r"(19|20)\d{2}", meta.get("creationDate") or "")
        info["year"] = int(m.group(0)) if m else None
        texts = []
        for i, page in enumerate(doc):
            if i >= 30:
                break
            texts.append(page.get_text())
        # đoán nhan đề theo cỡ chữ lớn nhất của trang đầu
        if len(doc):
            try:
                spans = []
                for block in doc[0].get_text("dict").get("blocks", []):
                    for line in block.get("lines", []):
                        txt = " ".join(s["text"].strip() for s in line["spans"] if s["text"].strip())
                        if txt:
                            spans.append((max(s["size"] for s in line["spans"]), txt))
                if spans:
                    top = max(s for s, _ in spans)
                    big = [t for s, t in spans if s >= top - 0.6][:3]
                    info["big_title"] = " ".join(big)[:250]
            except Exception:  # noqa: BLE001
                pass
        text = "\n".join(texts).strip()
        if not text:
            notes.append("PDF không có lớp văn bản (có thể là bản scan) – cần OCR từng trang.")
            try:
                if ocr_available() and len(doc):
                    import io

                    import pytesseract
                    from PIL import Image

                    ocr_pages = []
                    for i in range(min(len(doc), 3)):
                        pix = doc[i].get_pixmap(dpi=150)
                        img = Image.open(io.BytesIO(pix.tobytes("png")))
                        ocr_pages.append(pytesseract.image_to_string(img, lang=_tesseract_langs()))
                    text = "\n".join(ocr_pages).strip()
                    if text:
                        notes.append("Đã dùng OCR cho 3 trang đầu của bản scan.")
            except Exception:  # noqa: BLE001
                pass
        doc.close()
        return text, info
    if ext == ".docx":
        import docx

        d = docx.Document(str(path))
        cp = d.core_properties
        info["title"] = (cp.title or "").strip()
        info["author"] = (cp.author or "").strip()
        info["year"] = cp.created.year if cp.created else None
        return "\n".join(p.text for p in d.paragraphs if p.text.strip()), info
    if ext == ".doc":
        notes.append("Định dạng .doc cũ chưa được hỗ trợ đọc nội dung – hãy lưu lại thành .docx hoặc PDF.")
        return "", info
    if ext in IMAGE_EXT:
        if not ocr_available():
            notes.append("Máy chủ chưa cài Tesseract OCR nên không đọc được chữ trên ảnh – hãy nhập metadata thủ công.")
            return "", info
        import pytesseract
        from PIL import Image

        lang = _tesseract_langs()
        if "vie" not in lang:
            notes.append("Tesseract chưa có gói ngôn ngữ tiếng Việt (vie) – kết quả OCR tiếng Việt có thể sai dấu.")
        return pytesseract.image_to_string(Image.open(path), lang=lang).strip(), info
    notes.append("Định dạng tệp không được hỗ trợ.")
    return "", info


def _first_pages_text(text: str, n: int = 4000) -> str:
    return text[:n]


def infer_metadata(text: str, info: dict, filename: str, categories: list, shelves: list, threshold: float) -> dict:
    notes_conf = {}
    head = _first_pages_text(text)
    lines = [l.strip() for l in head.splitlines() if l.strip()]

    # --- Nhan đề ---
    title, t_conf = "", 0.0
    if info.get("title") and len(info["title"]) > 3:
        title, t_conf = info["title"], 0.95
    elif info.get("big_title"):
        title, t_conf = info["big_title"], 0.8
    elif lines:
        title, t_conf = lines[0][:250], 0.55
    else:
        title, t_conf = Path(filename).stem.replace("_", " ").replace("-", " "), 0.3

    # --- Tác giả ---
    author, a_conf = "", 0.0
    if info.get("author"):
        author, a_conf = info["author"], 0.9
    else:
        m = re.search(
            r"(?im)^\s*(?:tác giả|tac gia|author|by|biên soạn|chủ biên)\s*[:\-]\s*(.+)$", head
        )
        if m:
            author, a_conf = m.group(1).strip()[:200], 0.8

    # --- Năm xuất bản ---
    year, y_conf = None, 0.0
    this_year = datetime.now().year
    years = [int(y) for y in re.findall(r"\b(19[5-9]\d|20[0-4]\d)\b", head) if int(y) <= this_year + 1]
    if years:
        year, y_conf = max(set(years), key=lambda v: (years.count(v), v)), 0.75
    elif info.get("year"):
        year, y_conf = info["year"], 0.5

    # --- Tóm tắt (trích câu đầu có nghĩa) ---
    body = re.sub(r"\s+", " ", text[len(title) :] if text.startswith(title) else text)
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", body) if 50 <= len(s.strip()) <= 400]
    summary = " ".join(sentences[:3])[:600]
    s_conf = 0.7 if summary else 0.0

    # --- Phân loại chuyên ngành ---
    folded = fold(f"{title} {text[:20000]}")
    best, best_score = None, 0
    for cat in categories:
        key = fold(cat.name)
        kws = CATEGORY_KEYWORDS.get(key) or [w for w in key.split() if len(w) > 2]
        score = sum(min(folded.count(k), 5) for k in kws)
        if score > best_score:
            best, best_score = cat, score
    if best:
        c_conf = min(0.95, 0.45 + 0.05 * best_score)
    else:
        best = categories[0] if categories else None
        c_conf = 0.2
    shelf = next((s for s in shelves if best and s.category_id == best.id), None)

    return {
        "title": title,
        "author": author,
        "year": year,
        "summary": summary,
        "categoryId": best.id if best else None,
        "shelfId": shelf.id if shelf else None,
        "confidence": {
            "title": round(t_conf, 2),
            "author": round(a_conf, 2),
            "year": round(y_conf, 2),
            "summary": round(s_conf, 2),
            "category": round(c_conf, 2),
        },
    }

