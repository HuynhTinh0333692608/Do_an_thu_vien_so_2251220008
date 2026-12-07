import { useState } from "react";
import { Banknote, Camera, CircleCheck, CircleX, ClipboardCheck, Footprints, Plus, Printer, ScanLine, Ticket, Undo2, UserRound, X } from "lucide-react";
import BarcodeScannerModal from "../../components/BarcodeScannerModal";
import ReaderCodePicker from "../../components/ReaderCodePicker";
import { EmptyState, PageHeader, Pill, Tabs } from "../../components/ui";
import { useLibrary } from "../../context/libraryContext";
import { api } from "../../services/api";
import { CONDITION_OPTIONS, calcPenalty, formatCountdown, formatDate, formatDateTime, formatVND, readerLimits, useNow } from "../../utils/helpers";
import { btnPrimary, btnSecondary, COPY_STATUS_STYLE, inputCls, labelCls, TYPE_LABEL } from "../../utils/styles";

/** Quầy lưu thông: Mượn (nhận giữ chỗ / Walk-in), Trả sách & tính phạt, Thu phạt. */
export default function CirculationPage() {
  const { reservations, borrows, penalties } = useLibrary();
  const [tab, setTab] = useState("borrow");
  const tabs = [
    { id: "borrow", label: "Mượn sách", icon: ClipboardCheck, badge: reservations.length },
    { id: "return", label: "Trả sách & tính phạt", icon: Undo2, badge: borrows.length },
    { id: "penalty", label: "Thu phạt", icon: Banknote, badge: penalties.filter((p) => !p.paid).length },
  ];
  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <PageHeader title="Quản lý Mượn – Trả & Thu phạt" subtitle="Giao – nhận sách tại quầy, kiểm tra hạn mức mượn và thu phạt tự động." />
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
      <div className="mb-5 flex flex-wrap gap-2.5 sm:gap-3">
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
  const { reservations, actions, run } = useLibrary();
  const [q, setQ] = useState("");
  const now = useNow(1000);
  const list = reservations.filter((r) => `${r.code} ${r.userName} ${r.userCode}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nhập mã giữ chỗ (GC-0001), tên hoặc MSSV…" className={`${inputCls} mb-4 max-w-md`} />
      {list.length ? (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[580px] text-sm">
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
                const left = r.expiresAt - now;
                return (
                  <tr key={r.code}>
                    <td className="px-4 py-3 font-mono font-bold text-amber-700">{r.code}</td>
                    <td className="px-4 py-3">
                      <p className="font-semibold">{r.userName}</p>
                      <p className="text-xs text-slate-500">{r.userCode}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p>{r.bookTitle}</p>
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
  const { readers, config, actions } = useLibrary();
  const [userId, setUserId] = useState("");
  const [barcodes, setBarcodes] = useState([""]);
  const [scanIdx, setScanIdx] = useState(null);
  const [lookups, setLookups] = useState({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const selectedId = readers.some((r) => r.id === Number(userId)) ? Number(userId) : "";
  const user = readers.find((u) => u.id === selectedId);
  const { limit, days } = readerLimits(user, config);
  const remaining = user ? Math.max(0, limit - user.used) : Math.max(config.studentLimit || 2, config.lecturerLimit || 3);
  const maxSlots = user ? Math.max(1, remaining) : remaining;

  const handleSelectUser = (nextId) => {
    setUserId(nextId);
    setResult(null);
    const nextUser = readers.find((u) => u.id === Number(nextId));
    if (nextUser) {
      const lim = readerLimits(nextUser, config).limit;
      const rem = Math.max(1, lim - nextUser.used);
      setBarcodes((prev) => (prev.length > rem ? prev.slice(0, rem) : prev));
    }
  };

  const updateBarcode = (idx, val) => {
    setBarcodes((prev) => prev.map((b, i) => (i === idx ? val : b)));
    setLookups((prev) => {
      const next = { ...prev };
      delete next[idx];
      return next;
    });
  };

  const addBarcodeSlot = () => {
    if (barcodes.length >= maxSlots || (user && remaining <= 0)) return;
    setBarcodes((prev) => [...prev, ""]);
  };

  const removeBarcodeSlot = (idx) => {
    if (barcodes.length <= 1) return;
    setBarcodes((prev) => prev.filter((_, i) => i !== idx));
    setLookups({});
  };

  const checkBarcode = async (idx, codeOverride) => {
    const code = (codeOverride ?? barcodes[idx] ?? "").trim();
    if (!code) {
      setLookups((prev) => {
        const next = { ...prev };
        delete next[idx];
        return next;
      });
      return;
    }
    const r = await actions.lookupCopy(code);
    setLookups((prev) => ({
      ...prev,
      [idx]: r.ok ? { ok: true, copy: r.data } : { ok: false, message: r.message },
    }));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!selectedId) return setResult({ ok: false, message: "Vui lòng nhập và chọn Mã số độc giả (MSSV / Mã GV)." });
    const cleaned = barcodes.map((b) => b.trim()).filter(Boolean);
    if (!cleaned.length) return setResult({ ok: false, message: "Vui lòng nhập hoặc quét ít nhất 01 mã cá biệt." });
    if (remaining <= 0) {
      return setResult({ ok: false, message: `Độc giả đã dùng hết hạn mức (${user.used}/${limit} cuốn) theo quy định.` });
    }
    if (cleaned.length > remaining) {
      return setResult({ ok: false, message: `Độc giả chỉ được mượn thêm tối đa ${remaining} cuốn theo quy định (hạn mức ${user.used}/${limit}).` });
    }
    const uniq = new Set(cleaned.map((c) => c.toLowerCase()));
    if (uniq.size !== cleaned.length) {
      return setResult({ ok: false, message: "Có mã cá biệt bị trùng lặp trong danh sách mượn. Vui lòng kiểm tra lại." });
    }

    setBusy(true);
    setResult(null);
    const okCodes = [];
    const errors = [];
    for (const code of cleaned) {
      const res = await actions.borrowWalkIn(selectedId, code);
      if (res.ok) okCodes.push(code);
      else errors.push(`${code}: ${res.message}`);
    }
    setBusy(false);

    if (errors.length === 0) {
      setResult({
        ok: true,
        message: okCodes.length > 1
          ? `Đã lập phiếu mượn thành công ${okCodes.length} cuốn (${okCodes.join(", ")}).`
          : `Đã lập phiếu mượn thành công cho mã ${okCodes[0]}.`,
      });
      setBarcodes([""]);
      setLookups({});
    } else {
      const remainingCodes = cleaned.filter((c) => !okCodes.includes(c));
      setBarcodes(remainingCodes.length ? remainingCodes : [""]);
      setLookups({});
      setResult({
        ok: false,
        message: (okCodes.length ? `Đã mượn thành công ${okCodes.length} cuốn (${okCodes.join(", ")}). Lỗi: ` : "") + errors.join(" | "),
      });
    }
  };

  if (!readers.length) {
    return <EmptyState icon={UserRound} title="Chưa có tài khoản độc giả nào" hint="Admin thêm tài khoản độc giả trong Quản lý người dùng." />;
  }

  const filledCount = barcodes.filter((b) => b.trim()).length;
  const canAddMore = barcodes.length < maxSlots && (!user || remaining > 0);

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <form onSubmit={submit} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <ReaderCodePicker
          readers={readers}
          value={selectedId}
          onChange={handleSelectUser}
          label="Nhập MSSV / Mã GV độc giả"
        />
        {user && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
            <UserRound size={16} className="text-blue-600" />
            <span>
              Hạn mức gộp: <b>{user.used}/{limit}</b> cuốn · còn được mượn tối đa{" "}
              <b className={remaining === 0 ? "text-rose-600" : "text-emerald-700"}>{remaining} cuốn</b> · hạn <b>{days} ngày</b> ({TYPE_LABEL[user.type]})
              {user.unpaid > 0 && <span className="ml-2 font-bold text-rose-600">· Nợ phạt {formatVND(user.unpaid)}</span>}
            </span>
          </div>
        )}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className={`${labelCls} !mb-0`}>
              Quét / nhập mã cá biệt (Barcode) — {barcodes.length}/{maxSlots} cuốn
            </label>
            <button
              type="button"
              disabled={!canAddMore}
              onClick={addBarcodeSlot}
              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-bold text-red-700 transition hover:bg-red-100 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400"
              title={canAddMore ? "Thêm dòng để mượn thêm sách trong hạn mức quy định" : "Đã đạt số lượng tối đa theo hạn mức quy định"}
            >
              <Plus size={14} /> Thêm sách
            </button>
          </div>

          {barcodes.map((code, idx) => (
            <div key={idx} className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                {barcodes.length > 1 && (
                  <span className="flex h-8 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 font-mono text-xs font-bold text-slate-600">
                    #{idx + 1}
                  </span>
                )}
                <div className="relative min-w-[160px] flex-1">
                  <ScanLine size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    value={code}
                    onChange={(e) => updateBarcode(idx, e.target.value)}
                    placeholder={`VD: TV-00${idx + 1}`}
                    className={`${inputCls} !pl-10 font-mono`}
                  />
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button type="button" onClick={() => setScanIdx(idx)} className={`${btnSecondary} !px-2.5 !py-2 !text-xs sm:!px-4 sm:!py-2.5 sm:!text-sm`} title="Quét QR/Barcode bằng Webcam">
                    <Camera size={15} /> Webcam
                  </button>
                  <button type="button" onClick={() => checkBarcode(idx)} className={`${btnSecondary} !px-2.5 !py-2 !text-xs sm:!px-4 sm:!py-2.5 sm:!text-sm`}>
                    Kiểm tra
                  </button>
                  {barcodes.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeBarcodeSlot(idx)}
                      className="rounded-xl border border-slate-200 p-2 text-slate-400 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                      title="Xóa dòng này"
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>
              </div>
              {lookups[idx] && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs">
                  {lookups[idx].ok ? (
                    <div className="flex items-center justify-between gap-2">
                      <span>
                        <b className="font-mono">{lookups[idx].copy.barcode}</b> — {lookups[idx].copy.title}
                      </span>
                      <Pill className={COPY_STATUS_STYLE[lookups[idx].copy.status]}>{lookups[idx].copy.status}</Pill>
                    </div>
                  ) : (
                    <p className="text-rose-600">{lookups[idx].message}</p>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>

        {scanIdx !== null && (
          <BarcodeScannerModal
            title={`Quét mã sách #${scanIdx + 1} (QR / Barcode)`}
            onScan={(code) => {
              const targetIdx = scanIdx;
              updateBarcode(targetIdx, code);
              checkBarcode(targetIdx, code);
            }}
            onClose={() => setScanIdx(null)}
          />
        )}

        <button type="submit" disabled={busy || (user && remaining <= 0)} className={`${btnPrimary} w-full`}>
          {busy ? "Đang xử lý…" : filledCount > 1 ? `Xác nhận mượn (${filledCount} cuốn)` : "Xác nhận mượn"}
        </button>
        {result && (
          <div className={`flex items-start gap-2 rounded-xl border p-3 text-sm ${result.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-rose-200 bg-rose-50 text-rose-800"}`}>
            {result.ok ? <CircleCheck size={18} className="mt-0.5 shrink-0" /> : <CircleX size={18} className="mt-0.5 shrink-0" />}
            <p className="font-medium">{result.message}</p>
          </div>
        )}
      </form>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600 shadow-sm">
        <p className="mb-2 font-bold text-slate-900">Quy tắc kiểm tra tại quầy</p>
        <ul className="list-disc space-y-1.5 pl-5 text-xs leading-relaxed">
          <li>Tự động kiểm tra tài khoản bị đình chỉ hoặc còn tiền phạt chưa đóng.</li>
          <li>Kiểm tra hạn mức gộp (đang mượn + đang giữ chỗ): SV {config.studentLimit} cuốn/{config.studentDays} ngày; GV {config.lecturerLimit} cuốn/{config.lecturerDays} ngày.</li>
          <li>Bấm <b>+ Thêm sách</b> để lập phiếu nhiều cuốn cùng lúc — hệ thống tự động giới hạn đúng theo số cuốn còn lại trong hạn mức của độc giả.</li>
          <li>Chặn Walk-in nếu bản sao đang ở trạng thái <b>RESERVED</b> (đã có người đặt giữ chỗ trước).</li>
        </ul>
      </div>
    </div>
  );
}

