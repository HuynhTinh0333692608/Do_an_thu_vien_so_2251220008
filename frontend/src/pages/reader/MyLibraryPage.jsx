import { useState } from "react";
import {
  Archive, BookMarked, CalendarClock, CalendarPlus, CheckCircle2, Clock, FilePlus2, Heart, History, Laptop, Receipt, Search, Sparkles, Ticket, TriangleAlert,
} from "lucide-react";
import BookCard from "../../components/BookCard";
import { EmptyState, PageHeader, Pill, StatCard, Tabs } from "../../components/ui";
import { useLibrary } from "../../context/libraryContext";
import { calcPenalty, formatCountdown, formatDate, formatDateTime, formatVND, readerLimits, useNow } from "../../utils/helpers";
import { btnPrimary, btnSecondary, inputCls, labelCls } from "../../utils/styles";

const REQ_LABELS = {
  PENDING: "Chờ duyệt",
  APPROVED: "Đã duyệt mua",
  ORDERED: "Đã đặt hàng",
  RECEIVED: "Đã nhập kho",
  REJECTED: "Từ chối",
};

const pad2 = (n) => String(n).padStart(2, "0");
const toDateParts = (d) => ({
  date: `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`,
  hour: pad2(d.getHours()),
  minute: pad2(d.getMinutes()),
});

const HOURS = Array.from({ length: 24 }, (_, i) => pad2(i));
const MINUTES = Array.from({ length: 60 }, (_, i) => pad2(i));

