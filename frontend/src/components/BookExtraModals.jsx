import { useEffect, useState } from "react";
import { Check, Clock, Copy, LoaderCircle, Printer, Sparkles, Star } from "lucide-react";
import QRCode from "qrcode";
import { Modal } from "./ui";
import { useLibrary } from "../context/libraryContext";
import { formatDateTime } from "../utils/helpers";
import { btnPrimary, btnSecondary, inputCls, labelCls } from "../utils/styles";

/* ---------- 1. Tạo trích dẫn học thuật tự động (APA / IEEE / Harvard) ---------- */
function buildCitations(book) {
  const author = book.author?.trim() || "Khuyết danh";
  const year = book.year || "n.d.";
  const title = book.title;
  return [
    { id: "APA", label: "APA 7th", text: `${author} (${year}). ${title}. Thư viện Số AI.` },
    { id: "IEEE", label: "IEEE", text: `${author}, "${title}," Thư viện Số AI, ${year}.` },
    { id: "Harvard", label: "Harvard", text: `${author} (${year}) '${title}', Thư viện Số AI.` },
  ];
}

export function CitationModal({ book, onClose }) {
  const [copied, setCopied] = useState("");
  const list = buildCitations(book);
  const copy = async (id, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(id);
      setTimeout(() => setCopied(""), 2000);
    } catch {
      /* ignore */
    }
  };
  return (
    <Modal
      title="Trích dẫn học thuật tự động (Auto Citation)"
      onClose={onClose}
      footer={
        <button onClick={onClose} className={btnSecondary}>
          Đóng
        </button>
      }
    >
      <div className="space-y-4">
        <p className="text-xs text-slate-500">Sao chép nhanh định dạng chuẩn từ Metadata cho khóa luận / báo cáo khoa học:</p>
        {list.map((c) => (
          <div key={c.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wide text-red-700">{c.label}</span>
              <button onClick={() => copy(c.id, c.text)} className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-red-700">
                {copied === c.id ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                {copied === c.id ? "Đã sao chép" : "Sao chép"}
              </button>
            </div>
            <p className="font-mono text-xs leading-relaxed text-slate-800">{c.text}</p>
          </div>
        ))}
      </div>
    </Modal>
  );
}

/* ---------- 2. Tóm tắt nhanh 3 ý chính (AI Quick Summary) ---------- */
export function QuickSummaryModal({ book, onClose }) {
  const { actions } = useLibrary();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let ok = true;
    actions.quickSummary(book.id).then((r) => {
      if (!ok) return;
      if (r.ok) setData(r.data);
      setLoading(false);
    });
    return () => {
      ok = false;
    };
  }, [actions, book.id]);

  return (
    <Modal
      wide
      title={`Tóm tắt nội dung: ${book.title}`}
      onClose={onClose}
      footer={
        <button onClick={onClose} className={btnSecondary}>
          Đóng
        </button>
      }
    >
      {loading ? (
        <div className="flex flex-col items-center justify-center gap-3 py-12 text-sm text-slate-500">
          <LoaderCircle size={24} className="animate-spin text-red-600" />
          <span>AI đang tổng hợp 3 ý chính của tài liệu…</span>
        </div>
      ) : data ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-100 bg-gradient-to-r from-red-50/90 to-rose-50/60 px-4 py-3">
            <div>
              <p className="text-sm font-bold text-slate-900">{book.title}</p>
              <p className="mt-0.5 text-xs text-slate-600">
                {book.author || "Chưa rõ tác giả"}
                {book.year ? ` · Xuất bản năm ${book.year}` : ""}
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-semibold text-red-700 shadow-sm ring-1 ring-red-100">
              <Clock size={13} /> Đọc nhanh ~{data.readMinutes} phút ({data.wordCount.toLocaleString("vi-VN")} từ)
            </span>
          </div>

          <ol className="space-y-3">
            {data.bullets.map((b, i) => (
              <li
                key={i}
                className="flex items-start gap-3.5 rounded-2xl border border-slate-200/80 bg-white p-4 text-sm leading-relaxed text-slate-700 shadow-sm transition hover:border-red-200"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-red-700 to-rose-600 text-xs font-extrabold text-white shadow-sm">
                  {i + 1}
                </span>
                <span className="pt-0.5">{b}</span>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <p className="py-6 text-center text-sm text-slate-500">Không thể tạo tóm tắt cho tài liệu này.</p>
      )}
    </Modal>
  );
}

/* ---------- 3. Đánh giá sao & Bình luận (Book Reviews) ---------- */
export function ReviewsModal({ book, onClose }) {
  const { actions, run } = useLibrary();
  const [data, setData] = useState({ avg: 0, count: 0, items: [] });
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);

  const load = () => actions.getReviews(book.id).then((r) => r.ok && setData(r.data));
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book.id]);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    const r = await run(actions.saveReview(book.id, rating, comment));
    setSaving(false);
    if (r.ok) {
      setComment("");
      load();
    }
  };

  return (
    <Modal
      title={`Đánh giá: ${book.title}`}
      onClose={onClose}
      footer={
        <button onClick={onClose} className={btnSecondary}>
          Đóng
        </button>
      }
    >
      <div className="space-y-5">
        <div className="flex items-center gap-3 rounded-xl bg-amber-50 p-4">
          <span className="text-3xl font-extrabold text-amber-600">{data.avg || "—"}</span>
          <div>
            <div className="flex gap-0.5 text-amber-500">
              {[1, 2, 3, 4, 5].map((n) => (
                <Star key={n} size={16} className={n <= Math.round(data.avg) ? "fill-amber-400" : "text-amber-200"} />
              ))}
            </div>
            <p className="text-xs text-amber-800">{data.count} lượt đánh giá</p>
          </div>
        </div>

        <form onSubmit={submit} className="space-y-3 rounded-xl border border-slate-200 p-4">
          <label className={labelCls}>Đánh giá của bạn</label>
          <div className="flex gap-1">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" onClick={() => setRating(n)} className="p-1">
                <Star size={22} className={n <= rating ? "fill-amber-400 text-amber-400" : "text-slate-300"} />
              </button>
            ))}
          </div>
          <textarea
            rows={2}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Chia sẻ nhận xét ngắn về giáo trình/tài liệu này…"
            className={inputCls}
          />
          <button type="submit" disabled={saving} className={`${btnPrimary} !py-2 !text-xs`}>
            <Sparkles size={14} /> Gửi đánh giá
          </button>
        </form>

        <div className="max-h-60 space-y-2.5 overflow-y-auto">
          {data.items.map((it) => (
            <div key={it.id} className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800">
                  {it.userName} <span className="text-xs font-normal text-slate-400">({it.userCode})</span>
                </span>
                <span className="flex items-center gap-0.5 text-xs font-bold text-amber-600">
                  {it.rating} <Star size={12} className="fill-amber-400 text-amber-400" />
                </span>
              </div>
              {it.comment && <p className="mt-1 text-xs text-slate-600">{it.comment}</p>}
              <p className="mt-1 text-[11px] text-slate-400">{formatDateTime(it.at)}</p>
            </div>
          ))}
          {!data.items.length && <p className="text-center text-xs text-slate-400">Chưa có đánh giá nào.</p>}
        </div>
      </div>
    </Modal>
  );
}

