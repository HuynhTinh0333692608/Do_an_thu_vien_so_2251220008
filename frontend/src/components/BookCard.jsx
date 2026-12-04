import { useState } from "react";
import { BellRing, BookOpen, CalendarClock, Eye, Heart, Lock, MapPin, Quote, Sparkles, Star, Ticket, Unlock } from "lucide-react";
import { useLibrary } from "../context/libraryContext";
import { assetUrl } from "../services/api";
import { ACCESS_META, formatDateTime } from "../utils/helpers";
import { btnPrimary, btnSecondary, categoryTone } from "../utils/styles";
import { CitationModal, QuickSummaryModal, ReviewsModal } from "./BookExtraModals";
import { Pill } from "./ui";

/** Thẻ sách: vị trí kệ, số bản AVAILABLE, Giữ chỗ / Waitlist, Đọc bản số, Trích dẫn, 3 ý chính & Đánh giá sao. */
export default function BookCard({ book, score, snippet, reason, onRead }) {
  const { currentUser, categories, reservations, borrows, favorites, waitlist, config, actions, run } = useLibrary();
  const [modal, setModal] = useState(null); // null | "cite" | "summary" | "reviews"
  const cat = categories.find((c) => c.id === book.categoryId);
  const { counts } = book;
  const hasPhysical = counts.total > 0;
  const isFav = favorites.includes(book.id);
  const isWaiting = waitlist.includes(book.id);
  const myRes = reservations.find((r) => r.userId === currentUser.id && r.bookId === book.id);
  const myBorrow = borrows.find((b) => b.userId === currentUser.id && b.bookId === book.id);
  const isReader = currentUser.role === "reader";
  const acc = book.access ? ACCESS_META[book.access] || ACCESS_META.internal : null;

  return (
    <article className="animate-fade-up group flex flex-col overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-sm transition duration-200 hover:-translate-y-1 hover:border-red-200 hover:shadow-xl hover:shadow-red-950/5">
      <div className="relative flex h-48 items-center justify-center overflow-hidden bg-slate-100">
        {book.coverUrl ? (
          <img src={assetUrl(book.coverUrl)} alt={book.title} className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
        ) : (
          <div
            className="flex h-full w-full items-center justify-center"
            style={{ background: "linear-gradient(135deg, #7f1d1d, #b91c1c 55%, #e11d48)" }}
          >
            <BookOpen size={46} className="text-white/85" />
          </div>
        )}
        <span
          className={`absolute bottom-2.5 left-2.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold shadow-sm backdrop-blur-md ${
            book.hasDigital ? "bg-red-700/90 text-white" : "bg-emerald-700/90 text-white"
          }`}
        >
          {book.hasDigital ? "Tài liệu số" : "Sách giấy"}
        </span>
        {isReader && (
          <button
            onClick={() => actions.toggleFavorite(book.id)}
            className="absolute right-2.5 top-2.5 rounded-full bg-white/95 p-2 shadow-md transition hover:scale-110"
            title="Yêu thích"
          >
            <Heart size={16} className={isFav ? "fill-red-600 text-red-600" : "text-slate-500"} />
          </button>
        )}
        {typeof score === "number" && (
          <span className="absolute left-2.5 top-2.5 flex items-center gap-1 rounded-full bg-red-700 px-2.5 py-1 text-xs font-bold text-white shadow">
            <Sparkles size={12} /> Tương đồng {Math.round(score * 100)}%
          </span>
        )}
        {reason && typeof score !== "number" && (
          <span className="absolute left-2.5 top-2.5 flex items-center gap-1 rounded-full bg-slate-900/85 px-2.5 py-1 text-[11px] font-semibold text-white shadow">
            <Sparkles size={11} className="text-amber-300" /> {reason}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          {cat && <Pill className={categoryTone(cat.id)}>{cat.name}</Pill>}
          {book.hasDigital && acc && (
            <Pill className={acc.cls}>
              {book.access === "public" ? <Unlock size={11} /> : book.access === "restricted" ? <Eye size={11} /> : <Lock size={11} />}
              {acc.short}
            </Pill>
          )}
          <button
            onClick={() => setModal("reviews")}
            className="ml-auto inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700 hover:bg-amber-100"
            title="Xem & viết đánh giá"
          >
            <Star size={11} className="fill-amber-400 text-amber-400" />
            {book.ratingCount ? `${book.ratingAvg} (${book.ratingCount})` : "Đánh giá"}
          </button>
        </div>

        <h3 className="line-clamp-2 text-[15px] font-bold leading-snug text-slate-900">{book.title}</h3>
        <p className="mt-1 text-xs text-slate-500">{[book.author, book.year].filter(Boolean).join(" · ")}</p>
        {snippet ? (
          <p className="mt-2 line-clamp-3 rounded-xl bg-red-50/70 px-2.5 py-1.5 text-xs italic leading-relaxed text-red-900">“{snippet}”</p>
        ) : (
          book.summary && <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-600">{book.summary}</p>
        )}

        <div className="mt-3 space-y-1.5 rounded-xl border border-slate-100 bg-slate-50/80 p-3 text-xs">
          <p className="flex items-center gap-2 text-slate-700">
            <MapPin size={14} className="shrink-0 text-red-600" />
            <span className="font-semibold">{book.shelfLabel}</span>
          </p>
          {hasPhysical ? (
            <p className="flex items-center gap-2">
              <span className={`h-2 w-2 rounded-full ${counts.available > 0 ? "bg-emerald-500" : "bg-rose-500"}`} />
              <span className="font-semibold text-slate-800">
                Có sẵn (AVAILABLE): {counts.available}/{counts.total} bản
              </span>
              {counts.reserved > 0 && <span className="text-amber-600">· {counts.reserved} đã giữ chỗ</span>}
            </p>
          ) : (
            <p className="text-slate-500">Chỉ có bản số — đọc trực tuyến</p>
          )}
        </div>

        {/* Tiện ích nhanh: Trích dẫn APA/IEEE & Tóm tắt 3 ý chính */}
        <div className="mt-2.5 flex gap-2">
          <button
            onClick={() => setModal("cite")}
            className="flex flex-1 items-center justify-center gap-1 rounded-xl border border-slate-200/80 bg-white py-1.5 text-[11px] font-semibold text-slate-600 transition hover:border-red-200 hover:bg-red-50/40 hover:text-red-700"
          >
            <Quote size={12} /> Trích dẫn
          </button>
          <button
            onClick={() => setModal("summary")}
            className="flex flex-1 items-center justify-center gap-1 rounded-xl border border-red-200/70 bg-red-50/80 py-1.5 text-[11px] font-semibold text-red-700 transition hover:bg-red-100"
          >
            <Sparkles size={12} /> Tóm tắt 3 ý
          </button>
        </div>

        <div className="mt-auto space-y-2 pt-3">
          {myRes && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              <p className="flex items-center gap-1.5 font-bold">
                <Ticket size={14} /> Mã đặt chỗ: <span className="font-mono text-sm">{myRes.code}</span>
              </p>
              <p className="mt-1 flex items-center gap-1.5">
                <CalendarClock size={13} /> Nhận sách trước {formatDateTime(myRes.expiresAt)}
              </p>
            </div>
          )}
          {myBorrow && <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 ring-1 ring-red-100">Bạn đang mượn cuốn này.</p>}
          <div className="flex gap-2">
            {isReader && hasPhysical && !myRes && !myBorrow && (
              counts.available > 0 ? (
                <button onClick={() => run(actions.reserve(book.id))} className={`${btnPrimary} flex-1 !px-3 !py-2 !text-xs`}>
                  <Ticket size={14} /> Đặt giữ chỗ ({config.reservationHours}h)
                </button>
              ) : (
                <button
                  onClick={() => run(actions.toggleWaitlist(book.id))}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                    isWaiting ? "bg-amber-100 text-amber-800 hover:bg-amber-200" : "border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                  }`}
                >
                  <BellRing size={14} /> {isWaiting ? "Đang chờ tin" : "Báo khi có sách"}
                </button>
              )
            )}
            {book.hasDigital && (
              <button onClick={() => onRead(book)} className={`${btnSecondary} flex-1 !px-3 !py-2 !text-xs`}>
                <BookOpen size={14} /> {book.access === "restricted" ? `Xem (${config.restrictedPreviewPages} tr.)` : "Đọc bản số"}
              </button>
            )}
          </div>
        </div>
      </div>

      {modal === "cite" && <CitationModal book={book} onClose={() => setModal(null)} />}
      {modal === "summary" && <QuickSummaryModal book={book} onClose={() => setModal(null)} />}
      {modal === "reviews" && <ReviewsModal book={book} onClose={() => setModal(null)} />}
    </article>
  );
}
