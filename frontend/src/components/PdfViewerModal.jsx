import { useState } from "react";
import { Download, Lock, ShieldCheck, X, ZoomIn, ZoomOut, ChevronLeft, ChevronRight } from "lucide-react";
import { useLibrary } from "../context/libraryContext";
import { formatDateTime } from "../utils/helpers";

const TOTAL_PAGES = 8;

const pageBody = (book, n) => {
  if (n === 1) return null;
  const chapter = n - 1;
  return [
    `Chương ${chapter}`,
    chapter === 1
      ? book.summary
      : `${book.summary.split(",")[0]}. Nội dung chương ${chapter} trình bày chi tiết các khái niệm nền tảng, ví dụ minh họa và bài tập vận dụng dành cho người học.`,
    "Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.",
    "Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
  ];
};

/** Popup đọc PDF trực tuyến, phủ lớp Dynamic Watermark (MSSV/Email) lên mọi trang. */
export default function PdfViewerModal({ book, onClose }) {
  const { currentUser, notify } = useLibrary();
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [openedAt] = useState(() => formatDateTime(Date.now()));
  const canDownload = book.access === "public";
  const mark = `${currentUser.code} · ${currentUser.email}`;
  const body = pageBody(book, page);

  const download = () => {
    if (!canDownload) return;
    notify(`Đã tải "${book.fileName || "tai-lieu.pdf"}" (demo – tài liệu Public).`, "success");
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-900/95 backdrop-blur-sm" onContextMenu={(e) => e.preventDefault()}>
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-700 bg-slate-900 px-4 py-3 text-slate-200">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-white">{book.title}</p>
          <p className="flex items-center gap-1.5 text-xs text-slate-400">
            <ShieldCheck size={13} className="text-emerald-400" />
            Luồng PDF bảo mật · Watermark: {mark}
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-slate-800 p-1">
          <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="rounded p-1.5 hover:bg-slate-700 disabled:opacity-30">
            <ChevronLeft size={16} />
          </button>
          <span className="px-2 text-xs font-semibold">
            {page} / {TOTAL_PAGES}
          </span>
          <button disabled={page >= TOTAL_PAGES} onClick={() => setPage((p) => p + 1)} className="rounded p-1.5 hover:bg-slate-700 disabled:opacity-30">
            <ChevronRight size={16} />
          </button>
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-slate-800 p-1">
          <button onClick={() => setZoom((z) => Math.max(60, z - 10))} className="rounded p-1.5 hover:bg-slate-700">
            <ZoomOut size={16} />
          </button>
          <span className="w-12 text-center text-xs font-semibold">{zoom}%</span>
          <button onClick={() => setZoom((z) => Math.min(160, z + 10))} className="rounded p-1.5 hover:bg-slate-700">
            <ZoomIn size={16} />
          </button>
        </div>
        <button
          onClick={download}
          disabled={!canDownload}
          title={canDownload ? "Tải xuống (Public)" : "Tài liệu Internal: chỉ xem trực tuyến"}
          className="flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
        >
          {canDownload ? <Download size={14} /> : <Lock size={14} />}
          {canDownload ? "Tải xuống" : "Chỉ xem trực tuyến"}
        </button>
        <button onClick={onClose} className="rounded-lg p-2 hover:bg-slate-700">
          <X size={18} />
        </button>
      </div>

      <div className="flex-1 select-none overflow-auto p-6">
        <div
          className="relative mx-auto aspect-[1/1.35] overflow-hidden rounded bg-white shadow-2xl"
          style={{ width: `${(640 * zoom) / 100}px` }}
        >
          <div className="relative z-0 h-full p-10 text-slate-800">
            {page === 1 ? (
              <div className="flex h-full flex-col items-center justify-center text-center">
                <div
                  className="mb-8 h-24 w-24 rounded-2xl"
                  style={{ background: `linear-gradient(135deg, hsl(${book.hue} 70% 48%), hsl(${(book.hue + 45) % 360} 70% 28%))` }}
                />
                <h2 className="text-2xl font-extrabold leading-snug">{book.title}</h2>
                <p className="mt-3 text-sm text-slate-500">{book.author}</p>
                <p className="mt-1 text-xs text-slate-400">Năm xuất bản {book.year}</p>
                <p className="mt-10 rounded-full bg-slate-100 px-4 py-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {book.access === "public" ? "Tài liệu công khai" : "Lưu hành nội bộ"}
                </p>
              </div>
            ) : (
              <div className="space-y-4 text-[13px] leading-relaxed">
                <h3 className="text-lg font-bold">{body[0]}</h3>
                {body.slice(1).map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
                <p className="pt-6 text-center text-xs text-slate-400">— Trang {page} —</p>
              </div>
            )}
          </div>

          {/* Dynamic Watermark */}
          <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
            <div className="absolute -inset-1/2 flex -rotate-[28deg] flex-wrap content-start gap-x-10 gap-y-12">
              {Array.from({ length: 90 }).map((_, i) => (
                <span key={i} className="whitespace-nowrap text-[13px] font-semibold text-slate-900/[0.13]">
                  {mark} · {openedAt}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
      <p className="bg-slate-900 px-4 py-2 text-center text-[11px] text-slate-500">
        Phiên đọc cấp bởi API /api/digital/stream · Mọi trang đều được gắn danh tính người đọc để chống phát tán.
      </p>
    </div>
  );
}
