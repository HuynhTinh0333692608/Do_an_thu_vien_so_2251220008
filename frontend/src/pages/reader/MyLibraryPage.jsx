import { useState } from "react";
import { BookMarked, CalendarClock, Clock, Heart, History, Receipt, Sparkles, Search, Ticket, TriangleAlert } from "lucide-react";
import BookCard from "../../components/BookCard";
import { EmptyState, PageHeader, Pill, StatCard, Tabs } from "../../components/ui";
import { useLibrary } from "../../context/libraryContext";
import { calcPenalty, formatCountdown, formatDate, formatDateTime, formatVND, isActiveBorrow, readerLimits, useNow } from "../../utils/helpers";
import { btnSecondary } from "../../utils/styles";

/** Phiếu giữ chỗ (đếm ngược), sách đang mượn, yêu thích, phiếu phạt, lịch sử tìm kiếm. */
export default function MyLibraryPage({ onRead }) {
  const { currentUser, books, reservations, borrows, penalties, favorites, searchHistory, config, actions, run } = useLibrary();
  const [tab, setTab] = useState("reserve");
  const now = useNow(1000);

  const bookOf = (id) => books.find((b) => b.id === id);
  const myRes = reservations.filter((r) => r.userId === currentUser.id && r.status === "ACTIVE");
  const myBorrows = borrows.filter((b) => b.userId === currentUser.id && isActiveBorrow(b));
  const myPen = penalties.filter((p) => p.userId === currentUser.id);
  const unpaid = myPen.filter((p) => !p.paid).reduce((s, p) => s + p.amount, 0);
  const favs = (favorites[currentUser.id] || []).map(bookOf).filter(Boolean);
  const history = searchHistory.filter((h) => h.userId === currentUser.id);
  const { limit, days } = readerLimits(currentUser, config);

  const tabs = [
    { id: "reserve", label: "Đang giữ chỗ", icon: Ticket, badge: myRes.length },
    { id: "borrow", label: "Đang mượn", icon: BookMarked, badge: myBorrows.length },
    { id: "fav", label: "Yêu thích", icon: Heart, badge: favs.length },
    { id: "penalty", label: "Phiếu phạt", icon: Receipt, badge: myPen.filter((p) => !p.paid).length },
    { id: "history", label: "Lịch sử tìm kiếm", icon: History },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <PageHeader title="Thư viện của tôi" subtitle={`${currentUser.name} · ${currentUser.code}`} />

      {currentUser.status === "locked" && (
        <div className="mb-5 flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <TriangleAlert size={18} className="mt-0.5 shrink-0" />
          <p>
            <b>Tài khoản đang bị đình chỉ</b> do vi phạm. Bạn không thể đặt giữ chỗ hay mượn sách cho đến khi thủ thư/Admin mở khóa.
          </p>
        </div>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard icon={BookMarked} label="Hạn mức gộp" value={`${myRes.length + myBorrows.length}/${limit}`} hint={`Tối đa ${limit} cuốn · mượn ${days} ngày`} />
        <StatCard icon={Ticket} label="Phiếu giữ chỗ" value={myRes.length} hint={`Hiệu lực ${config.reservationHours} giờ`} tone="amber" />
        <StatCard icon={Receipt} label="Phạt chưa thanh toán" value={formatVND(unpaid)} hint="Thanh toán tại quầy thủ thư" tone={unpaid ? "rose" : "emerald"} />
      </div>

      <Tabs tabs={tabs} active={tab} onChange={setTab} />

      {tab === "reserve" &&
        (myRes.length ? (
          <div className="grid gap-4 md:grid-cols-2">
            {myRes.map((r) => {
              const book = bookOf(r.bookId);
              const left = r.expiresAt - now;
              return (
                <div key={r.code} className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm">
                  <div className="mb-3 flex items-start justify-between gap-3">
                    <div>
                      <p className="font-bold text-slate-900">{book.title}</p>
                      <p className="text-xs text-slate-500">Mã cá biệt: {r.barcode}</p>
                    </div>
                    <Pill className="bg-amber-50 font-mono text-amber-700 ring-amber-200">{r.code}</Pill>
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-amber-50 px-4 py-3">
                    <span className="flex items-center gap-2 text-xs font-semibold text-amber-800">
                      <Clock size={15} /> Còn lại để nhận sách
                    </span>
                    <span className={`font-mono text-xl font-extrabold ${left <= 0 ? "text-rose-600" : "text-amber-700"}`}>{formatCountdown(left)}</span>
                  </div>
                  <p className="mt-2 text-xs text-slate-500">Hạn nhận: {formatDateTime(r.expiresAt)} · Mang mã này đến quầy thủ thư.</p>
                  <button onClick={() => run(actions.cancelReservation(r.code))} className={`${btnSecondary} mt-3 !py-2 !text-xs`}>
                    Hủy giữ chỗ
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState icon={Ticket} title="Bạn chưa giữ chỗ cuốn nào" hint="Vào Khám phá sách và bấm “Đặt giữ chỗ”." />
        ))}

      {tab === "borrow" &&
        (myBorrows.length ? (
          <div className="grid gap-4 md:grid-cols-2">
            {myBorrows.map((b) => {
              const book = bookOf(b.bookId);
              const late = now > b.dueAt;
              const est = calcPenalty({ borrow: b, book, condition: "ok", config, now });
              return (
                <div key={b.id} className={`rounded-2xl border bg-white p-5 shadow-sm ${late ? "border-rose-200" : "border-slate-200"}`}>
                  <div className="mb-3 flex items-start justify-between gap-3">
                    <div>
                      <p className="font-bold text-slate-900">{book.title}</p>
                      <p className="text-xs text-slate-500">
                        Phiếu {b.id} · Mã cá biệt {b.barcode}
                      </p>
                    </div>
                    <Pill className={late ? "bg-rose-50 text-rose-700 ring-rose-200" : "bg-blue-50 text-blue-700 ring-blue-200"}>{late ? "Quá hạn" : "Đang mượn"}</Pill>
                  </div>
                  <p className="flex items-center gap-2 text-sm text-slate-700">
                    <CalendarClock size={15} /> Mượn {formatDate(b.borrowedAt)} → hạn trả <b className={late ? "text-rose-600" : ""}>{formatDate(b.dueAt)}</b>
                  </p>
                  {late && (
                    <p className="mt-2 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                      Trễ {est.overdueDays} ngày · phạt tạm tính {formatVND(est.total)}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState icon={BookMarked} title="Bạn chưa mượn cuốn nào" hint="Đặt giữ chỗ rồi nhận sách tại quầy." />
        ))}

      {tab === "fav" &&
        (favs.length ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {favs.map((b) => (
              <BookCard key={b.id} book={b} onRead={onRead} />
            ))}
          </div>
        ) : (
          <EmptyState icon={Heart} title="Chưa có sách yêu thích" hint="Bấm biểu tượng trái tim trên thẻ sách." />
        ))}

      {tab === "penalty" &&
        (myPen.length ? (
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Mã</th>
                  <th className="px-4 py-3">Sách</th>
                  <th className="px-4 py-3">Lý do</th>
                  <th className="px-4 py-3 text-right">Số tiền</th>
                  <th className="px-4 py-3">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {myPen.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-mono text-xs">{p.id}</td>
                    <td className="px-4 py-3">{bookOf(p.bookId)?.title}</td>
                    <td className="px-4 py-3 text-slate-600">{p.reason}</td>
                    <td className="px-4 py-3 text-right font-semibold">{formatVND(p.amount)}</td>
                    <td className="px-4 py-3">
                      <Pill className={p.paid ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-rose-50 text-rose-700 ring-rose-200"}>{p.paid ? "Đã thanh toán" : "Chưa thanh toán"}</Pill>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon={Receipt} title="Bạn không có phiếu phạt nào" />
        ))}

      {tab === "history" &&
        (history.length ? (
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            {history.map((h) => (
              <li key={h.id} className="flex items-center gap-3 px-5 py-3.5 text-sm">
                {h.mode === "semantic" ? <Sparkles size={16} className="text-violet-600" /> : <Search size={16} className="text-slate-400" />}
                <span className="flex-1 font-medium text-slate-800">{h.query}</span>
                <span className="text-xs text-slate-500">{h.results} kết quả</span>
                <span className="text-xs text-slate-400">{formatDateTime(h.at)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={History} title="Chưa có lịch sử tìm kiếm" />
        ))}
    </div>
  );
}
