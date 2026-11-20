import { useState } from "react";
import { Banknote, CircleCheck, CircleX, ClipboardCheck, Footprints, ScanLine, Ticket, Undo2, UserRound } from "lucide-react";
import { EmptyState, PageHeader, Pill, Tabs } from "../../components/ui";
import { useLibrary } from "../../context/libraryContext";
import { CONDITION_OPTIONS, calcPenalty, formatCountdown, formatDate, formatDateTime, formatVND, isActiveBorrow, readerLimits, useNow } from "../../utils/helpers";
import { btnPrimary, btnSecondary, COPY_STATUS_STYLE, inputCls, labelCls, TYPE_LABEL } from "../../utils/styles";

/** Quầy lưu thông: Mượn (nhận giữ chỗ / Walk-in), Trả sách & tính phạt, Thu phạt. */
export default function CirculationPage() {
  const { reservations, borrows, penalties } = useLibrary();
  const [tab, setTab] = useState("borrow");
  const tabs = [
    { id: "borrow", label: "Mượn sách", icon: ClipboardCheck, badge: reservations.filter((r) => r.status === "ACTIVE").length },
    { id: "return", label: "Trả sách & tính phạt", icon: Undo2, badge: borrows.filter(isActiveBorrow).length },
    { id: "penalty", label: "Thu phạt", icon: Banknote, badge: penalties.filter((p) => !p.paid).length },
  ];
  return (
    <div className="p-8">
      <PageHeader title="Quầy Lưu thông" subtitle="Giao – nhận sách, kiểm tra hạn mức gộp và thu phạt tự động." />
      <Tabs tabs={tabs} active={tab} onChange={setTab} />
      {tab === "borrow" && <BorrowTab />}
      {tab === "return" && <ReturnTab />}
      {tab === "penalty" && <PenaltyTab />}
    </div>
  );
}

/* ------------------------------ MƯỢN ------------------------------ */
function BorrowTab() {
  const [mode, setMode] = useState("reservation");
  return (
    <div>
      <div className="mb-5 flex gap-3">
        {[
          { id: "reservation", t: "Nhận sách đã đặt trước", icon: Ticket },
          { id: "walkin", t: "Mượn trực tiếp (Walk-in)", icon: Footprints },
        ].map((m) => (
          <button
            key={m.id}
            onClick={() => setMode(m.id)}
            className={`flex items-center gap-2 rounded-xl border-2 px-4 py-2.5 text-sm font-semibold transition ${mode === m.id ? "border-blue-600 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600"}`}
          >
            <m.icon size={16} /> {m.t}
          </button>
        ))}
      </div>
      {mode === "reservation" ? <ReservationPickup /> : <WalkIn />}
    </div>
  );
}

