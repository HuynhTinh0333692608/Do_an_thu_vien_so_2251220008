import { useEffect, useState } from "react";
import { Award, Bookmark, CheckCircle2, Clock, Copy, CreditCard, Download, LoaderCircle, Lock, MessageSquare, RefreshCw, Send, ShieldCheck, Sparkles, TriangleAlert, X } from "lucide-react";
import { useLibrary } from "../context/libraryContext";
import { api } from "../services/api";
import { ACCESS_META, formatVND } from "../utils/helpers";

/** Đọc tài liệu số trực tuyến: Dynamic Watermark + Thanh toán VietQR (Thủ thư xác thực) + 3 bài duyệt = 5 lượt + Chat RAG. */
export default function PdfViewerModal({ book, onClose }) {
  const { currentUser, config, actions, notify } = useLibrary();
  const [view, setView] = useState({ status: "loading", url: null, error: "" });
  const [reloadTick, setReloadTick] = useState(0);
  const [accessInfo, setAccessInfo] = useState(null);
  const [unlocking, setUnlocking] = useState(false);
  const [qrPayOpen, setQrPayOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [savedPage, setSavedPage] = useState(1);
  const [chatOpen, setChatOpen] = useState(() => (typeof window !== "undefined" ? window.innerWidth >= 1024 : true));
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [messages, setMessages] = useState([
    {
      role: "ai",
      text: `Xin chào! Bạn có thể hỏi bất kỳ nội dung nào về "${book.title}" — tôi sẽ trích xuất đoạn văn liên quan kèm số trang.`,
      citations: [],
    },
  ]);

  const canDownload = book.access === "public";
  const isRestrictedPreview = accessInfo ? !accessInfo.unlocked : book.access === "restricted" && currentUser.role === "reader" && currentUser.type !== "lecturer";
  const acc = ACCESS_META[book.access] || ACCESS_META.internal;

  useEffect(() => {
    let cancelled = false;
    let objectUrl = null;
    api
      .get(`/digital/${book.id}/access-status`)
      .then((st) => !cancelled && setAccessInfo(st))
      .catch(() => {});
    actions.getProgress(book.id).then((r) => {
      if (!cancelled && r.ok && r.data?.page) {
        setPage(r.data.page);
        setSavedPage(r.data.page);
      }
    });
    api
      .blob(`/digital/${book.id}/stream`)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setView({ status: "ready", url: objectUrl, error: "" });
      })
      .catch((e) => !cancelled && setView({ status: "error", url: null, error: e.message }));
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      cancelled = true;
      window.removeEventListener("keydown", onKey);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [actions, book.id, onClose, reloadTick]);

  const saveBookmark = async () => {
    const p = Math.max(1, Number(page) || 1);
    const r = await actions.saveProgress(book.id, p);
    if (r.ok) {
      setSavedPage(p);
      notify(`Đã lưu tiến độ đọc tại trang ${p}.`, "success");
    }
  };

  const ask = async (e) => {
    e.preventDefault();
    const q = question.trim();
    if (!q || asking) return;
    setMessages((m) => [...m, { role: "user", text: q }]);
    setQuestion("");
    setAsking(true);
    const r = await actions.chatPdf(book.id, q);
    setAsking(false);
    if (r.ok) {
      setMessages((m) => [...m, { role: "ai", text: r.data.answer, citations: r.data.citations || [] }]);
    } else {
      setMessages((m) => [...m, { role: "ai", text: r.message || "Không thể xử lý câu hỏi.", citations: [] }]);
    }
  };

  const download = async () => {
    try {
      const blob = await api.blob(`/digital/${book.id}/download`);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = book.fileName || `${book.title}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (e) {
      notify(e.message, "error");
    }
  };

  const unlockDoc = async (mode) => {
    if (unlocking) return;
    setUnlocking(true);
    try {
      const payload = mode === "purchase" ? { mode, transferNote: accessInfo?.transferNote || "" } : { mode };
      const r = await api.post(`/digital/${book.id}/unlock`, payload);
      notify(r.message, "success");
      const st = await api.get(`/digital/${book.id}/access-status`);
      setAccessInfo(st);
      if (r.unlocked) {
        setQrPayOpen(false);
        setView({ status: "loading", url: null, error: "" });
        setReloadTick((t) => t + 1);
      } else {
        setQrPayOpen(false);
      }
    } catch (e) {
      notify(e.message, "error");
    } finally {
      setUnlocking(false);
    }
  };

  const recheckAccess = async () => {
    try {
      const st = await api.get(`/digital/${book.id}/access-status`);
      setAccessInfo(st);
      if (st.unlocked) {
        notify("Thủ thư đã xác thực! Đang mở toàn văn tài liệu...", "success");
        setView({ status: "loading", url: null, error: "" });
        setReloadTick((t) => t + 1);
      } else if (st.paymentStatus === "PENDING") {
        notify("Yêu cầu vẫn đang chờ Thủ thư xác thực chuyển khoản.", "info");
      }
    } catch (e) {
      notify(e.message, "error");
    }
  };

  const iframeSrc = view.url
    ? `${view.url}#page=${savedPage}${canDownload ? "" : "&toolbar=0&navpanes=0"}`
    : "";

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-900/95 backdrop-blur-sm" onContextMenu={(e) => e.preventDefault()}>
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-700 bg-slate-900 px-4 py-3 text-slate-200">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-white">{book.title}</p>
          <p className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
            <ShieldCheck size={13} className="text-emerald-400" />
            {acc.label} · Watermark: {currentUser.code} · {currentUser.email}
            {isRestrictedPreview && <span className="ml-1 rounded bg-sky-500/20 px-2 py-0.5 text-sky-300">Giới hạn {accessInfo?.limitPages || config.restrictedPreviewPages} trang đầu</span>}
            {book.access === "restricted" && !isRestrictedPreview && <span className="ml-1 rounded bg-emerald-500/20 px-2 py-0.5 text-emerald-300">Đã mở khóa toàn văn</span>}
          </p>
        </div>

        {/* Lưu tiến độ đọc */}
        <div className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-2.5 py-1 text-xs">
          <Bookmark size={13} className="text-amber-400" />
          <span className="hidden sm:inline text-slate-400">Trang:</span>
          <input
            type="number"
            min={1}
            value={page}
            onChange={(e) => setPage(e.target.value)}
            className="w-12 rounded bg-slate-700 px-1.5 py-0.5 text-center font-semibold text-white outline-none"
          />
          <button onClick={saveBookmark} className="rounded bg-amber-500/20 px-2 py-0.5 font-semibold text-amber-300 hover:bg-amber-500/30">
            Lưu
          </button>
        </div>

        <button
          onClick={() => setChatOpen((v) => !v)}
          className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${chatOpen ? "bg-violet-600 text-white" : "bg-slate-800 text-slate-300 hover:bg-slate-700"}`}
        >
          <MessageSquare size={14} /> Hỏi đáp AI
        </button>

        <button
          onClick={download}
          disabled={!canDownload}
          title={canDownload ? "Tải xuống có Watermark" : "Tài liệu không cho phép tải xuống"}
          className="flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
        >
          {canDownload ? <Download size={14} /> : <Lock size={14} />}
          {canDownload ? "Tải xuống" : "Chỉ xem"}
        </button>
        <button onClick={onClose} className="rounded-lg p-2 hover:bg-slate-700">
          <X size={18} />
        </button>
      </div>

      {isRestrictedPreview && accessInfo && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-500/30 bg-amber-950/70 px-4 py-2.5 text-xs text-amber-100">
          <div className="flex items-center gap-2">
            <Award size={16} className="shrink-0 text-amber-400" />
            <span>
              Tài liệu <b>Hạn chế</b> ({accessInfo.pageCount || "?"} trang · đang xem {accessInfo.limitPages || config.restrictedPreviewPages} trang đầu). Giá theo số trang:{" "}
              <b className="text-amber-300">{formatVND(accessInfo.digitalPrice || 15000)}</b>
              {accessInfo.paymentStatus === "PENDING" ? (
                <span className="ml-2 inline-flex items-center gap-1 rounded bg-sky-500/20 px-2 py-0.5 font-bold text-sky-200">
                  <Clock size={12} /> Đang chờ Thủ thư xác thực chuyển khoản
                </span>
              ) : accessInfo.paymentStatus === "REJECTED" ? (
                <span className="ml-2 inline-flex items-center gap-1 rounded bg-rose-500/25 px-2 py-0.5 font-bold text-rose-200">
                  Giao dịch chưa khớp — vui lòng kiểm tra và yêu cầu xác thực lại
                </span>
              ) : accessInfo.credits > 0 ? (
                ` · Bạn đang có ${accessInfo.credits} lượt đọc miễn phí!`
              ) : (
                ` · Đóng góp thêm ${accessInfo.nextRewardRemaining} tài liệu được duyệt để nhận 5 lượt đọc miễn phí!`
              )}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {accessInfo.credits > 0 && (
              <button
                onClick={() => unlockDoc("credit")}
                disabled={unlocking}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                <Award size={14} /> Dùng 1 lượt miễn phí ({accessInfo.credits})
              </button>
            )}
            {accessInfo.paymentStatus === "PENDING" ? (
              <>
                <button
                  onClick={recheckAccess}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 font-bold text-white hover:bg-sky-500"
                >
                  <RefreshCw size={14} /> Kiểm tra kết quả duyệt
                </button>
                <button
                  onClick={() => unlockDoc("purchase")}
                  disabled={unlocking}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                >
                  <Send size={14} /> Yêu cầu Thủ thư xác thực lại
                </button>
              </>
            ) : (
              <button
                onClick={() => setQrPayOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 font-bold text-slate-950 hover:bg-amber-400"
              >
                <CreditCard size={14} /> {accessInfo.paymentStatus === "REJECTED" ? "Thanh toán & Xác thực lại" : `Thanh toán QR (${formatVND(accessInfo.digitalPrice || 15000)})`}
              </button>
            )}
          </div>
        </div>
      )}

      {qrPayOpen && accessInfo && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md overflow-hidden rounded-3xl bg-white text-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 bg-gradient-to-r from-red-700 to-rose-600 px-5 py-4 text-white">
              <div>
                <p className="text-sm font-extrabold">Thanh toán VietQR mở khóa toàn văn</p>
                <p className="text-[11px] text-red-100">Định giá tự động theo độ dài tài liệu ({accessInfo.pageCount || "?"} trang)</p>
              </div>
              <button onClick={() => setQrPayOpen(false)} className="rounded-lg p-1.5 hover:bg-white/15">
                <X size={18} />
              </button>
            </div>
            <div className="space-y-4 p-5 text-center">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 text-left text-xs">
                <p className="line-clamp-2 font-bold text-slate-900">{book.title}</p>
                <div className="mt-2 flex items-center justify-between border-t border-slate-200 pt-2">
                  <span className="text-slate-600">Độ dài tài liệu: <b>{accessInfo.pageCount || "?"} trang</b></span>
                  <span className="text-base font-extrabold text-red-700">{formatVND(accessInfo.digitalPrice || 15000)}</span>
                </div>
              </div>

              <div className="flex flex-col items-center">
                <img
                  src="/vietqr-payment.jpg"
                  alt="Mã VietQR thanh toán HUYNH TINH - 0333692608"
                  className="w-60 rounded-2xl border border-slate-200 shadow-md"
                />
                <p className="mt-2 text-xs font-bold text-slate-800">Chủ TK: HUYNH TINH · STK: 0333692608 (MB Bank / VietQR)</p>
              </div>

              <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-left text-xs">
                <div>
                  <p className="text-[11px] text-amber-800">Nội dung chuyển khoản (bắt buộc để Thủ thư đối chiếu):</p>
                  <p className="font-mono text-sm font-extrabold text-slate-900">{accessInfo.transferNote}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(accessInfo.transferNote || "");
                    notify("Đã sao chép nội dung chuyển khoản!", "success");
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
                >
                  <Copy size={13} /> Chép
                </button>
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setQrPayOpen(false)}
                  className="flex-1 rounded-xl border border-slate-200 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  disabled={unlocking}
                  onClick={() => unlockDoc("purchase")}
                  className="inline-flex flex-[2] items-center justify-center gap-1.5 rounded-xl bg-red-700 py-2.5 text-xs font-bold text-white hover:bg-red-800 disabled:opacity-50"
                >
                  <CheckCircle2 size={15} /> {unlocking ? "Đang gửi…" : "Đã chuyển khoản — Yêu cầu Thủ thư xác thực"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-1 overflow-hidden">
        <div className="flex-1 overflow-hidden">
          {view.status === "loading" && (
            <div className="flex h-full items-center justify-center gap-3 text-slate-300">
              <LoaderCircle className="animate-spin" /> Đang cấp phát luồng tài liệu…
            </div>
          )}
          {view.status === "error" && (
            <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-slate-300">
              <TriangleAlert size={36} className="text-amber-400" />
              <p className="max-w-md text-sm">{view.error}</p>
              <button
                onClick={() => {
                  setView({ status: "loading", url: null, error: "" });
                  setReloadTick((t) => t + 1);
                }}
                className="mt-1 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500"
              >
                Thử tải lại tài liệu
              </button>
            </div>
          )}
          {view.status === "ready" && <iframe key={savedPage} title={book.title} src={iframeSrc} className="h-full w-full bg-white" />}
        </div>

        {chatOpen && (
          <aside className="flex w-80 shrink-0 flex-col border-l border-slate-700 bg-slate-900 text-slate-100 sm:w-96">
            <div className="flex items-center gap-2 border-b border-slate-800 px-4 py-3 text-sm font-bold">
              <Sparkles size={16} className="text-violet-400" /> Hỏi đáp với tài liệu (RAG)
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs leading-relaxed">
              {messages.map((m, idx) => (
                <div key={idx} className={`rounded-xl p-3 ${m.role === "user" ? "ml-6 bg-blue-600 text-white" : "mr-4 bg-slate-800 text-slate-200"}`}>
                  <p className="whitespace-pre-wrap">{m.text}</p>
                  {m.citations?.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5 border-t border-slate-700 pt-2">
                      {m.citations.map((c, j) => (
                        <button
                          key={j}
                          onClick={() => {
                            setPage(c.page);
                            setSavedPage(c.page);
                          }}
                          className="rounded-full bg-violet-500/20 px-2 py-0.5 text-[11px] font-semibold text-violet-300 hover:bg-violet-500/30"
                        >
                          Trang {c.page} ({Math.round(c.score * 100)}%)
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              {asking && (
                <div className="flex items-center gap-2 text-slate-400">
                  <LoaderCircle size={14} className="animate-spin" /> Đang truy xuất đoạn văn…
                </div>
              )}
            </div>
            <form onSubmit={ask} className="flex gap-2 border-t border-slate-800 p-3">
              <input
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Hỏi về nội dung sách…"
                className="flex-1 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white outline-none placeholder:text-slate-500 focus:border-violet-500"
              />
              <button type="submit" disabled={asking} className="rounded-xl bg-violet-600 px-3 py-2 text-white hover:bg-violet-500 disabled:opacity-40">
                <Send size={14} />
              </button>
            </form>
          </aside>
        )}
      </div>
    </div>
  );
}