/* ------------------------------ TRẢ ------------------------------ */
function ReturnTab() {
  const { borrows, holidays, config, actions, run } = useLibrary();
  const now = useNow(1000);
  const [q, setQ] = useState("");
  const [scanOpen, setScanOpen] = useState(false);
  const [selId, setSelId] = useState(null);
  const [condition, setCondition] = useState("ok");
  const [damageFee, setDamageFee] = useState("");
  const [lockWeeks, setLockWeeks] = useState(0);

  const list = borrows.filter((b) => `${b.id} ${b.barcode} ${b.userName} ${b.userCode} ${b.bookTitle}`.toLowerCase().includes(q.toLowerCase()));
  const sel = borrows.find((b) => b.id === selId);
  const pen = sel ? calcPenalty({ borrow: sel, condition, config, now, holidays, damageFee }) : null;

  const confirm = async () => {
    const fee = condition === "damaged" && Number(damageFee) > 0 ? Number(damageFee) : null;
    const r = await run(actions.returnBook(sel.id, condition, fee, Number(lockWeeks) || 0));
    if (r.ok) {
      setSelId(null);
      setCondition("ok");
      setDamageFee("");
      setLockWeeks(0);
    }
  };

  return (
    <div className="grid gap-6 xl:grid-cols-5">
      <div className="xl:col-span-3">
        <div className="mb-4 flex gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm theo mã phiếu, barcode, tên độc giả…" className={`${inputCls} max-w-md`} />
          <button type="button" onClick={() => setScanOpen(true)} className={btnSecondary} title="Quét QR/Barcode sách để tìm nhanh phiếu mượn">
            <Camera size={16} /> Quét Webcam
          </button>
        </div>
        {scanOpen && (
          <BarcodeScannerModal
            title="Quét mã sách cần trả"
            onScan={(code) => {
              setQ(code);
              const found = borrows.find((b) => b.barcode.toLowerCase() === code.toLowerCase());
              if (found) setSelId(found.id);
            }}
            onClose={() => setScanOpen(false)}
          />
        )}
        {list.length ? (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full min-w-[540px] text-sm">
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
                  const late = now > b.dueAt;
                  return (
                    <tr key={b.id} onClick={() => setSelId(b.id)} className={`cursor-pointer transition ${selId === b.id ? "bg-blue-50" : "hover:bg-slate-50"}`}>
                      <td className="px-4 py-3 font-mono text-xs font-bold">{b.id}</td>
                      <td className="px-4 py-3">
                        <p className="font-semibold">{b.userName}</p>
                        <p className="text-xs text-slate-500">{b.userCode}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="line-clamp-1">{b.bookTitle}</p>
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
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Nhận trả sách</p>
                <p className="mt-1 font-bold text-slate-900">{sel.bookTitle}</p>
                <p className="text-xs text-slate-500">
                  {sel.userName} · mượn {formatDate(sel.borrowedAt)} · hạn {formatDate(sel.dueAt)}
                </p>
              </div>
              <button
                onClick={() => run(actions.downloadFile(`/circulation/receipt/borrow/${sel.id}`, `phieu-muon-${sel.id}.pdf`, true))}
                className={`${btnSecondary} !px-2.5 !py-1.5 !text-xs`}
                title="In phiếu mượn PDF"
              >
                <Printer size={14} /> In phiếu
              </button>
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
            {condition === "damaged" && (
              <div>
                <label className={labelCls}>Chi phí tái tạo trang tùy chỉnh (để trống = {config.damagedPercent}% giá bìa)</label>
                <input type="number" min={0} step={1000} value={damageFee} onChange={(e) => setDamageFee(e.target.value)} placeholder="VD: 15000" className={inputCls} />
              </div>
            )}
            {(pen.overdueDays > 0 || condition !== "ok") && (
              <div>
                <label className={labelCls}>Đình chỉ quyền mượn (nếu tái phạm vi phạm)</label>
                <select value={lockWeeks} onChange={(e) => setLockWeeks(Number(e.target.value))} className={inputCls}>
                  <option value={0}>Không khóa tài khoản</option>
                  <option value={1}>Khóa quyền mượn 1 tuần</option>
                  <option value={2}>Khóa quyền mượn 2 tuần</option>
                  <option value={3}>Khóa quyền mượn 3 tuần</option>
                  <option value={4}>Khóa quyền mượn 4 tuần</option>
                </select>
              </div>
            )}
            <div className="rounded-xl bg-slate-50 p-4 text-sm">
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Tính phạt tự động (đã trừ Lễ/Tết)</p>
              {pen.lecturerLate && (
                <p className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                  Giảng viên trả trễ {pen.overdueDays} ngày — hệ thống ghi nhận vào danh sách vi phạm định kỳ (không phạt tiền mặt).
                </p>
              )}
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
  const { penalties, actions, run, notify } = useLibrary();
  if (!penalties.length) return <EmptyState icon={Banknote} title="Chưa có phiếu phạt nào" />;

  const rejectVerify = async (code) => {
    try {
      const r = await api.post(`/penalties/${code}/reject-verify`, {});
      notify(r.message, "warning");
      await actions.refresh();
    } catch (e) {
      notify(e.message, "error");
    }
  };

  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
      <table className="w-full min-w-[760px] text-sm">
        <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-4 py-3">Mã</th>
            <th className="px-4 py-3">Độc giả</th>
            <th className="px-4 py-3">Sách / Lý do</th>
            <th className="px-4 py-3 text-right">Số tiền</th>
            <th className="px-4 py-3">Trạng thái</th>
            <th className="px-4 py-3 text-right">Xử lý thu phạt</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {penalties.map((p) => {
            const isPendingOnline = !p.paid && p.paymentStatus === "PENDING_VERIFY";
            return (
              <tr key={p.id} className={isPendingOnline ? "bg-sky-50/50" : ""}>
                <td className="px-4 py-3 font-mono text-xs font-bold">{p.id}</td>
                <td className="px-4 py-3">
                  <p className="font-semibold">{p.userName}</p>
                  <p className="text-xs text-slate-500">{p.userCode}</p>
                </td>
                <td className="px-4 py-3">
                  <p>{p.bookTitle}</p>
                  <p className="text-xs text-slate-500">{p.reason}</p>
                  {isPendingOnline && (
                    <p className="mt-1 text-xs font-semibold text-sky-800">
                      Độc giả báo đã chuyển khoản VietQR · ND: <span className="rounded bg-white px-1.5 py-0.5 font-mono font-bold ring-1 ring-sky-200">{p.transferNote}</span>
                    </p>
                  )}
                </td>
                <td className="px-4 py-3 text-right font-bold text-red-700">{formatVND(p.amount)}</td>
                <td className="px-4 py-3">
                  <Pill
                    className={
                      p.paid
                        ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
                        : isPendingOnline
                          ? "bg-sky-100 text-sky-800 ring-sky-300"
                          : "bg-rose-50 text-rose-700 ring-rose-200"
                    }
                  >
                    {p.paid ? `Đã thu ${formatDateTime(p.paidAt)}` : isPendingOnline ? "Chờ xác thực CK online" : "Chưa thu"}
                  </Pill>
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="flex flex-wrap justify-end gap-2">
                    <button
                      onClick={() => run(actions.downloadFile(`/circulation/receipt/penalty/${p.id}`, `bien-lai-${p.id}.pdf`, true))}
                      className={`${btnSecondary} !px-2.5 !py-1.5 !text-xs`}
                      title="In biên lai thu phạt PDF"
                    >
                      <Printer size={13} /> Biên lai
                    </button>
                    {!p.paid && (
                      <>
                        <button onClick={() => run(actions.payPenalty(p.id))} className={`${btnPrimary} !px-3 !py-1.5 !text-xs`}>
                          {isPendingOnline ? "Xác thực đã nhận CK" : "Thu tiền"}
                        </button>
                        {isPendingOnline && (
                          <button
                            onClick={() => rejectVerify(p.id)}
                            className="rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                          >
                            Chưa khớp
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
