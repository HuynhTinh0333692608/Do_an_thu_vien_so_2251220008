"""Tích hợp Groq AI (Vision đọc bìa sách chuẩn xác + LLM phân tích/tóm tắt PDF, Word & Hỏi đáp RAG)."""
import base64
import io
import json
import logging
import re
from pathlib import Path

import httpx

from .. import config

log = logging.getLogger("groq_ai")
GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"


def _parse_json_block(text: str) -> dict | None:
    if not text:
        return None
    s = text.strip()
    m = re.search(r"\{[\s\S]*\}", s)
    if not m:
        return None
    try:
        return json.loads(m.group(0))
    except Exception:  # noqa: BLE001
        return None


def _image_to_data_uri(path: Path) -> str:
    """Thu nhỏ ảnh vừa phải (tối đa 1280px) để gửi Groq Vision nhanh và tiết kiệm băng thông."""
    try:
        from PIL import Image

        with Image.open(path) as img:
            img = img.convert("RGB")
            img.thumbnail((1280, 1280))
            buf = io.BytesIO()
            img.save(buf, format="JPEG", quality=88)
            b64 = base64.b64encode(buf.getvalue()).decode("ascii")
            return f"data:image/jpeg;base64,{b64}"
    except Exception:  # noqa: BLE001
        raw = path.read_bytes()
        ext = path.suffix.lower().lstrip(".") or "jpeg"
        mime = "jpeg" if ext == "jpg" else ext
        b64 = base64.b64encode(raw).decode("ascii")
        return f"data:image/{mime};base64,{b64}"


def analyze_book_cover_image(image_path: Path, category_names: list[str]) -> dict | None:
    """Dùng Groq Vision (Llama 4 Scout) đọc ảnh bìa sách và trả về JSON metadata chuẩn xác."""
    if not config.GROQ_API_KEY:
        return None
    cats = ", ".join(category_names) if category_names else "Công nghệ thông tin, Kinh tế, Ngoại ngữ, Khoa học xã hội, Khoa học tự nhiên"
    prompt = (
        "Bạn là chuyên gia biên mục thư viện đại học. Hãy quan sát kỹ ảnh bìa cuốn sách này và trích xuất thông tin thật chính xác.\n"
        f"Danh sách chuyên ngành hiện có của thư viện: [{cats}].\n"
        "Trả về DUY NHẤT một đối tượng JSON hợp lệ (không thêm giải thích ngoài JSON) với các trường:\n"
        "{\n"
        '  "title": "Tên đầy đủ của cuốn sách (đọc chính xác tiếng Việt có dấu hoặc tiếng Anh trên bìa)",\n'
        '  "author": "Tên tác giả (nếu có trên bìa hoặc bạn biết chắc chắn về cuốn sách này, nếu không rõ để chuỗi rỗng)",\n'
        '  "isbn": "Mã ISBN (10 hoặc 13 số nếu in trên bìa, không rõ để chuỗi rỗng)",\n'
        '  "year": 2022 hoặc null nếu không xác định được năm xuất bản,\n'
        '  "summary": "Tóm tắt nội dung chính của cuốn sách khoảng 3-4 câu bằng tiếng Việt rõ ràng, mạch lạc, phù hợp mô tả trên thư viện đại học.",\n'
        '  "category": "Chọn đúng 1 tên chuyên ngành phù hợp nhất từ danh sách trên",\n'
        '  "raw_text": "Toàn bộ chữ bạn đọc được trên bìa sách"\n'
        "}"
    )
    payload = {
        "model": config.GROQ_VISION_MODEL,
        "temperature": 0.1,
        "max_tokens": 900,
        "messages": [
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": prompt},
                    {"type": "image_url", "image_url": {"url": _image_to_data_uri(image_path)}},
                ],
            }
        ],
    }
    try:
        with httpx.Client(timeout=30.0) as client:
            r = client.post(
                GROQ_URL,
                headers={"Authorization": f"Bearer {config.GROQ_API_KEY}", "Content-Type": "application/json"},
                json=payload,
            )
            r.raise_for_status()
            content = r.json()["choices"][0]["message"]["content"]
            return _parse_json_block(content)
    except Exception as exc:  # noqa: BLE001
        log.warning("Groq Vision lỗi: %s", exc)
        return None