function ReservationPickup() {
  const { reservations, books, users, actions, run } = useLibrary();
  const [q, setQ] = useState("");
  const now = useNow(1000);
  const list = reservations
    .filter((r) => r.status === "ACTIVE")
    .filter((r) => {
      const u = users.find((x) => x.id === r.userId);
      const hay = `${r.code} ${u?.name} ${u?.code}`.toLowerCase();
      return hay.includes(q.toLowerCase());
    });

  return (
    <div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nhập mã giữ chỗ (GC-0001), tên hoặc MSSV…" className={`${inputCls} mb-4 max-w-md`} />
      {list.length ? (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Mã giữ chỗ</th>
                <th className="px-4 py-3">Độc giả</th>
                <th className="px-4 py-3">Sách / Mã cá biệt</th>
                <th className="px-4 py-3">Thời gian còn lại</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.map((r) => {
                const u = users.find((x) => x.id === r.userId);
                const b = books.find((x) => x.id === r.bookId);
                const left = r.expiresAt - now;
                return (
                  <tr key={r.code}>
                    <td className="px-4 py-3 font-mono font-bold text-amber-700">{r.code}</td>
                    <td className="px-4 py-3">
                      <p className="font-semibold">{u.name}</p>
                      <p className="text-xs text-slate-500">
                        {TYPE_LABEL[u.type]} · {u.code}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p>{b.title}</p>
                      <p className="font-mono text-xs text-slate-500">{r.barcode}</p>
                    </td>
                    <td className={`px-4 py-3 font-mono font-bold ${left <= 0 ? "text-rose-600" : "text-slate-700"}`}>{formatCountdown(left)}</td>
                    <td className="px-4 py-3 text-right">
                      <button disabled={left <= 0} onClick={() => run(actions.borrowByReservation(r.code))} className={`${btnPrimary} !px-3 !py-1.5 !text-xs`}>
                        Giao sách
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState icon={Ticket} title="Không có phiếu giữ chỗ nào đang hiệu lực" />
      )}
    </div>
  );
}

function WalkIn() {
  const { users, books, borrows, reservations, config, actions } = useLibrary();
  const readers = users.filter((u) => u.role === "reader");
  const [userId, setUserId] = useState(readers[0]?.id || "");
  const [barcode, setBarcode] = useState("");
  const [result, setResult] = useState(null);

  const user = users.find((u) => u.id === Number(userId));
  const { limit, days } = readerLimits(user, config);
  const used =
    borrows.filter((b) => b.userId === user?.id && isActiveBorrow(b)).length +
    reservations.filter((r) => r.userId === user?.id && r.status === "ACTIVE").length;

  // Gợi ý mã mẫu để mô phỏng quét: 1 sẵn có, 1 đã giữ chỗ, 1 đang mượn
  const allCopies = books.flatMap((b) => b.copies.map((c) => ({ ...c, title: b.title })));
  const samples = ["AVAILABLE", "RESERVED", "BORROWED"].map((st) => allCopies.find((c) => c.status === st)).filter(Boolean);

  const submit = (e) => {
    e.preventDefault();
    setResult(actions.borrowWalkIn(userId, barcode));
    setBarcode("");
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <form onSubmit={submit} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div>
          <label className={labelCls}>Độc giả</label>
          <select value={userId} onChange={(e) => setUserId(e.target.value)} className={inputCls}>
            {readers.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} — {TYPE_LABEL[u.type]} ({u.code}){u.status === "locked" ? " 🔒 đình chỉ" : ""}
              </option>
            ))}
          </select>
        </div>
        {user && (
          <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
            <UserRound size={16} className="text-blue-600" />
            <span>
              Hạn mức gộp: <b>{used}/{limit}</b> cuốn · mượn <b>{days} ngày</b> ({user.type === "lecturer" ? "Giảng viên" : "Sinh viên"})
            </span>
          </div>
        )}
        <div>
          <label className={labelCls}>Quét mã cá biệt (Barcode)</label>
          <div className="relative">
            <ScanLine size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={barcode} onChange={(e) => setBarcode(e.target.value)} placeholder="VD: TV-001-03" className={`${inputCls} !pl-10 font-mono`} />
          </div>
        </div>
        <button type="submit" className={`${btnPrimary} w-full`}>
          Xác nhận mượn
        </button>
        {result && (
          <div className={`flex items-start gap-2 rounded-xl border p-3 text-sm ${result.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-rose-200 bg-rose-50 text-rose-800"}`}>
            {result.ok ? <CircleCheck size={18} className="mt-0.5 shrink-0" /> : <CircleX size={18} className="mt-0.5 shrink-0" />}
            <p className="font-medium">{result.message}</p>
          </div>
        )}
      </form>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <p className="mb-1 text-sm font-bold text-slate-900">Mô phỏng quét mã</p>
        <p className="mb-4 text-xs text-slate-500">Bấm để điền nhanh — thử bản đã giữ chỗ (RESERVED) để xem cảnh báo chặn Walk-in.</p>
        <div className="space-y-2">
          {samples.map((c) => (
            <button key={c.barcode} onClick={() => setBarcode(c.barcode)} className="flex w-full items-center gap-3 rounded-xl border border-slate-200 p-3 text-left transition hover:border-blue-300 hover:bg-blue-50/40">
              <span className="font-mono text-sm font-bold text-slate-800">{c.barcode}</span>
              <span className="flex-1 truncate text-xs text-slate-500">{c.title}</span>
              <Pill className={COPY_STATUS_STYLE[c.status]}>{c.status}</Pill>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------ TRẢ ------------------------------ */
function ReturnTab() {
  const { borrows, books, users, config, actions, run } = useLibrary();
  const now = useNow(1000);
  const [q, setQ] = useState("");
  const [selId, setSelId] = useState(null);
  const [condition, setCondition] = useState("ok");

  const active = borrows.filter(isActiveBorrow);
  const list = active.filter((b) => {
    const u = users.find((x) => x.id === b.userId);
    const bk = books.find((x) => x.id === b.bookId);
    return `${b.id} ${b.barcode} ${u?.name} ${u?.code} ${bk?.title}`.toLowerCase().includes(q.toLowerCase());
  });
  const sel = active.find((b) => b.id === selId);
  const selBook = sel && books.find((b) => b.id === sel.bookId);
  const selUser = sel && users.find((u) => u.id === sel.userId);
  const pen = sel ? calcPenalty({ borrow: sel, book: selBook, condition, config, now }) : null;

  const confirm = () => {
    const r = run(actions.returnBook(sel.id, condition));
    if (r.ok) {
      setSelId(null);
      setCondition("ok");
    }
  };

  return (
    <div className="grid gap-6 xl:grid-cols-5">
      <div className="xl:col-span-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm theo mã phiếu, barcode, tên độc giả…" className={`${inputCls} mb-4 max-w-md`} />
        {list.length ? (
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Phiếu</th>
                  <th className="px-4 py-3">Độc giả</th>
                  <th className="px-4 py-3">Sách</th>
                  <th className="px-4 py-3">Hạn trả</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.map((b) => {
                  const u = users.find((x) => x.id === b.userId);
                  const bk = books.find((x) => x.id === b.bookId);
                  const late = now > b.dueAt;
                  return (
                    <tr key={b.id} onClick={() => setSelId(b.id)} className={`cursor-pointer transition ${selId === b.id ? "bg-blue-50" : "hover:bg-slate-50"}`}>
                      <td className="px-4 py-3 font-mono text-xs font-bold">{b.id}</td>
                      <td className="px-4 py-3">
                        <p className="font-semibold">{u.name}</p>
                        <p className="text-xs text-slate-500">{u.code}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="line-clamp-1">{bk.title}</p>
                        <p className="font-mono text-xs text-slate-500">{b.barcode}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span className={late ? "font-bold text-rose-600" : ""}>{formatDate(b.dueAt)}</span>
                        {late && <Pill className="ml-2 bg-rose-50 text-rose-700 ring-rose-200">Overdue</Pill>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon={Undo2} title="Không có phiếu mượn đang hoạt động" />
        )}
      </div>

      <div className="xl:col-span-2">
        {sel ? (
          <div className="sticky top-16 space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Nhận trả sách</p>
              <p className="mt-1 font-bold text-slate-900">{selBook.title}</p>
              <p className="text-xs text-slate-500">
                {selUser.name} · mượn {formatDate(sel.borrowedAt)} · hạn {formatDate(sel.dueAt)}
              </p>
            </div>
            <div>
              <label className={labelCls}>Tình trạng sách</label>
              <div className="space-y-2">
                {CONDITION_OPTIONS.map((o) => (
                  <label key={o.id} className={`flex cursor-pointer items-center gap-3 rounded-xl border-2 px-3.5 py-2.5 transition ${condition === o.id ? "border-blue-600 bg-blue-50" : "border-slate-200"}`}>
                    <input type="radio" name="cond" checked={condition === o.id} onChange={() => setCondition(o.id)} className="accent-blue-700" />
                    <span className="flex-1 text-sm font-semibold text-slate-800">{o.label}</span>
                    <span className="text-xs text-slate-500">{o.hint}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 p-4 text-sm">
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Tính phạt tự động</p>
              {pen.items.length ? (
                <ul className="space-y-1.5">
                  {pen.items.map((i) => (
                    <li key={i.label} className="flex justify-between gap-3">
                      <span className="text-slate-600">{i.label}</span>
                      <span className="font-semibold">{formatVND(i.amount)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-emerald-700">Không phát sinh phí phạt.</p>
              )}
              <div className="mt-3 flex justify-between border-t border-slate-200 pt-3 text-base font-extrabold">
                <span>Tổng phạt</span>
                <span className={pen.total ? "text-rose-600" : "text-emerald-600"}>{formatVND(pen.total)}</span>
              </div>
            </div>
            <div className="flex gap-3">
              <button onClick={() => setSelId(null)} className={`${btnSecondary} flex-1`}>
                Hủy
              </button>
              <button onClick={confirm} className={`${btnPrimary} flex-1`}>
                Xác nhận nhận trả
              </button>
            </div>
          </div>
        ) : (
          <EmptyState icon={Undo2} title="Chọn một phiếu mượn" hint="Bấm vào dòng bên trái để nhận trả và tính phạt." />
        )}
      </div>
    </div>
  );
}

/* ------------------------------ PHẠT ------------------------------ */
function PenaltyTab() {
  const { penalties, users, books, actions, run } = useLibrary();
  const list = [...penalties].sort((a, b) => Number(a.paid) - Number(b.paid) || b.createdAt - a.createdAt);
  if (!list.length) return <EmptyState icon={Banknote} title="Chưa có phiếu phạt nào" />;
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-4 py-3">Mã</th>
            <th className="px-4 py-3">Độc giả</th>
            <th className="px-4 py-3">Sách / Lý do</th>
            <th className="px-4 py-3 text-right">Số tiền</th>
            <th className="px-4 py-3">Trạng thái</th>
            <th className="px-4 py-3" />
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {list.map((p) => {
            const u = users.find((x) => x.id === p.userId);
            return (
              <tr key={p.id}>
                <td className="px-4 py-3 font-mono text-xs font-bold">{p.id}</td>
                <td className="px-4 py-3">
                  <p className="font-semibold">{u?.name}</p>
                  <p className="text-xs text-slate-500">{u?.code}</p>
                </td>
                <td className="px-4 py-3">
                  <p>{books.find((b) => b.id === p.bookId)?.title}</p>
                  <p className="text-xs text-slate-500">{p.reason}</p>
                </td>
                <td className="px-4 py-3 text-right font-bold">{formatVND(p.amount)}</td>
                <td className="px-4 py-3">
                  <Pill className={p.paid ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-rose-50 text-rose-700 ring-rose-200"}>{p.paid ? `Đã thu ${formatDateTime(p.paidAt)}` : "Chưa thu"}</Pill>
                </td>
                <td className="px-4 py-3 text-right">
                  {!p.paid && (
                    <button onClick={() => run(actions.payPenalty(p.id))} className={`${btnPrimary} !px-3 !py-1.5 !text-xs`}>
                      Thu tiền
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
