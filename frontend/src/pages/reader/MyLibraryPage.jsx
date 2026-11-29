import { useState } from "react";
import { BookMarked, CalendarClock, CalendarPlus, Clock, Heart, History, Receipt, Sparkles, Search, Ticket, TriangleAlert, Archive } from "lucide-react";
import BookCard from "../../components/BookCard";
import { EmptyState, PageHeader, Pill, StatCard, Tabs } from "../../components/ui";
import { useLibrary } from "../../context/libraryContext";
import { calcPenalty, formatCountdown, formatDate, formatDateTime, formatVND, readerLimits, useNow } from "../../utils/helpers";
import { btnPrimary, btnSecondary } from "../../utils/styles";

/** Phiếu giữ chỗ, sách đang mượn (kèm gia hạn trực tuyến), lịch sử đã trả, yêu thích, phiếu phạt, lịch sử tìm kiếm. */
export default function MyLibraryPage({ onRead }) {
  const { currentUser, books, reservations, borrows, borrowHistory, penalties, favorites, searchHistory, holidays, config, actions, run } = useLibrary();
  const [tab, setTab] = useState("reserve");
  const now = useNow(1000);

  const unpaid = penalties.filter((p) => !p.paid).reduce((s, p) => s + p.amount, 0);
  const favs = favorites.map((id) => books.find((b) => b.id === id)).filter(Boolean);
  const { limit, days, renewDays } = readerLimits(currentUser, config);

  const tabs = [
    { id: "reserve", label: "Đang giữ chỗ", icon: Ticket, badge: reservations.length },
    { id: "borrow", label: "Đang mượn", icon: BookMarked, badge: borrows.length },
    { id: "returned", label: "Lịch sử mượn", icon: Archive, badge: borrowHistory.length },
    { id: "fav", label: "Yêu thích", icon: Heart, badge: favs.length },
    { id: "penalty", label: "Phiếu phạt", icon: Receipt, badge: penalties.filter((p) => !p.paid).length },
    { id: "history", label: "Lịch sử tìm kiếm", icon: History },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <PageHeader title="Thư viện của tôi" subtitle={`${currentUser.name} · ${currentUser.code}`} />

      {currentUser.status === "locked" && (
        <div className="mb-5 flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <TriangleAlert size={18} className="mt-0.5 shrink-0" />
          <p>
            <b>Tài khoản đang bị đình chỉ</b>
            {currentUser.lockedUntil ? ` đến ngày ${formatDate(currentUser.lockedUntil)}` : ""}
            {currentUser.lockReason ? ` (${currentUser.lockReason})` : ""}. Bạn không thể đặt giữ chỗ, gia hạn hay đọc tài liệu số.
          </p>
        </div>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard icon={BookMarked} label="Hạn mức gộp" value={`${reservations.length + borrows.length}/${limit}`} hint={`Tối đa ${limit} cuốn · ${days} ngày (+${renewDays} ngày gia hạn)`} />
        <StatCard icon={Ticket} label="Phiếu giữ chỗ" value={reservations.length} hint={`Hiệu lực ${config.reservationHours} giờ`} tone="amber" />
        <StatCard icon={Receipt} label="Phạt chưa thanh toán" value={formatVND(unpaid)} hint="Thanh toán tại quầy thủ thư" tone={unpaid ? "rose" : "emerald"} />
      </div>

      <Tabs tabs={tabs} active={tab} onChange={setTab} />

      {tab === "reserve" &&
        (reservations.length ? (
          <div className="grid gap-4 md:grid-cols-2">
            {reservations.map((r) => {
              const left = r.expiresAt - now;
              return (
                <div key={r.code} className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm">
                  <div className="mb-3 flex items-start justify-between gap-3">
                    <div>
                      <p className="font-bold text-slate-900">{r.bookTitle}</p>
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
        (borrows.length ? (
          <div className="grid gap-4 md:grid-cols-2">
            {borrows.map((b) => {
              const late = now > b.dueAt;
              const est = calcPenalty({ borrow: b, condition: "ok", config, now, holidays });
              const canRenew = !late && (b.renewedCount || 0) < config.maxRenewals && unpaid === 0 && currentUser.status === "active";
              return (
                <div key={b.id} className={`rounded-2xl border bg-white p-5 shadow-sm ${late ? "border-rose-200" : "border-slate-200"}`}>
                  <div className="mb-3 flex items-start justify-between gap-3">
                    <div>
                      <p className="font-bold text-slate-900">{b.bookTitle}</p>
                      <p className="text-xs text-slate-500">
                        Phiếu {b.id} · Mã cá biệt {b.barcode}
                      </p>
                    </div>
                    <div className="flex gap-1.5">
                      {b.renewedCount > 0 && <Pill className="bg-violet-50 text-violet-700 ring-violet-200">Đã gia hạn ({b.renewedCount})</Pill>}
                      <Pill className={late ? "bg-rose-50 text-rose-700 ring-rose-200" : "bg-blue-50 text-blue-700 ring-blue-200"}>{late ? "Quá hạn" : "Đang mượn"}</Pill>
                    </div>
                  </div>
                  <p className="flex items-center gap-2 text-sm text-slate-700">
                    <CalendarClock size={15} /> Mượn {formatDate(b.borrowedAt)} → hạn trả <b className={late ? "text-rose-600" : ""}>{formatDate(b.dueAt)}</b>
                  </p>
                  {late && (
                    <p className="mt-2 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                      {est.lecturerLate
                        ? `Trễ ${est.overdueDays} ngày (ghi nhận vi phạm định kỳ cho Giảng viên)`
                        : `Trễ ${est.overdueDays} ngày · phạt tạm tính ${formatVND(est.total)}`}
                    </p>
                  )}
                  <div className="mt-3 flex items-center justify-between">
                    <button
                      disabled={!canRenew}
                      onClick={() => run(actions.renewBorrow(b.id))}
                      title={
                        late
                          ? "Sách đã quá hạn"
                          : b.renewedCount >= config.maxRenewals
                            ? `Đã gia hạn tối đa ${config.maxRenewals} lần`
                            : `Gia hạn thêm ${renewDays} ngày (yêu cầu đầu sách còn bản sao rảnh)`
                      }
                      className={`${btnPrimary} !px-3 !py-1.5 !text-xs`}
                    >
                      <CalendarPlus size={14} /> Gia hạn (+{renewDays} ngày)
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState icon={BookMarked} title="Bạn chưa mượn cuốn nào" hint="Đặt giữ chỗ rồi nhận sách tại quầy." />
        ))}

      {tab === "returned" &&
        (borrowHistory.length ? (
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Phiếu</th>
                  <th className="px-4 py-3">Sách</th>
                  <th className="px-4 py-3">Ngày mượn</th>
                  <th className="px-4 py-3">Ngày trả</th>
                  <th className="px-4 py-3">Tình trạng</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {borrowHistory.map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-3 font-mono text-xs">{b.id}</td>
                    <td className="px-4 py-3 font-medium">{b.bookTitle}</td>
                    <td className="px-4 py-3 text-slate-600">{formatDate(b.borrowedAt)}</td>
                    <td className="px-4 py-3 text-slate-600">{formatDate(b.returnedAt)}</td>
                    <td className="px-4 py-3">
                      <Pill className={b.condition === "ok" ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-amber-50 text-amber-700 ring-amber-200"}>
                        {b.condition === "ok" ? "Nguyên vẹn" : b.condition === "damaged" ? "Hư hỏng" : "Mất sách"}
                      </Pill>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon={Archive} title="Chưa có lịch sử trả sách" />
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
        (penalties.length ? (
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
                {penalties.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-mono text-xs">{p.id}</td>
                    <td className="px-4 py-3">{p.bookTitle}</td>
                    <td className="px-4 py-3 text-slate-600">{p.reason}</td>
                    <td className="px-4 py-3 text-right font-semibold">{formatVND(p.amount)}</td>
                    <td className="px-4 py-3">
                      <Pill className={p.paid ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-rose-50 text-rose-700 ring-rose-200"}>
                        {p.amount === 0 ? "Đã ghi nhận" : p.paid ? "Đã thanh toán" : "Chưa thanh toán"}
                      </Pill>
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
        (searchHistory.length ? (
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            {searchHistory.map((h) => (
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
