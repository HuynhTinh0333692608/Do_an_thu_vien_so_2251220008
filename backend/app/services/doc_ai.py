"""AI nâng cao cho tài liệu số: Hỏi đáp với PDF/Word (RAG kèm số trang) & Tóm tắt 3 ý chính."""
import math
import re
from collections import Counter
from pathlib import Path

import docx
import pymupdf as fitz

from . import groq_ai
from .search import tokenize


def _extract_pages(path: Path | None, ext: str, fallback_text: str, max_pages: int | None = None) -> list[tuple[int, str]]:
    """Trả về danh sách (số_trang, văn_bản) phục vụ trích dẫn chính xác số trang."""
    pages: list[tuple[int, str]] = []
    if path and path.exists():
        try:
            if ext == "pdf":
                doc = fitz.open(path)
                total = len(doc) if max_pages is None else min(len(doc), max_pages)
                for i in range(total):
                    txt = re.sub(r"\s+", " ", doc[i].get_text()).strip()
                    if txt:
                        pages.append((i + 1, txt))
                doc.close()
            elif ext == "docx":
                d = docx.Document(str(path))
                buf, page_no = [], 1
                for p in d.paragraphs:
                    t = p.text.strip()
                    if not t:
                        continue
                    buf.append(t)
                    if sum(len(x) for x in buf) >= 1400:
                        pages.append((page_no, " ".join(buf)))
                        buf, page_no = [], page_no + 1
                        if max_pages is not None and page_no > max_pages:
                            break
                if buf and (max_pages is None or page_no <= max_pages):
                    pages.append((page_no, " ".join(buf)))
        except Exception:  # noqa: BLE001
            pass
    if not pages and fallback_text:
        clean = re.sub(r"\s+", " ", fallback_text).strip()
        if clean:
            pages.append((1, clean))
    return pages


def _split_chunks(pages: list[tuple[int, str]], chunk_chars: int = 420) -> list[tuple[int, str]]:
    chunks: list[tuple[int, str]] = []
    for page_no, text in pages:
        sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", text) if s.strip()]
        cur = ""
        for s in sentences:
            if len(cur) + len(s) + 1 <= chunk_chars:
                cur = (cur + " " + s).strip()
            else:
                if cur:
                    chunks.append((page_no, cur))
                cur = s[:chunk_chars]
        if cur:
            chunks.append((page_no, cur))
    return chunks


def chat_with_document(
    path: Path | None,
    ext: str,
    title: str,
    summary: str,
    content_text: str,
    question: str,
    max_pages: int | None = None,
) -> dict:
    """Truy xuất đoạn văn liên quan nhất trong tài liệu (RAG) và trả lời kèm số trang trích dẫn."""
    pages = _extract_pages(path, ext, f"{summary}\n{content_text}", max_pages=max_pages)
    if not pages:
        return {
            "answer": f'Tài liệu "{title}" chưa có nội dung văn bản trích xuất để hỏi đáp.',
            "citations": [],
        }

    chunks = _split_chunks(pages)
    q_tokens = Counter(tokenize(question))
    if not q_tokens:
        return {
            "answer": "Vui lòng nhập câu hỏi cụ thể hơn về nội dung tài liệu (ví dụ: khái niệm, thuật toán, chương mục…).",
            "citations": [],
        }

    doc_tokens = [Counter(tokenize(c)) for _, c in chunks]
    n = max(1, len(doc_tokens))
    df: Counter = Counter()
    for tf in doc_tokens:
        df.update(tf.keys())
    idf = {t: math.log((1 + n) / (1 + c)) + 1 for t, c in df.items()}

    qw = {t: (1 + math.log(c)) * idf[t] for t, c in q_tokens.items() if t in idf}
    qn = math.sqrt(sum(v * v for v in qw.values())) or 1.0

    scored = []
    if qw:
        for (page_no, chunk), tf in zip(chunks, doc_tokens):
            dw = {t: (1 + math.log(c)) * idf[t] for t, c in tf.items()}
            dn = math.sqrt(sum(v * v for v in dw.values())) or 1.0
            score = sum(qw[t] * dw.get(t, 0.0) for t in qw) / (qn * dn)
            if score > 0.03:
                scored.append((score, page_no, chunk))

    scored.sort(key=lambda x: x[0], reverse=True)
    top = scored[:3]

    if not top:
        return {
            "answer": f'Không tìm thấy đoạn văn nào khớp trực tiếp với câu hỏi trong "{title}". Bạn có thể thử diễn đạt lại bằng các từ khóa chính của chủ đề.',
            "citations": [],
        }

    citations = [{"page": p, "score": round(min(s, 0.99), 2), "excerpt": c} for s, p, c in top]
    groq_answer = groq_ai.chat_with_document(title, citations, question)
    if groq_answer:
        return {"answer": groq_answer, "citations": citations}
    lines = [f'Dựa trên nội dung tài liệu "{title}", các thông tin liên quan nhất gồm:']
    for idx, cit in enumerate(citations, 1):
        lines.append(f"{idx}. [Trang {cit['page']}] {cit['excerpt']}")
    return {"answer": "\n\n".join(lines), "citations": citations}


def quick_summary(path: Path | None, ext: str, title: str, summary: str, content_text: str) -> dict:
    """Tóm tắt trích xuất 3 ý chính từ tài liệu kèm ước lượng thời gian đọc."""
    pages = _extract_pages(path, ext, f"{summary}\n{content_text}", max_pages=15)
    full = " ".join(txt for _, txt in pages).strip()
    if not full:
        full = summary or title
    words = full.split()
    read_minutes = max(1, round(len(words) / 220))

    raw_sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", full) if 35 <= len(s.strip()) <= 320]
    if not raw_sentences:
        bullets = [summary] if summary else [f'Tài liệu "{title}" chưa có văn bản chi tiết để tóm tắt.']
        return {"bullets": bullets, "wordCount": len(words), "readMinutes": read_minutes}

    freq = Counter(tokenize(full))
    title_terms = set(tokenize(title))
    scored = []
    for idx, sent in enumerate(raw_sentences[:120]):
        toks = tokenize(sent)
        if not toks:
            continue
        score = sum(freq[t] for t in toks) / (len(toks) ** 0.7)
        score += 2.5 * sum(1 for t in toks if t in title_terms)
        if idx < 8:
            score *= 1.15
        scored.append((score, idx, sent))

    scored.sort(key=lambda x: x[0], reverse=True)
    picked = sorted(scored[:3], key=lambda x: x[1])
    bullets = [s for _, _, s in picked]
    return {"bullets": bullets, "wordCount": len(words), "readMinutes": read_minutes}
