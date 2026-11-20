import { BookOpen, CalendarClock, Heart, Lock, MapPin, Sparkles, Ticket, Unlock } from "lucide-react";
import { CATEGORIES } from "../data/mockData";
import { useLibrary } from "../context/libraryContext";
import { countCopies, formatDateTime, isActiveBorrow, shelfLabel } from "../utils/helpers";
import { btnPrimary, btnSecondary } from "../utils/styles";
import { Pill } from "./ui";

/** Thẻ sách: vị trí kệ, số bản AVAILABLE, nút Giữ chỗ / Đọc bản số. */
export default function BookCard({ book, score, onRead }) {
  const { currentUser, shelves, reservations, borrows, favorites, config, actions, run } = useLibrary();
  const cat = CATEGORIES.find((c) => c.id === book.categoryId);
  const counts = countCopies(book);
  const hasPhysical = counts.total > 0;
  const isFav = (favorites[currentUser.id] || []).includes(book.id);
  const myRes = reservations.find((r) => r.status === "ACTIVE" && r.userId === currentUser.id && r.bookId === book.id);
  const myBorrow = borrows.find((b) => isActiveBorrow(b) && b.userId === currentUser.id && b.bookId === book.id);

  return (
    <article className="animate-fade-up group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg">
      <div className="relative flex h-40 items-center justify-center overflow-hidden">
        {book.coverUrl ? (
          <img src={book.coverUrl} alt={book.title} className="h-full w-full object-cover" />
        ) : (
          <div
            className="flex h-full w-full items-center justify-center"
            style={{ background: `linear-gradient(135deg, hsl(${book.hue} 70% 48%), hsl(${(book.hue + 45) % 360} 70% 28%))` }}
          >
            <BookOpen size={44} className="text-white/80" />
          </div>
        )}
        <button
          onClick={() => actions.toggleFavorite(book.id)}
          className="absolute right-2.5 top-2.5 rounded-full bg-white/90 p-2 shadow hover:scale-110"
          title="Yêu thích"
        >
          <Heart size={16} className={isFav ? "fill-rose-500 text-rose-500" : "text-slate-500"} />
        </button>
        {typeof score === "number" && (
          <span className="absolute left-2.5 top-2.5 flex items-center gap-1 rounded-full bg-violet-600 px-2.5 py-1 text-xs font-bold text-white shadow">
            <Sparkles size={12} /> Tương đồng {Math.round(score * 100)}%
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="mb-2 flex flex-wrap gap-1.5">
          {cat && <Pill className={cat.tone}>{cat.name}</Pill>}
          {book.hasDigital && (
            <Pill className={book.access === "public" ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-amber-50 text-amber-700 ring-amber-200"}>
              {book.access === "public" ? <Unlock size={11} /> : <Lock size={11} />}
              {book.access === "public" ? "Public" : "Internal"}
            </Pill>
          )}
        </div>
        <h3 className="line-clamp-2 text-[15px] font-bold leading-snug text-slate-900">{book.title}</h3>
        <p className="mt-1 text-xs text-slate-500">
          {book.author} · {book.year}
        </p>
        <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-600">{book.summary}</p>

        <div className="mt-3 space-y-1.5 rounded-xl bg-slate-50 p-3 text-xs">
          <p className="flex items-center gap-2 text-slate-700">
            <MapPin size={14} className="shrink-0 text-blue-600" />
            <span className="font-semibold">{shelfLabel(book, shelves)}</span>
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

        <div className="mt-auto space-y-2 pt-4">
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
          {myBorrow && (
            <p className="rounded-xl bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700">Bạn đang mượn cuốn này.</p>
          )}
          <div className="flex gap-2">
            {hasPhysical && !myRes && !myBorrow && (
              <button
                disabled={counts.available === 0}
                onClick={() => run(actions.reserve(book.id))}
                className={`${btnPrimary} flex-1 !px-3 !py-2 !text-xs`}
              >
                <Ticket size={14} />
                {counts.available > 0 ? `Đặt giữ chỗ (${config.reservationHours}h)` : "Hết bản có sẵn"}
              </button>
            )}
            {book.hasDigital && (
              <button onClick={() => onRead(book)} className={`${btnSecondary} flex-1 !px-3 !py-2 !text-xs`}>
                <BookOpen size={14} /> Đọc bản số
              </button>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