/** Phiếu giữ chỗ, sách đang mượn (gia hạn), lịch sử, đề xuất mua sách, phòng máy 90p, yêu thích, phạt, lịch sử tìm kiếm. */
export default function MyLibraryPage({ onRead }) {
  const {
    currentUser, books, reservations, borrows, borrowHistory, penalties, favorites, searchHistory, bookRequests, spaces, myClearance, holidays, config, actions, run,
  } = useLibrary();
  const [tab, setTab] = useState("reserve");
  const [reqForm, setReqForm] = useState({ title: "", author: "", year: "", reason: "" });
  const [slot, setSlot] = useState(() => toDateParts(new Date(Date.now() + 60 * 1000)));
  const [spaceMinutes, setSpaceMinutes] = useState(90);
  const now = useNow(1000);

  const pickQuickOffset = (offsetMin, tomorrowHour = null) => {
    const d = new Date();
    if (tomorrowHour !== null) {
      d.setDate(d.getDate() + 1);
      d.setHours(tomorrowHour, 0, 0, 0);
    } else {
      d.setTime(d.getTime() + offsetMin * 60 * 1000);
    }
    setSlot(toDateParts(d));
  };

  const slotIso = () => {
    const dt = new Date(`${slot.date}T${slot.hour}:${slot.minute}:00`);
    return Number.isNaN(dt.getTime()) ? undefined : dt.toISOString();
  };

  const unpaid = penalties.filter((p) => !p.paid).reduce((s, p) => s + p.amount, 0);
  const selectedHoliday = (holidays || []).find((h) => h.date === slot.date) || null;
  const favs = favorites.map((id) => books.find((b) => b.id === id)).filter(Boolean);
  const { limit, days, renewDays } = readerLimits(currentUser, config);
  const mySpaces = spaces.filter((s) => s.booking?.userId === currentUser.id);

  const submitRequest = async (e) => {
    e.preventDefault();
    if (!reqForm.title.trim()) return run({ ok: false, message: "Vui lòng nhập nhan đề sách đề xuất." });
    const r = await run(
      actions.createBookRequest({
        title: reqForm.title.trim(),
        author: reqForm.author.trim(),
        year: reqForm.year ? Number(reqForm.year) : null,
        reason: reqForm.reason.trim(),
      }),
    );
    if (r.ok) setReqForm({ title: "", author: "", year: "", reason: "" });
  };

  const tabs = [
    { id: "reserve", label: "Đang giữ chỗ", icon: Ticket, badge: reservations.length },
    { id: "borrow", label: "Đang mượn", icon: BookMarked, badge: borrows.length },
    { id: "returned", label: "Lịch sử mượn", icon: Archive, badge: borrowHistory.length },
    { id: "spaces", label: "Phòng máy & Học nhóm", icon: Laptop, badge: mySpaces.length },
    { id: "requests", label: "Đề xuất mua sách", icon: FilePlus2, badge: bookRequests.length },
    { id: "fav", label: "Yêu thích", icon: Heart, badge: favs.length },
    { id: "penalty", label: "Phiếu phạt", icon: Receipt, badge: penalties.filter((p) => !p.paid).length },
    { id: "history", label: "Lịch sử tìm kiếm", icon: History },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <PageHeader
        title="Thư viện của tôi"
        subtitle={`${currentUser.name} · ${currentUser.code}`}
        actions={
          myClearance && (
            <Pill className={myClearance.eligible ? "bg-emerald-50 text-emerald-700 ring-emerald-200 !py-1.5 !px-3" : "bg-amber-50 text-amber-800 ring-amber-200 !py-1.5 !px-3"}>
              <CheckCircle2 size={14} />
              {myClearance.eligible ? "Đủ điều kiện xác nhận ra trường (Không nợ thư viện)" : "Còn sách/phạt chưa hoàn tất nghĩa vụ"}
            </Pill>
          )
        }
      />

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

      {tab === "spaces" && (
        <div className="space-y-5">
          <div className="space-y-4 rounded-3xl border border-red-100 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-extrabold text-slate-900">Chọn thời gian đặt chỗ ngồi / máy tính</p>
                <p className="text-xs text-slate-500">Chọn nhanh 1 chạm hoặc tùy chỉnh ngày, giờ và thời lượng sử dụng</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: "Ngay bây giờ", fn: () => pickQuickOffset(1) },
                  { label: "+15 phút", fn: () => pickQuickOffset(15) },
                  { label: "+30 phút", fn: () => pickQuickOffset(30) },
                  { label: "+1 giờ", fn: () => pickQuickOffset(60) },
                  { label: "Sáng mai 08:00", fn: () => pickQuickOffset(0, 8) },
                ].map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    onClick={q.fn}
                    className="rounded-full border border-red-200 bg-red-50/70 px-3 py-1 text-xs font-bold text-red-700 transition hover:bg-red-600 hover:text-white"
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="lg:col-span-2">
                <label className={labelCls}>Ngày đặt</label>
                <input
                  type="date"
                  value={slot.date}
                  onChange={(e) => setSlot((p) => ({ ...p, date: e.target.value }))}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Giờ bắt đầu</label>
                <select value={slot.hour} onChange={(e) => setSlot((p) => ({ ...p, hour: e.target.value }))} className={inputCls}>
                  {HOURS.map((h) => (
                    <option key={h} value={h}>
                      {h} giờ
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Phút</label>
                <select value={slot.minute} onChange={(e) => setSlot((p) => ({ ...p, minute: e.target.value }))} className={inputCls}>
                  {!MINUTES.includes(slot.minute) && <option value={slot.minute}>{slot.minute} phút</option>}
                  {MINUTES.map((m) => (
                    <option key={m} value={m}>
                      {m} phút
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Thời lượng</label>
                <select value={spaceMinutes} onChange={(e) => setSpaceMinutes(Number(e.target.value))} className={inputCls}>
                  <option value={30}>30 phút</option>
                  <option value={60}>60 phút</option>
                  <option value={90}>90 phút (PC)</option>
                  <option value={120}>120 phút (Phòng)</option>
                </select>
              </div>
            </div>

            {selectedHoliday ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
                <span className="flex items-center gap-2">
                  <TriangleAlert size={16} className="shrink-0 text-rose-600" />
                  <span>
                    <b>Thư viện đóng cửa ngày {selectedHoliday.date.split("-").reverse().join("/")} ({selectedHoliday.name})</b> — Không thể đặt chỗ vào ngày nghỉ lễ. Vui lòng chọn ngày khác!
                  </span>
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs text-amber-900">
                <span>
                  <b>Quy định 5 phút:</b> Sau <b>5 phút</b> kể từ giờ đặt (<b>{slot.hour}:{slot.minute}</b>) mà chưa bấm <b>Check-in</b>, hệ thống tự động hủy đặt và mở trống vị trí trở lại.
                </span>
                <button type="button" onClick={() => actions.refresh()} className={`${btnSecondary} !py-1 !text-xs`}>
                  Làm mới trạng thái
                </button>
              </div>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {spaces.map((s) => {
              const mine = s.booking?.userId === currentUser.id;
              const isBooked = s.booking?.status === "BOOKED";
              const left = s.booking ? (isBooked ? (s.booking.noShowDeadline || 0) - now : s.booking.dueAt - now) : 0;
              return (
                <div key={s.id} className={`rounded-2xl border p-4 shadow-sm transition ${mine ? "border-red-300 bg-red-50/40" : "border-slate-200 bg-white hover:border-red-200"}`}>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-mono text-xs font-extrabold text-red-700">{s.code}</span>
                    <Pill
                      className={
                        isBooked
                          ? "bg-amber-50 text-amber-700 ring-amber-200"
                          : s.booking
                            ? "bg-rose-50 text-rose-700 ring-rose-200"
                            : "bg-emerald-50 text-emerald-700 ring-emerald-200"
                      }
                    >
                      {mine ? (isBooked ? "Đã đặt trước" : "Bạn đang dùng") : isBooked ? "Đã có người đặt" : s.booking ? "Đang sử dụng" : "Còn trống"}
                    </Pill>
                  </div>
                  <p className="font-bold text-slate-900">{s.name}</p>
                  <p className="text-xs text-slate-500">
                    {s.location} · {s.capacity} chỗ
                  </p>
                  {mine ? (
                    <div className="mt-3 space-y-2">
                      {isBooked ? (
                        <>
                          <p className="text-xs text-slate-600">
                            Giờ đặt: <b>{formatDateTime(s.booking.scheduledAt)}</b>
                          </p>
                          <p className={`font-mono text-xs font-extrabold ${left <= 0 ? "text-rose-600" : "text-red-700"}`}>
                            {left > 0 ? `Hạn Check-in (5p): ${formatCountdown(left)}` : "Đã quá 5 phút — bấm Làm mới"}
                          </p>
                          <div className="flex gap-2">
                            <button onClick={() => run(actions.checkinSpace(s.booking.id))} className={`${btnPrimary} flex-1 !py-1.5 !text-xs`}>
                              Check-in
                            </button>
                            <button onClick={() => run(actions.checkoutSpace(s.booking.id))} className={`${btnSecondary} flex-1 !py-1.5 !text-xs`}>
                              Hủy đặt
                            </button>
                          </div>
                        </>
                      ) : (
                        <>
                          <p className="font-mono text-sm font-extrabold text-red-700">Còn lại: {formatCountdown(left)}</p>
                          <button onClick={() => run(actions.checkoutSpace(s.booking.id))} className={`${btnSecondary} w-full !py-1.5 !text-xs`}>
                            Trả chỗ
                          </button>
                        </>
                      )}
                    </div>
                  ) : (
                    <button
                      disabled={!!s.booking || !!selectedHoliday}
                      onClick={() =>
                        run(
                          actions.bookSpace(s.id, {
                            minutes: s.kind === "PC" ? Math.min(spaceMinutes, 90) : spaceMinutes,
                            scheduledAt: slotIso(),
                          }),
                        )
                      }
                      className={`${btnPrimary} mt-3 w-full !py-2 !text-xs`}
                    >
                      {selectedHoliday
                        ? "Thư viện đóng cửa (Nghỉ lễ)"
                        : s.booking
                          ? isBooked
                            ? "Đã có người đặt"
                            : "Đang sử dụng"
                          : `Đặt lúc ${slot.hour}:${slot.minute} (${s.kind === "PC" ? Math.min(spaceMinutes, 90) : spaceMinutes}p)`}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === "requests" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <form onSubmit={submitRequest} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="font-bold text-slate-900">Đề xuất thư viện mua thêm sách</p>
            <div>
              <label className={labelCls}>Nhan đề sách / giáo trình</label>
              <input value={reqForm.title} onChange={(e) => setReqForm({ ...reqForm, title: e.target.value })} placeholder="VD: Thiết kế kiến trúc bền vững" className={inputCls} />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className={labelCls}>Tác giả</label>
                <input value={reqForm.author} onChange={(e) => setReqForm({ ...reqForm, author: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Năm</label>
                <input type="number" value={reqForm.year} onChange={(e) => setReqForm({ ...reqForm, year: e.target.value })} className={inputCls} />
              </div>
            </div>
            <div>
              <label className={labelCls}>Lý do / Môn học phục vụ</label>
              <textarea rows={2} value={reqForm.reason} onChange={(e) => setReqForm({ ...reqForm, reason: e.target.value })} placeholder="Phục vụ đồ án / học phần…" className={inputCls} />
            </div>
            <button type="submit" className={`${btnPrimary} w-full`}>
              Gửi đề xuất
            </button>
          </form>
          <div className="space-y-3 lg:col-span-2">
            {bookRequests.length ? (
              bookRequests.map((r) => (
                <div key={r.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-slate-900">{r.title}</p>
                    <Pill className="bg-blue-50 text-blue-700 ring-blue-200">{REQ_LABELS[r.status] || r.status}</Pill>
                  </div>
                  <p className="text-xs text-slate-500">
                    {[r.author, r.year].filter(Boolean).join(" · ")} · Gửi ngày {formatDate(r.createdAt)}
                  </p>
                  {r.staffNote && <p className="mt-2 rounded-lg bg-slate-50 px-3 py-1.5 text-xs text-slate-700">Phản hồi thư viện: {r.staffNote}</p>}
                </div>
              ))
            ) : (
              <EmptyState icon={FilePlus2} title="Bạn chưa gửi đề xuất sách nào" />
            )}
          </div>
        </div>
      )}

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
