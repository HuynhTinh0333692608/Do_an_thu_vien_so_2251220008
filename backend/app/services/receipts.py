"""Xuất Phiếu mượn sách & Biên lai thu phạt định dạng PDF bằng PyMuPDF."""
import html
import io

import pymupdf as fitz

from ..models import BorrowRecord, Penalty, utcnow
from .circulation import fmt_vnd

_CSS = """
body { font-family: sans-serif; font-size: 11pt; color: #0f172a; line-height: 1.5; }
.head { text-align: center; border-bottom: 1.5pt solid #1d4ed8; padding-bottom: 10pt; margin-bottom: 14pt; }
h1 { font-size: 15pt; margin: 4pt 0; color: #1d4ed8; }
.sub { font-size: 9.5pt; color: #64748b; }
table { width: 100%; border-collapse: collapse; margin: 12pt 0; }
td { padding: 6pt 8pt; border-bottom: 0.5pt solid #e2e8f0; }
td.k { width: 38%; font-weight: bold; color: #475569; }
.total { font-size: 13pt; font-weight: bold; color: #be123c; }
.sign { margin-top: 26pt; width: 100%; }
.sign td { border: none; text-align: center; width: 50%; font-size: 10pt; }
"""


def _render_pdf(body_html: str) -> bytes:
    story = fitz.Story(html=body_html, user_css=_CSS)
    buf = io.BytesIO()
    writer = fitz.DocumentWriter(buf)
    rect = fitz.paper_rect("a5")
    where = rect + (32, 32, -32, -32)
    more = 1
    while more:
        dev = writer.begin_page(rect)
        more, _ = story.place(where)
        story.draw(dev)
        writer.end_page()
    writer.close()
    return buf.getvalue()


def borrow_receipt_pdf(b: BorrowRecord) -> bytes:
    e = html.escape
    body = f"""
    <div class="head">
      <div class="sub">HỆ THỐNG QUẢN LÝ THƯ VIỆN SỐ &amp; TRUYỀN THỐNG</div>
      <h1>PHIẾU MƯỢN SÁCH</h1>
      <div class="sub">Mã phiếu: <b>{e(b.code)}</b> · Ngày in: {utcnow().strftime('%d/%m/%Y %H:%M')}</div>
    </div>
    <table>
      <tr><td class="k">Độc giả</td><td>{e(b.user.full_name)} ({e(b.user.code)})</td></tr>
      <tr><td class="k">Email</td><td>{e(b.user.email)}</td></tr>
      <tr><td class="k">Nhan đề sách</td><td><b>{e(b.book.title)}</b></td></tr>
      <tr><td class="k">Mã cá biệt (Barcode)</td><td>{e(b.copy.barcode)}</td></tr>
      <tr><td class="k">Ngày mượn</td><td>{b.borrowed_at.strftime('%d/%m/%Y')}</td></tr>
      <tr><td class="k">Hạn trả</td><td><b>{b.due_at.strftime('%d/%m/%Y')}</b></td></tr>
      <tr><td class="k">Hình thức</td><td>{'Nhận sách đã đặt trước' if b.source == 'RESERVATION' else 'Mượn trực tiếp (Walk-in)'}</td></tr>
    </table>
    <table class="sign">
      <tr><td><b>Độc giả ký tên</b><br/><br/><br/>{e(b.user.full_name)}</td><td><b>Thủ thư lập phiếu</b><br/><br/><br/>(Ký, ghi rõ họ tên)</td></tr>
    </table>
    """
    return _render_pdf(body)


def penalty_receipt_pdf(p: Penalty) -> bytes:
    e = html.escape
    status = f"Đã thu ngày {p.paid_at.strftime('%d/%m/%Y %H:%M')}" if p.paid and p.paid_at else "Chưa thanh toán"
    body = f"""
    <div class="head">
      <div class="sub">HỆ THỐNG QUẢN LÝ THƯ VIỆN SỐ &amp; TRUYỀN THỐNG</div>
      <h1>BIÊN LAI THU PHẠT / BỒI THƯỜNG</h1>
      <div class="sub">Mã phiếu phạt: <b>{e(p.code)}</b> · Ngày lập: {p.created_at.strftime('%d/%m/%Y %H:%M')}</div>
    </div>
    <table>
      <tr><td class="k">Độc giả</td><td>{e(p.user.full_name)} ({e(p.user.code)})</td></tr>
      <tr><td class="k">Tài liệu liên quan</td><td>{e(p.book.title)}</td></tr>
      <tr><td class="k">Lý do</td><td>{e(p.reason)}</td></tr>
      <tr><td class="k">Số tiền</td><td class="total">{e(fmt_vnd(p.amount))}</td></tr>
      <tr><td class="k">Trạng thái</td><td><b>{e(status)}</b></td></tr>
    </table>
    <table class="sign">
      <tr><td><b>Người nộp tiền</b><br/><br/><br/>{e(p.user.full_name)}</td><td><b>Thủ thư thu tiền</b><br/><br/><br/>(Ký, ghi rõ họ tên)</td></tr>
    </table>
    """
    return _render_pdf(body)
