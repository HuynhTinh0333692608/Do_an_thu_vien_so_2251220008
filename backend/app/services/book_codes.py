"""Chuẩn hóa hệ thống mã sách thư viện đại học:
1. Ký hiệu xếp giá chuẩn Dewey (DDC Call Number): VD `006.3 NGU 2024`
2. Mã cá biệt tự động tăng (ĐKCB / Barcode): VD `DAU-CNTT-K01-0001`, không bao giờ trùng lặp.
"""
import re
import unicodedata

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import BookCopy


def _fold(text: str) -> str:
    s = unicodedata.normalize("NFD", text or "")
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return s.replace("đ", "d").replace("Đ", "d").lower()


def category_short_code(cat_name: str) -> str:
    f = _fold(cat_name)
    if "cong nghe thong tin" in f or "cntt" in f or "tin hoc" in f:
        return "CNTT"
    if "kinh te" in f or "quan tri" in f or "tai chinh" in f:
        return "KT"
    if "ngoai ngu" in f or "tieng anh" in f:
        return "NN"
    if "xa hoi" in f or "luat" in f:
        return "KHXH"
    if "tu nhien" in f or "toan" in f or "vat ly" in f:
        return "KHTN"
    if "kien truc" in f or "noi that" in f:
        return "KTR"
    if "xay dung" in f:
        return "XD"
    words = [w for w in re.findall(r"[a-z0-9]+", f) if w]
    if not words:
        return "TV"
    initials = "".join(w[0] for w in words).upper()
    return initials[:4] if len(initials) >= 2 else words[0][:4].upper()


def ddc_class(cat_name: str, title: str = "") -> str:
    """Ánh xạ tự động sang mã phân loại thập phân Dewey (DDC)."""
    hay = f"{_fold(cat_name)} {_fold(title)}"
    if any(k in hay for k in ("tri tue nhan tao", "hoc may", "machine learning", "deep learning", "thi giac", "llm", "nlp", " ai ")):
        return "006.3"
    if any(k in hay for k in ("co so du lieu", "database", "mysql", "sql", "postgresql", "mongodb")):
        return "005.74"
    if any(k in hay for k in ("lap trinh", "python", "java", "javascript", "react", "thuat toan", "giai thuat", "phan mem", "web", "code")):
        return "005.1"
    if any(k in hay for k in ("mang may tinh", "bao mat", "an toan thong tin", "network", "security", "cloud")):
        return "004.6"
    if any(k in hay for k in ("cong nghe thong tin", "cntt", "may tinh", "he dieu hanh")):
        return "004"
    if any(k in hay for k in ("kien truc", "quy hoach", "noi that", "do thi")):
        return "720"
    if any(k in hay for k in ("xay dung", "ket cau", "be tong")):
        return "624"
    if any(k in hay for k in ("kinh te", "tai chinh", "ke toan", "marketing", "quan tri", "kinh doanh")):
        return "330"
    if any(k in hay for k in ("ngoai ngu", "tieng anh", "ielts", "toeic", "english", "tieng nhat", "tieng han")):
        return "428"
    if any(k in hay for k in ("tu nhien", "toan hoc", "giai tich", "xac suat", "vat ly", "hoa hoc", "sinh hoc")):
        return "500"
    if any(k in hay for k in ("xa hoi", "luat", "triet hoc", "lich su", "tam ly", "giao duc")):
        return "300"
    return "001"


def cutter_code(author: str, title: str = "") -> str:
    """Lấy 3 ký tự đầu viết hoa không dấu của họ tác giả (hoặc từ đầu nhan đề) theo chuẩn Cutter."""
    clean = re.sub(r"^(pgs\.?\s*|gs\.?\s*|ts\.?\s*|ths\.?\s*|ks\.?\s*|cn\.?\s*)+", "", _fold(author).strip())
    words = [w for w in re.findall(r"[a-z]+", clean) if len(w) >= 2]
    if not words:
        words = [w for w in re.findall(r"[a-z]+", _fold(title)) if len(w) >= 2]
    if not words:
        return "DAU"
    return words[0][:3].upper()


def build_call_number(cat_name: str, author: str = "", year: int | None = None, title: str = "") -> str:
    ddc = ddc_class(cat_name, title)
    cut = cutter_code(author, title)
    return f"{ddc} {cut} {year}" if year else f"{ddc} {cut}"


def generate_next_barcodes(db: Session, category_name: str = "", shelf_code: str = "", count: int = 1) -> list[str]:
    """Sinh tự động `count` mã cá biệt (ĐKCB) duy nhất theo chuẩn `DAU-<NGANH>-<KE>-<STT>`."""
    cat_part = category_short_code(category_name)
    shelf_part = re.sub(r"[^A-Z0-9]", "", _fold(shelf_code).upper())[:8]
    prefix = f"DAU-{cat_part}-{shelf_part}" if shelf_part else f"DAU-{cat_part}"

    existing = db.scalars(select(BookCopy.barcode).where(BookCopy.barcode.like(f"{prefix}-%"))).all()
    max_seq = 0
    pat = re.compile(rf"^{re.escape(prefix)}-(\d+)$", re.IGNORECASE)
    for bc in existing:
        m = pat.match(bc.strip())
        if m:
            max_seq = max(max_seq, int(m.group(1)))

    n = max(1, min(int(count or 1), 500))
    return [f"{prefix}-{max_seq + i:04d}" for i in range(1, n + 1)]