def analyze_document_text(text: str, filename: str, category_names: list[str]) -> dict | None:
    """Dùng Groq LLM (Llama 3.3 70B) phân tích nội dung file PDF / Word và trích xuất metadata + tóm tắt chuẩn xác."""
    if not config.GROQ_API_KEY or not text.strip():
        return None
    cats = ", ".join(category_names) if category_names else "Công nghệ thông tin, Kinh tế, Ngoại ngữ, Khoa học xã hội, Khoa học tự nhiên"
    excerpt = text.strip()[:9000]
    prompt = (
        "Bạn là chuyên gia biên mục thư viện số đại học. Dưới đây là tên tệp và phần đầu nội dung trích xuất từ tài liệu PDF/Word.\n"
        f"Tên tệp: {filename}\n"
        f"Danh sách chuyên ngành của thư viện: [{cats}].\n"
        "Hãy phân tích và trả về DUY NHẤT một JSON hợp lệ với cấu trúc:\n"
        "{\n"
        '  "title": "Nhan đề chính xác của tài liệu/giáo trình/đồ án",\n'
        '  "author": "Tên tác giả hoặc sinh viên/giảng viên biên soạn (nếu có, không có để chuỗi rỗng)",\n'
        '  "year": 2024 hoặc null,\n'
        '  "summary": "Tóm tắt nội dung cốt lõi của tài liệu trong 3-4 câu tiếng Việt mạch lạc, học thuật.",\n'
        '  "category": "Chọn đúng 1 tên chuyên ngành phù hợp nhất trong danh sách trên"\n'
        "}\n\n"
        f"NỘI DUNG TÀI LIỆU:\n{excerpt}"
    )
    payload = {
        "model": config.GROQ_TEXT_MODEL,
        "temperature": 0.1,
        "max_tokens": 800,
        "response_format": {"type": "json_object"},
        "messages": [{"role": "user", "content": prompt}],
    }
    try:
        with httpx.Client(timeout=25.0) as client:
            r = client.post(
                GROQ_URL,
                headers={"Authorization": f"Bearer {config.GROQ_API_KEY}", "Content-Type": "application/json"},
                json=payload,
            )
            r.raise_for_status()
            content = r.json()["choices"][0]["message"]["content"]
            return _parse_json_block(content)
    except Exception as exc:  # noqa: BLE001
        log.warning("Groq LLM lỗi: %s", exc)
        return None


def chat_with_document(title: str, excerpts: list[dict], question: str) -> str | None:
    """Dùng Groq LLM trả lời câu hỏi dựa trên các đoạn văn (RAG) đã trích xuất từ tài liệu."""
    if not config.GROQ_API_KEY or not excerpts:
        return None
    ctx = "\n\n".join(f"[Trang {c['page']}]: {c['excerpt']}" for c in excerpts[:4])
    prompt = (
        f'Bạn là trợ lý học tập AI của thư viện đại học. Chỉ dựa vào các đoạn trích từ tài liệu "{title}" dưới đây để trả lời ngắn gọn, chính xác bằng tiếng Việt (nhớ ghi rõ số trang nếu có).\n\n'
        f"TRÍCH ĐOẠN TÀI LIỆU:\n{ctx}\n\n"
        f"CÂU HỎI CỦA ĐỘC GIẢ: {question}"
    )
    payload = {
        "model": config.GROQ_TEXT_MODEL,
        "temperature": 0.2,
        "max_tokens": 500,
        "messages": [{"role": "user", "content": prompt}],
    }
    try:
        with httpx.Client(timeout=20.0) as client:
            r = client.post(
                GROQ_URL,
                headers={"Authorization": f"Bearer {config.GROQ_API_KEY}", "Content-Type": "application/json"},
                json=payload,
            )
            r.raise_for_status()
            return (r.json()["choices"][0]["message"]["content"] or "").strip() or None
    except Exception as exc:  # noqa: BLE001
        log.warning("Groq Chat RAG lỗi: %s", exc)
        return None


def summarize_grounded_description(title: str, author: str, description: str) -> str | None:
    """Biên tập/dịch đoạn mô tả sách thật từ Google Books / Open Library thành 3–4 câu tóm tắt tiếng Việt."""
    if not config.GROQ_API_KEY or not description:
        return None
    prompt = (
        f'Dựa hoàn toàn vào thông tin mô tả gốc bên dưới của cuốn sách "{title}"'
        + (f' (tác giả: {author})' if author else "")
        + ", hãy viết lại thành đoạn tóm tắt nội dung dài 3–4 câu bằng tiếng Việt mạch lạc, chuẩn học thuật thư viện. "
        "KHÔNG bịa thêm thông tin ngoài mô tả gốc. Chỉ trả về đoạn văn tóm tắt.\n\n"
        f"MÔ TẢ GỐC:\n{description[:2200]}"
    )
    payload = {
        "model": config.GROQ_TEXT_MODEL,
        "temperature": 0.15,
        "max_tokens": 350,
        "messages": [{"role": "user", "content": prompt}],
    }
    try:
        with httpx.Client(timeout=15.0) as client:
            r = client.post(
                GROQ_URL,
                headers={"Authorization": f"Bearer {config.GROQ_API_KEY}", "Content-Type": "application/json"},
                json=payload,
            )
            r.raise_for_status()
            return (r.json()["choices"][0]["message"]["content"] or "").strip() or None
    except Exception as exc:  # noqa: BLE001
        log.warning("Groq biên tập mô tả lỗi: %s", exc)
        return None
