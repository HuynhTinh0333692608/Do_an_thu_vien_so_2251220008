import { useCallback, useEffect, useState } from "react";
import {
  Archive, Award, BookMarked, BookOpen, CalendarClock, CalendarPlus, Camera, CheckCircle2, Clock, Copy, CreditCard, FilePlus2, FileUp, Heart, History, Laptop, QrCode, Receipt, Search, Send, Sparkles, Ticket, TriangleAlert,
} from "lucide-react";
import BarcodeScannerModal from "../../components/BarcodeScannerModal";
import BookCard from "../../components/BookCard";
import { EmptyState, Modal, PageHeader, Pill, StatCard, Tabs } from "../../components/ui";
import { useLibrary } from "../../context/libraryContext";
import { api } from "../../services/api";
import { ACCESS_META, calcPenalty, formatCountdown, formatDate, formatDateTime, formatVND, readerLimits, useNow } from "../../utils/helpers";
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
    currentUser, books, categories, reservations, borrows, borrowHistory, penalties, favorites, searchHistory, bookRequests, spaces, myClearance, holidays, config, actions, run, notify,
  } = useLibrary();
  const [tab, setTab] = useState("reserve");
  const [reqForm, setReqForm] = useState({ title: "", author: "", year: "", reason: "" });
  const [slot, setSlot] = useState(() => toDateParts(new Date(Date.now() + 60 * 1000)));
  const [spaceMinutes, setSpaceMinutes] = useState(90);
  const [qrInput, setQrInput] = useState("");
  const [qrCamOpen, setQrCamOpen] = useState(false);
  const [qrMsg, setQrMsg] = useState(null);
  const [payPenaltyModal, setPayPenaltyModal] = useState(null);
  const [sendingPenaltyVerify, setSendingPenaltyVerify] = useState(false);
  const [mySubs, setMySubs] = useState({ approvedUploadsCount: 0, restrictedReadCredits: 0, nextRewardRemaining: 3, items: [] });
  const [myUnlocks, setMyUnlocks] = useState({ approvedBookIds: [], pendingBookIds: [] });
  const [seatPicks, setSeatPicks] = useState({});
  const [qrSeats, setQrSeats] = useState(1);
  const [rewardQuery, setRewardQuery] = useState("");
  const [pickingId, setPickingId] = useState(null);
  const [subForm, setSubForm] = useState({
    title: "",
    author: currentUser.name || "",
    year: String(new Date().getFullYear()),
    categoryId: "",
    summary: "",
    access: "internal",
    digitalPrice: 0,
    file: null,
  });
  const [submittingDoc, setSubmittingDoc] = useState(false);
  const now = useNow(1000);

  const loadMySubs = useCallback(async () => {
    try {
      const [r, u] = await Promise.all([api.get("/books/submissions/mine"), api.get("/digital/my-unlocks")]);
      if (r) setMySubs(r);
      if (u) setMyUnlocks(u);
    } catch {
      /* bỏ qua */
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api.get("/books/submissions/mine").catch(() => null),
      api.get("/digital/my-unlocks").catch(() => null),
    ]).then(([r, u]) => {
      if (cancelled) return;
      if (r) setMySubs(r);
      if (u) setMyUnlocks(u);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const pickRewardDoc = async (book) => {
    setPickingId(book.id);
    try {
      const res = await api.post(`/digital/${book.id}/unlock`, { mode: "credit" });
      notify(res.message, "success");
      await loadMySubs();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setPickingId(null);
    }
  };

  const extractSpaceCode = (raw) => {
    const s = String(raw || "").trim();
    try {
      const u = new URL(s);
      const q = u.searchParams.get("qr_space");
      if (q) return q.trim().toUpperCase();
    } catch {
      /* không phải URL */
    }
    return s.toUpperCase();
  };

  const doQrCheckin = async (codeOverride, seatsOverride) => {
    const raw = codeOverride !== undefined ? codeOverride : qrInput;
    const code = extractSpaceCode(raw);
    if (!code) {
      setQrCamOpen(true);
      return;
    }
    const chosenSeats = Math.max(1, Number(seatsOverride ?? qrSeats) || 1);
    setQrMsg(null);
    try {
      const res = await api.post("/operations/spaces/qr-checkin", {
        spaceCode: code,
        minutes: spaceMinutes,
        seats: chosenSeats,
      });
      setQrMsg({ ok: true, warn: res.mustReturnEarly, text: res.message });
      notify(res.message, res.mustReturnEarly ? "warning" : "success");
      setQrInput("");
      setQrSeats(1);
      await actions.refresh();
    } catch (err) {
      setQrMsg({ ok: false, text: err.message });
      notify(err.message, "error");
    }
  };

  const submitDigitalDoc = async (e) => {
    e.preventDefault();
    if (!subForm.title.trim()) return notify("Vui lòng nhập nhan đề tài liệu.", "error");
    if (!subForm.file) return notify("Vui lòng chọn tệp PDF hoặc Word (.docx).", "error");
    setSubmittingDoc(true);
    try {
      const fd = new FormData();
      fd.append("title", subForm.title.trim());
      fd.append("author", subForm.author.trim());
      if (subForm.year) fd.append("year", subForm.year);
      fd.append("summary", subForm.summary.trim());
      if (subForm.categoryId) fd.append("category_id", subForm.categoryId);
      fd.append("access_level", subForm.access);
      if (subForm.access === "restricted") fd.append("digital_price", String(Number(subForm.digitalPrice) || 20000));
      fd.append("file", subForm.file);
      const res = await api.upload("/books/submissions", fd);
      notify(res.message, "success");
      setSubForm({
        title: "",
        author: currentUser.name || "",
        year: String(new Date().getFullYear()),
        categoryId: "",
        summary: "",
        access: "internal",
        digitalPrice: 20000,
        file: null,
      });
      await loadMySubs();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setSubmittingDoc(false);
    }
  };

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
    { id: "spaces", label: "Phòng máy & QR Check-in", icon: Laptop, badge: mySpaces.length },
    { id: "contribute", label: "Đóng góp tài liệu số", icon: FileUp, badge: mySubs.items.length },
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
                  <b>Quy định 5 phút:</b> Sau <b>5 phút</b> kể từ giờ đặt (<b>{slot.hour}:{slot.minute}</b>) mà chưa bấm <b>Check-in</b>, hệ thống tự động hủy đặt.{" "}
                  {currentUser.type === "lecturer" ? (
                    <b className="text-emerald-700">Tài khoản Giảng viên: Không giới hạn số lượng đặt chỗ.</b>
                  ) : (
                    <span>
                      <b>Hạn mức Sinh viên:</b> Đang giữ <b>{mySpaces.length}/2</b> vị trí (tối đa 1 máy tính, 1 phòng học nhóm, 1 tủ đồ).
                    </span>
                  )}
                </span>
                <button type="button" onClick={() => actions.refresh()} className={`${btnSecondary} !py-1 !text-xs`}>
                  Làm mới trạng thái
                </button>
              </div>
            )}
          </div>

          {/* Check-in nhanh bằng mã QR dán trên bàn */}
          <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="rounded-xl bg-indigo-600 p-2 text-white">
                  <QrCode size={18} />
                </span>
                <div>
                  <p className="text-sm font-extrabold text-slate-900">Quét / Nhập mã QR dán trên bàn để Check-in tại chỗ</p>
                  <p className="text-xs text-slate-600">
                    Dùng camera điện thoại quét QR dán trên bàn máy tính, hoặc nhập mã bàn (VD: <b>PC-01</b>). Nếu bàn có lịch đặt sau đó, hệ thống tự thông báo giờ hoàn trả.
                  </p>
                </div>
              </div>
              <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                <input
                  value={qrInput}
                  onChange={(e) => setQrInput(e.target.value)}
                  placeholder="Nhập mã (VD: PC-01, ROOM-02)"
                  className={`${inputCls} !w-48 font-mono uppercase`}
                />
                {(() => {
                  const matched = spaces.find((x) => x.code.toUpperCase() === qrInput.trim().toUpperCase());
                  if (matched && (matched.capacity || 1) > 1 && (matched.availableSeats ?? matched.capacity) > 0) {
                    const maxS = matched.availableSeats ?? matched.capacity;
                    return (
                      <select
                        value={Math.min(qrSeats, maxS)}
                        onChange={(e) => setQrSeats(Number(e.target.value))}
                        className={`${inputCls} !w-28 !text-xs font-bold`}
                        title="Chọn số chỗ cần Check-in"
                      >
                        {Array.from({ length: maxS }, (_, i) => i + 1).map((n) => (
                          <option key={n} value={n}>
                            {n} chỗ
                          </option>
                        ))}
                      </select>
                    );
                  }
                  return null;
                })()}
                <button type="button" onClick={() => setQrCamOpen(true)} className={btnPrimary}>
                  <Camera size={15} /> Quét QR bằng Camera
                </button>
                {qrInput.trim() && (
                  <button type="button" onClick={() => doQrCheckin()} className={btnSecondary}>
                    <QrCode size={15} /> Check-in mã
                  </button>
                )}
              </div>
            </div>
            {qrMsg && (
              <div className={`mt-3 rounded-xl px-3.5 py-2.5 text-xs font-semibold ${qrMsg.ok ? (qrMsg.warn ? "bg-amber-100 text-amber-900" : "bg-emerald-100 text-emerald-900") : "bg-rose-100 text-rose-800"}`}>
                {qrMsg.text}
              </div>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {spaces.map((s) => {
              const myBk = s.myBooking || (s.booking?.userId === currentUser.id ? s.booking : null);
              const mine = !!myBk;
              const isMulti = (s.capacity || 1) > 1;
              const avail = s.availableSeats ?? (s.booking ? 0 : s.capacity || 1);
              const used = s.usedSeats ?? Math.max(0, (s.capacity || 1) - avail);
              const isBooked = (myBk || s.booking)?.status === "BOOKED";
              const left = myBk ? (myBk.status === "BOOKED" ? (myBk.noShowDeadline || 0) - now : myBk.dueAt - now) : 0;
              const chosenSeats = Math.min(Math.max(1, seatPicks[s.id] || 1), Math.max(1, avail));
              const isFull = avail <= 0;

              let pillCls = "bg-emerald-50 text-emerald-700 ring-emerald-200";
              let pillText = "Còn trống";
              if (mine) {
                pillCls = myBk.status === "BOOKED" ? "bg-amber-50 text-amber-700 ring-amber-200" : "bg-red-50 text-red-700 ring-red-200";
                pillText = isMulti
                  ? `${myBk.status === "BOOKED" ? "Đã đặt" : "Bạn dùng"} ${myBk.seats || 1} chỗ`
                  : myBk.status === "BOOKED"
                    ? "Đã đặt trước"
                    : "Bạn đang dùng";
              } else if (isMulti && used > 0 && avail > 0) {
                pillCls = "bg-sky-50 text-sky-700 ring-sky-200";
                pillText = `Còn ${avail}/${s.capacity} chỗ`;
              } else if (isFull) {
                pillCls = isBooked ? "bg-amber-50 text-amber-700 ring-amber-200" : "bg-rose-50 text-rose-700 ring-rose-200";
                pillText = isMulti ? `Kín chỗ (${used}/${s.capacity})` : isBooked ? "Đã có người đặt" : "Đang sử dụng";
              }

              return (
                <div key={s.id} className={`rounded-2xl border p-4 shadow-sm transition ${mine ? "border-red-300 bg-red-50/40" : "border-slate-200 bg-white hover:border-red-200"}`}>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-extrabold text-red-700">{s.code}</span>
                    <Pill className={pillCls}>{pillText}</Pill>
                  </div>
                  <p className="font-bold text-slate-900">{s.name}</p>
                  <p className="text-xs text-slate-500">
                    {s.location} · {s.capacity} chỗ
                  </p>

                  {isMulti && (
                    <div className="mt-2 rounded-xl bg-slate-50 px-2.5 py-2 text-[11px]">
                      <div className="flex items-center justify-between font-semibold text-slate-700">
                        <span>Đã dùng: {used}/{s.capacity}</span>
                        <span className={avail > 0 ? "text-emerald-700" : "text-rose-600"}>
                          Còn trống: {avail} chỗ
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                        <div
                          className={`h-full rounded-full transition-all ${avail === 0 ? "bg-rose-500" : used > 0 ? "bg-sky-600" : "bg-emerald-500"}`}
                          style={{ width: `${Math.min(100, Math.round((used / (s.capacity || 1)) * 100))}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {mine ? (
                    <div className="mt-3 space-y-2">
                      {myBk.status === "BOOKED" ? (
                        <>
                          <p className="text-xs text-slate-600">
                            Giờ đặt: <b>{formatDateTime(myBk.scheduledAt)}</b>
                            {isMulti ? ` (${myBk.seats || 1} chỗ)` : ""}
                          </p>
                          <p className={`font-mono text-xs font-extrabold ${left <= 0 ? "text-rose-600" : "text-red-700"}`}>
                            {left > 0 ? `Hạn Check-in (5p): ${formatCountdown(left)}` : "Đã quá 5 phút — bấm Làm mới"}
                          </p>
                          <div className="flex gap-2">
                            <button onClick={() => run(actions.checkinSpace(myBk.id))} className={`${btnPrimary} flex-1 !py-1.5 !text-xs`}>
                              Check-in
                            </button>
                            <button onClick={() => run(actions.checkoutSpace(myBk.id))} className={`${btnSecondary} flex-1 !py-1.5 !text-xs`}>
                              Hủy đặt
                            </button>
                          </div>
                        </>
                      ) : (
                        <>
                          <p className="font-mono text-sm font-extrabold text-red-700">Còn lại: {formatCountdown(left)}</p>
                          <button onClick={() => run(actions.checkoutSpace(myBk.id))} className={`${btnSecondary} w-full !py-1.5 !text-xs`}>
                            {isMulti ? `Trả ${myBk.seats || 1} chỗ` : "Trả chỗ"}
                          </button>
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="mt-3 space-y-2">
                      {isMulti && avail > 0 && !selectedHoliday && (
                        <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs">
                          <span className="font-semibold text-slate-600">Số chỗ muốn lấy:</span>
                          <select
                            value={chosenSeats}
                            onChange={(e) => setSeatPicks((p) => ({ ...p, [s.id]: Number(e.target.value) }))}
                            className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-slate-900 outline-none focus:border-red-500"
                          >
                            {Array.from({ length: avail }, (_, i) => i + 1).map((n) => (
                              <option key={n} value={n}>
                                {n} / {avail} chỗ trống
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      <button
                        disabled={isFull || !!selectedHoliday}
                        onClick={() =>
                          run(
                            actions.bookSpace(s.id, {
                              minutes: s.kind === "PC" ? Math.min(spaceMinutes, 90) : spaceMinutes,
                              scheduledAt: slotIso(),
                              seats: isMulti ? chosenSeats : 1,
                            }),
                          )
                        }
                        className={`${btnPrimary} w-full !py-2 !text-xs`}
                      >
                        {selectedHoliday
                          ? "Thư viện đóng cửa (Nghỉ lễ)"
                          : isFull
                            ? isMulti
                              ? `Đã kín chỗ (${used}/${s.capacity})`
                              : isBooked
                                ? "Đã có người đặt"
                                : "Đang sử dụng"
                            : `Đặt lúc ${slot.hour}:${slot.minute}${isMulti ? ` (${chosenSeats} chỗ)` : ` (${s.kind === "PC" ? Math.min(spaceMinutes, 90) : spaceMinutes}p)`}`}
                      </button>
                      {!selectedHoliday && (!isFull || (!isMulti && isBooked)) && (
                        <button
                          type="button"
                          onClick={() => doQrCheckin(s.code, isMulti ? chosenSeats : 1)}
                          className={`${btnSecondary} w-full !py-1.5 !text-xs`}
                        >
                          <QrCode size={13} /> Check-in tại chỗ{isMulti ? ` (${chosenSeats} chỗ)` : ` (QR ${s.code})`}
                        </button>
                      )}
                    </div>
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
              <textarea rows={2} value={reqForm.reason} onChange={(e) => setReqForm({ ...reqForm, reason: e.target.value })} placeholder="Phục vụ đồ án / học phần (hoặc bấm chọn nhanh bên dưới)…" className={inputCls} />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {[
                  "Phục vụ giảng dạy học phần chuyên ngành",
                  "Bổ sung giáo trình chính khóa theo đề cương",
                  "Tài liệu tham khảo Đồ án tốt nghiệp / NCKH",
                  "Nhu cầu sinh viên mượn cao – kho hiện thiếu bản",
                  "Cập nhật ấn bản mới nhất theo chương trình đào tạo",
                  "Phục vụ ôn thi và thực hành chuyên môn",
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setReqForm({ ...reqForm, reason: preset })}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                      reqForm.reason === preset
                        ? "border-red-600 bg-red-700 text-white"
                        : "border-slate-200 bg-slate-50 text-slate-600 hover:border-red-300 hover:bg-red-50 hover:text-red-800"
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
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
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full min-w-[680px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Mã</th>
                  <th className="px-4 py-3">Sách</th>
                  <th className="px-4 py-3">Lý do</th>
                  <th className="px-4 py-3 text-right">Số tiền</th>
                  <th className="px-4 py-3">Trạng thái</th>
                  <th className="px-4 py-3 text-right">Thanh toán online</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {penalties.map((p) => {
                  const st = p.paymentStatus || (p.paid ? "PAID" : "UNPAID");
                  return (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-mono text-xs font-bold">{p.id}</td>
                      <td className="px-4 py-3">{p.bookTitle}</td>
                      <td className="px-4 py-3 text-slate-600">{p.reason}</td>
                      <td className="px-4 py-3 text-right font-semibold text-red-700">{formatVND(p.amount)}</td>
                      <td className="px-4 py-3">
                        <Pill
                          className={
                            p.paid || p.amount === 0
                              ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
                              : st === "PENDING_VERIFY"
                                ? "bg-sky-50 text-sky-700 ring-sky-200"
                                : st === "REJECTED"
                                  ? "bg-amber-50 text-amber-800 ring-amber-200"
                                  : "bg-rose-50 text-rose-700 ring-rose-200"
                          }
                        >
                          {p.amount === 0
                            ? "Đã ghi nhận"
                            : p.paid
                              ? "Đã thanh toán"
                              : st === "PENDING_VERIFY"
                                ? "Chờ Thủ thư xác thực CK"
                                : st === "REJECTED"
                                  ? "CK chưa khớp — thử lại"
                                  : "Chưa thanh toán"}
                        </Pill>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {!p.paid && p.amount > 0 ? (
                          <button
                            onClick={() => setPayPenaltyModal(p)}
                            className={`${st === "PENDING_VERIFY" ? btnSecondary : btnPrimary} !px-3 !py-1.5 !text-xs`}
                          >
                            <CreditCard size={14} /> {st === "PENDING_VERIFY" ? "Xem QR / Xác thực lại" : "Chuyển khoản QR"}
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon={Receipt} title="Bạn không có phiếu phạt nào" />
        ))}

      {tab === "contribute" && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 to-red-50 p-5 shadow-sm">
            <div className="flex items-start gap-3">
              <span className="rounded-xl bg-amber-500 p-2.5 text-white shadow-sm">
                <Award size={20} />
              </span>
              <div>
                <p className="text-sm font-extrabold text-slate-900">Đóng góp báo cáo & tài liệu số tham khảo — Nhận 5 lượt đọc tài liệu Hạn chế!</p>
                <p className="mt-0.5 text-xs text-slate-600">
                  Mỗi khi sinh viên đăng tài liệu và được Thủ thư phê duyệt đủ <b>3 lần</b>, hệ thống tự động cộng <b>+5 lượt đọc toàn văn tài liệu Hạn chế</b> miễn phí.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 text-xs font-bold">
              <span className="rounded-xl bg-white px-3 py-2 text-slate-800 ring-1 ring-slate-200">
                Đã duyệt: <b className="text-red-700">{mySubs.approvedUploadsCount}</b> bài (còn <b>{mySubs.nextRewardRemaining}</b> bài nhận thưởng)
              </span>
              <span className="rounded-xl bg-emerald-600 px-3 py-2 text-white">
                Lượt đọc Hạn chế miễn phí: {mySubs.restrictedReadCredits}
              </span>
            </div>
          </div>

          {/* Khi có lượt thưởng (hoặc đã mở khóa tài liệu Hạn chế): hiện khung tìm kiếm & chọn 5 tài liệu Hạn chế để đọc toàn văn */}
          {(mySubs.restrictedReadCredits > 0 || myUnlocks.approvedBookIds.length > 0) && (
            <div className="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-extrabold text-emerald-950">
                    Tìm kiếm & lựa chọn tài liệu Hạn chế để đọc toàn văn ({mySubs.restrictedReadCredits} lượt miễn phí còn lại)
                  </p>
                  <p className="text-xs text-emerald-800">
                    Chọn bất kỳ báo cáo / tài liệu Hạn chế nào bên dưới để mở khóa đọc đầy đủ 100% nội dung.
                  </p>
                </div>
                <div className="relative w-full sm:w-72">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    value={rewardQuery}
                    onChange={(e) => setRewardQuery(e.target.value)}
                    placeholder="Tìm tài liệu Hạn chế theo tên, tác giả…"
                    className={`${inputCls} !pl-9 !py-2 !text-xs`}
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {books
                  .filter((b) => b.hasDigital && b.access === "restricted")
                  .filter((b) => !rewardQuery.trim() || `${b.title} ${b.author}`.toLowerCase().includes(rewardQuery.toLowerCase()))
                  .map((b) => {
                    const isUnlocked = myUnlocks.approvedBookIds.includes(b.id) || b.submittedById === currentUser.id;
                    return (
                      <div key={b.id} className="flex flex-col justify-between rounded-xl border border-emerald-200/80 bg-white p-3.5 shadow-xs">
                        <div>
                          <p className="line-clamp-2 text-xs font-bold text-slate-900">{b.title}</p>
                          <p className="mt-1 text-[11px] text-slate-500">
                            {b.author || "Chưa rõ tác giả"} · {b.pageCount ? `${b.pageCount} trang` : "Tài liệu số"}
                          </p>
                        </div>
                        <div className="mt-3 flex items-center justify-between gap-2">
                          {isUnlocked ? (
                            <button onClick={() => onRead(b)} className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700">
                              <BookOpen size={13} /> Đọc toàn văn ngay
                            </button>
                          ) : (
                            <button
                              disabled={mySubs.restrictedReadCredits <= 0 || pickingId === b.id}
                              onClick={() => pickRewardDoc(b)}
                              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-red-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-800 disabled:opacity-40"
                            >
                              <Award size={13} /> {pickingId === b.id ? "Đang mở…" : "Chọn đọc toàn văn (-1 lượt)"}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          <form onSubmit={submitDigitalDoc} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <p className="font-bold text-slate-900">Đăng tải tài liệu số / báo cáo tham khảo (PDF hoặc Word .docx)</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={labelCls}>Nhan đề tài liệu / báo cáo *</label>
                <input value={subForm.title} onChange={(e) => setSubForm({ ...subForm, title: e.target.value })} placeholder="VD: Báo cáo Đồ án Mạng máy tính..." className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Tác giả</label>
                <input value={subForm.author} onChange={(e) => setSubForm({ ...subForm, author: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Chuyên ngành</label>
                <select value={subForm.categoryId} onChange={(e) => setSubForm({ ...subForm, categoryId: e.target.value })} className={inputCls}>
                  <option value="">-- Chọn chuyên ngành --</option>
                  {(categories || []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Năm thực hiện</label>
                <input type="number" value={subForm.year} onChange={(e) => setSubForm({ ...subForm, year: e.target.value })} className={inputCls} />
              </div>
            </div>
            <div>
              <label className={labelCls}>Mô tả / Tóm tắt nội dung</label>
              <textarea rows={2} value={subForm.summary} onChange={(e) => setSubForm({ ...subForm, summary: e.target.value })} placeholder="Giới thiệu ngắn gọn nội dung báo cáo để sinh viên khác dễ tra cứu..." className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Chế độ chia sẻ với sinh viên khác</label>
              <div className="grid gap-3 sm:grid-cols-3">
                {[
                  { id: "internal", t: "Lưu hành nội bộ (Chỉ xem, không tải)", d: "Sinh viên khác đọc trực tuyến có Watermark, chặn tải xuống" },
                  { id: "restricted", t: "Hạn chế (Chỉ xem 10 trang đầu)", d: "Sinh viên khác xem 10 trang đầu (cần mua/lượt thưởng); GV & Thủ thư xem đầy đủ" },
                  { id: "public", t: "Công khai nội bộ", d: "Cho phép đọc toàn văn và tải xuống có Watermark" },
                ].map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => setSubForm({ ...subForm, access: o.id })}
                    className={`rounded-xl border-2 p-3 text-left transition ${subForm.access === o.id ? "border-red-600 bg-red-50/50" : "border-slate-200 hover:border-slate-300"}`}
                  >
                    <p className="text-xs font-bold text-slate-900">{o.t}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">{o.d}</p>
                  </button>
                ))}
              </div>
            </div>
            {subForm.access === "restricted" && (
              <div className="max-w-xs">
                <label className={labelCls}>Giá đề xuất mở khóa đọc toàn văn (VNĐ)</label>
                <input
                  type="number"
                  min={0}
                  step={5000}
                  value={subForm.digitalPrice}
                  onChange={(e) => setSubForm({ ...subForm, digitalPrice: e.target.value })}
                  className={inputCls}
                />
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <input
                type="file"
                accept=".pdf,.docx"
                onChange={(e) => setSubForm({ ...subForm, file: e.target.files?.[0] || null })}
                className="text-xs text-slate-600 file:mr-3 file:rounded-xl file:border-0 file:bg-red-50 file:px-3 file:py-2 file:text-xs file:font-bold file:text-red-700 hover:file:bg-red-100"
              />
              <button type="submit" disabled={submittingDoc} className={btnPrimary}>
                <FileUp size={16} /> {submittingDoc ? "Đang tải lên…" : "Gửi Thủ thư phê duyệt"}
              </button>
            </div>
          </form>

          {mySubs.items.length > 0 && (
            <div className="space-y-3">
              <p className="text-sm font-bold text-slate-800">Tài liệu bạn đã đóng góp ({mySubs.items.length})</p>
              {mySubs.items.map((s) => {
                const acc = ACCESS_META[s.access] || ACCESS_META.internal;
                return (
                  <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-bold text-slate-900">{s.title}</p>
                        <Pill className={acc.cls}>{acc.short}</Pill>
                        <Pill className={s.approvalStatus === "APPROVED" ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : s.approvalStatus === "REJECTED" ? "bg-rose-50 text-rose-700 ring-rose-200" : "bg-amber-50 text-amber-700 ring-amber-200"}>
                          {s.approvalStatus === "APPROVED" ? "Đã phê duyệt" : s.approvalStatus === "REJECTED" ? "Từ chối" : "Chờ Thủ thư duyệt"}
                        </Pill>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {s.fileName} {s.access === "restricted" ? `· Giá mở khóa: ${formatVND(s.digitalPrice || 20000)}` : ""}
                      </p>
                    </div>
                    <button onClick={() => onRead(s)} className={`${btnSecondary} !px-3 !py-1.5 !text-xs`}>
                      <BookOpen size={14} /> Xem tài liệu
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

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
      {payPenaltyModal && (
        <Modal title={`Thanh toán online phiếu phạt ${payPenaltyModal.id}`} onClose={() => setPayPenaltyModal(null)}>
          <div className="space-y-4 text-center">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-left text-xs">
              <p className="font-bold text-slate-900">{payPenaltyModal.bookTitle}</p>
              <p className="mt-0.5 text-slate-600">{payPenaltyModal.reason}</p>
              <div className="mt-2 flex items-center justify-between border-t border-slate-200 pt-2">
                <span className="text-slate-600">Tổng tiền phạt cần thanh toán:</span>
                <span className="text-base font-extrabold text-red-700">{formatVND(payPenaltyModal.amount)}</span>
              </div>
            </div>

            <div className="flex flex-col items-center">
              <img
                src="/vietqr-payment.jpg"
                alt="Mã VietQR nộp phạt HUYNH TINH - 0333692608"
                className="w-60 rounded-2xl border border-slate-200 shadow-md"
              />
              <p className="mt-2 text-xs font-bold text-slate-800">Chủ TK: HUYNH TINH · STK: 0333692608 (MB Bank / VietQR)</p>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-left text-xs">
              <div>
                <p className="text-[11px] text-amber-800">Nội dung chuyển khoản (để Thủ thư đối chiếu xóa nợ phạt):</p>
                <p className="font-mono text-sm font-extrabold text-slate-900">{payPenaltyModal.transferNote}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(payPenaltyModal.transferNote || "");
                  notify("Đã sao chép nội dung chuyển khoản!", "success");
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
              >
                <Copy size={13} /> Chép
              </button>
            </div>

            <div className="flex gap-2 pt-1">
              <button type="button" onClick={() => setPayPenaltyModal(null)} className={`${btnSecondary} flex-1`}>
                Đóng
              </button>
              <button
                type="button"
                disabled={sendingPenaltyVerify}
                onClick={async () => {
                  setSendingPenaltyVerify(true);
                  try {
                    const r = await api.post(`/penalties/${payPenaltyModal.id}/request-verify`, {});
                    notify(r.message, "success");
                    setPayPenaltyModal(null);
                    await actions.refresh();
                  } catch (err) {
                    notify(err.message, "error");
                  } finally {
                    setSendingPenaltyVerify(false);
                  }
                }}
                className={`${btnPrimary} flex-[2]`}
              >
                <Send size={15} /> {sendingPenaltyVerify ? "Đang gửi…" : "Đã chuyển khoản — Yêu cầu Thủ thư xác thực"}
              </button>
            </div>
          </div>
        </Modal>
      )}
      {qrCamOpen && (
        <BarcodeScannerModal
          title="Quét mã QR dán trên bàn máy tính / phòng học"
          onScan={(decoded) => doQrCheckin(decoded)}
          onClose={() => setQrCamOpen(false)}
        />
      )}
    </div>
  );
}