/* ---------- 4. Tạo & In tem mã QR cá biệt (Barcode/QR Label Generator) ---------- */
export function QrLabelsModal({ book, onClose }) {
  const [items, setItems] = useState([]);

  useEffect(() => {
    let ok = true;
    Promise.all(
      (book.copies || []).map(async (c) => ({
        barcode: c.barcode,
        dataUrl: await QRCode.toDataURL(c.barcode, { width: 140, margin: 1 }),
      })),
    ).then((res) => ok && setItems(res));
    return () => {
      ok = false;
    };
  }, [book]);

  const printLabels = () => {
    const win = window.open("", "_blank", "width=800,height=600");
    if (!win) return;
    const cards = items
      .map(
        (it) => `<div style="border:1px dashed #64748b;padding:10px;text-align:center;width:195px;border-radius:8px;page-break-inside:avoid;">
          <div style="font-size:10px;font-weight:800;color:#b91c1c;margin-bottom:3px;">THƯ VIỆN ĐH KIẾN TRÚC ĐÀ NẴNG</div>
          ${book.callNumber ? `<div style="display:inline-block;background:#fef2f2;border:1px solid #fecaca;color:#991b1b;font-family:monospace;font-size:11px;font-weight:800;padding:2px 6px;border-radius:4px;margin-bottom:4px;">${book.callNumber}</div>` : ""}
          <div><img src="${it.dataUrl}" style="width:116px;height:116px;" /></div>
          <div style="font-family:monospace;font-size:12px;font-weight:800;margin-top:3px;">${it.barcode}</div>
          <div style="font-size:10px;color:#334155;margin-top:2px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;">${book.title}</div>
          ${book.isbn ? `<div style="font-family:monospace;font-size:9px;color:#475569;">ISBN: ${book.isbn}</div>` : ""}
          <div style="font-size:9px;color:#64748b;">${book.shelfLabel}</div>
        </div>`,
      )
      .join("");
    win.document.write(
      `<html><head><title>In tem QR - ${book.title}</title></head><body style="font-family:sans-serif;padding:16px;"><div style="display:flex;flex-wrap:wrap;gap:12px;">${cards}</div><script>window.onload=()=>window.print()</script></body></html>`,
    );
    win.document.close();
  };

  return (
    <Modal
      title={`Tem gáy & QR mã cá biệt: ${book.title}`}
      wide
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose} className={btnSecondary}>
            Đóng
          </button>
          <button disabled={!items.length} onClick={printLabels} className={btnPrimary}>
            <Printer size={16} /> In trang tem ({items.length})
          </button>
        </>
      }
    >
      <p className="mb-4 text-xs text-slate-500">
        Nhãn gáy thư viện chuẩn gồm <b>Ký hiệu xếp giá (DDC)</b>, <b>Mã cá biệt (ĐKCB)</b>, <b>ISBN</b> và <b>Mã QR</b> để dán gáy sách và quét Webcam tại quầy Lưu thông / Kiểm kê.
      </p>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        {items.map((it) => (
          <div key={it.barcode} className="flex flex-col items-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3 text-center">
            {book.callNumber && (
              <span className="mb-1 rounded bg-red-50 px-2 py-0.5 font-mono text-[11px] font-extrabold text-red-700 ring-1 ring-red-200">
                {book.callNumber}
              </span>
            )}
            <img src={it.dataUrl} alt={it.barcode} className="h-28 w-28" />
            <p className="mt-1 font-mono text-xs font-extrabold text-slate-900">{it.barcode}</p>
            {book.isbn && <p className="font-mono text-[10px] text-slate-500">ISBN: {book.isbn}</p>}
            <p className="line-clamp-1 text-[11px] text-slate-500">{book.shelfLabel}</p>
          </div>
        ))}
      </div>
    </Modal>
  );
}
