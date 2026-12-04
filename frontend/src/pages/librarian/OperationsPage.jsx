import { useState } from "react";
import {
  Camera, CheckCircle2, ClipboardList, FilePlus2, GraduationCap, KeyRound, Laptop, Plus, Printer, UsersRound, Wrench, XCircle,
} from "lucide-react";
import BarcodeScannerModal from "../../components/BarcodeScannerModal";
import { EmptyState, PageHeader, Pill, Tabs } from "../../components/ui";
import { useLibrary } from "../../context/libraryContext";
import { formatCountdown, formatDateTime, useNow } from "../../utils/helpers";
import { btnPrimary, btnSecondary, COPY_STATUS_STYLE, inputCls, labelCls, TYPE_LABEL } from "../../utils/styles";

const REQ_META = {
  PENDING: { label: "Chờ duyệt", cls: "bg-amber-50 text-amber-700 ring-amber-200" },
  APPROVED: { label: "Đã duyệt mua", cls: "bg-blue-50 text-blue-700 ring-blue-200" },
  ORDERED: { label: "Đã đặt hàng", cls: "bg-violet-50 text-violet-700 ring-violet-200" },
  RECEIVED: { label: "Đã nhập kho", cls: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  REJECTED: { label: "Từ chối", cls: "bg-rose-50 text-rose-700 ring-rose-200" },
};

/** 4 nghiệp vụ mở rộng: Đề xuất bổ sung sách, Kiểm kê & Thanh lọc kho, Xác nhận ra trường, Phòng máy & Không gian. */
export default function OperationsPage() {
  const { bookRequests, spaces } = useLibrary();
  const [tab, setTab] = useState("requests");
  const tabs = [
    { id: "requests", label: "Đề xuất bổ sung", icon: FilePlus2, badge: bookRequests.filter((r) => r.status === "PENDING").length },
    { id: "inventory", label: "Kiểm kê & Thanh lọc", icon: ClipboardList },
    { id: "clearance", label: "Xác nhận ra trường", icon: GraduationCap },
    { id: "spaces", label: "Phòng máy & Không gian", icon: Laptop, badge: spaces.filter((s) => s.status === "IN_USE").length },
  ];
  return (
    <div className="p-8">
      <PageHeader title="Nghiệp vụ kho, Ra trường & Không gian" subtitle="Đề xuất bổ sung tài liệu, kiểm kê kệ sách, xác nhận hoàn thành nghĩa vụ thư viện và phòng máy 90 phút." />
      <Tabs tabs={tabs} active={tab} onChange={setTab} />
      {tab === "requests" && <RequestsTab />}
      {tab === "inventory" && <InventoryTab />}
      {tab === "clearance" && <ClearanceTab />}
      {tab === "spaces" && <SpacesTab />}
    </div>
  );
}

/* ==================== 1. ĐỀ XUẤT BỔ SUNG SÁCH ==================== */
function RequestsTab() {
  const { bookRequests, actions, run } = useLibrary();
  const [notes, setNotes] = useState({});

  if (!bookRequests.length) {
    return <EmptyState icon={FilePlus2} title="Chưa có đề xuất bổ sung sách nào" hint="Độc giả / Giảng viên gửi yêu cầu tại mục Thư viện của tôi → Đề xuất mua sách." />;
  }
  return (
    <div className="space-y-3">
      {bookRequests.map((r) => {
        const m = REQ_META[r.status] || REQ_META.PENDING;
        return (
          <div key={r.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-bold text-slate-900">{r.title}</p>
                  <Pill className={m.cls}>{m.label}</Pill>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  {[r.author, r.year].filter(Boolean).join(" · ") || "Chưa rõ tác giả"} — Đề xuất bởi <b>{r.userName}</b> ({TYPE_LABEL[r.userType]} · {r.userCode}) · {formatDateTime(r.createdAt)}
                </p>
                {r.reason && <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700">Lý do: {r.reason}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={notes[r.id] ?? r.staffNote ?? ""}
                  onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))}
                  placeholder="Ghi chú phản hồi…"
                  className={`${inputCls} !w-52 !py-1.5 !text-xs`}
                />
                <select
                  value={r.status}
                  onChange={(e) => run(actions.reviewBookRequest(r.id, e.target.value, notes[r.id] ?? r.staffNote ?? ""))}
                  className={`${inputCls} !w-40 !py-1.5 !text-xs font-semibold`}
                >
                  {Object.entries(REQ_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ==================== 2. KIỂM KÊ & THANH LỌC KHO ==================== */
function InventoryTab() {
  const { shelves, books, audits, actions, run } = useLibrary();
  const [shelfId, setShelfId] = useState(shelves[0]?.id || "");
  const [rawCodes, setRawCodes] = useState("");
  const [note, setNote] = useState("");
  const [scanOpen, setScanOpen] = useState(false);
  const [lastResult, setLastResult] = useState(null);

  const selectedShelf = shelves.some((s) => s.id === Number(shelfId)) ? Number(shelfId) : shelves[0]?.id || "";
  const maintenanceCopies = books.flatMap((b) =>
    (b.copies || [])
      .filter((c) => ["DAMAGED", "MAINTENANCE", "WEEDED"].includes(c.status))
      .map((c) => ({ ...c, title: b.title })),
  );

  const submitAudit = async (e) => {
    e.preventDefault();
    if (!selectedShelf) return run({ ok: false, message: "Chưa có kệ sách để kiểm kê." });
    const barcodes = rawCodes
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const r = await run(actions.runAudit({ shelfId: Number(selectedShelf), barcodes, note }));
    if (r.ok) {
      setLastResult(r.data);
      setRawCodes("");
      setNote("");
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <form onSubmit={submitAudit} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <p className="font-bold text-slate-900">Kiểm kê định kỳ theo kệ (Stocktaking)</p>
          <div>
            <label className={labelCls}>Chọn kệ cần kiểm kê</label>
            <select value={selectedShelf} onChange={(e) => setShelfId(e.target.value)} className={inputCls}>
              {shelves.map((s) => (
                <option key={s.id} value={s.id}>
                  Tầng {s.floor}
                  {s.aisle ? ` - Dãy ${s.aisle}` : ""} - Kệ {s.code}
                </option>
              ))}
            </select>
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Danh sách mã cá biệt quét được trên kệ</label>
              <button type="button" onClick={() => setScanOpen(true)} className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline">
                <Camera size={14} /> Quét thêm bằng Webcam
              </button>
            </div>
            <textarea
              rows={4}
              value={rawCodes}
              onChange={(e) => setRawCodes(e.target.value)}
              placeholder="Nhập hoặc quét từng mã cá biệt, cách nhau bằng xuống dòng hoặc dấu phẩy (VD: TV-001, TV-002)…"
              className={`${inputCls} font-mono`}
            />
          </div>
          <div>
            <label className={labelCls}>Ghi chú kiểm kê</label>
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="VD: Kiểm kê cuối học kỳ I" className={inputCls} />
          </div>
          <button type="submit" className={`${btnPrimary} w-full`}>
            Đối chiếu & Lưu biên bản kiểm kê
          </button>
          {scanOpen && (
            <BarcodeScannerModal
              title="Quét mã sách trên kệ"
              onScan={(code) => setRawCodes((cur) => (cur.trim() ? `${cur.trim()}\n${code}` : code))}
              onClose={() => setScanOpen(false)}
            />
          )}
        </form>

        <div className="space-y-4">
          {lastResult && (
            <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-5 text-sm">
              <p className="font-bold text-blue-900">Kết quả đối chiếu vừa chạy</p>
              <p className="mt-1 text-xs text-blue-800">
                Kỳ vọng trên kệ: <b>{lastResult.expectedCount}</b> · Quét được: <b>{lastResult.scannedCount}</b>
              </p>
              <p className="mt-2 text-xs text-rose-700">
                <b>Thiếu / thất lạc ({lastResult.missing.length}):</b> {lastResult.missing.length ? lastResult.missing.join(", ") : "Không có"}
              </p>
              <p className="mt-1 text-xs text-amber-700">
                <b>Xếp nhầm kệ / lạ ({lastResult.misplaced.length}):</b> {lastResult.misplaced.length ? lastResult.misplaced.join(", ") : "Không có"}
              </p>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="mb-3 flex items-center gap-2 font-bold text-slate-900">
              <Wrench size={16} className="text-violet-600" /> Bảo trì, Hư hỏng & Thanh lọc ({maintenanceCopies.length})
            </p>
            {maintenanceCopies.length ? (
              <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto text-xs">
                {maintenanceCopies.map((c) => (
                  <div key={c.id} className="flex items-center gap-2 py-2">
                    <span className="font-mono font-bold text-slate-800">{c.barcode}</span>
                    <span className="flex-1 truncate text-slate-600">{c.title}</span>
                    <Pill className={COPY_STATUS_STYLE[c.status]}>{c.status}</Pill>
                    {c.status !== "AVAILABLE" && (
                      <button onClick={() => run(actions.setCopyStatus(c.id, "AVAILABLE"))} className="text-emerald-700 hover:underline">
                        Về kệ
                      </button>
                    )}
                    {c.status !== "WEEDED" && (
                      <button onClick={() => run(actions.setCopyStatus(c.id, "WEEDED"))} className="text-rose-600 hover:underline">
                        Thanh lý
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400">Không có bản sao nào đang bảo trì, hư hỏng hoặc thanh lý.</p>
            )}
          </div>
        </div>
      </div>

      {audits.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-5 py-3 text-sm font-bold text-slate-900">Lịch sử biên bản kiểm kê</div>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Thời gian</th>
                <th className="px-4 py-2.5">Kệ</th>
                <th className="px-4 py-2.5">Thủ thư</th>
                <th className="px-4 py-2.5">Kỳ vọng / Quét</th>
                <th className="px-4 py-2.5">Thiếu / Nhầm kệ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {audits.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-2.5 text-xs text-slate-500">{formatDateTime(a.at)}</td>
                  <td className="px-4 py-2.5 font-bold">{a.shelfCode}</td>
                  <td className="px-4 py-2.5">{a.librarianName}</td>
                  <td className="px-4 py-2.5 font-mono text-xs">
                    {a.expectedCount} / {a.scannedCount}
                  </td>
                  <td className="px-4 py-2.5 text-xs">
                    <span className="text-rose-600">Thiếu: {a.missing.length ? a.missing.join(", ") : "0"}</span> ·{" "}
                    <span className="text-amber-700">Nhầm: {a.misplaced.length ? a.misplaced.join(", ") : "0"}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ==================== 3. XÁC NHẬN RA TRƯỜNG (LIBRARY CLEARANCE) ==================== */
function ClearanceTab() {
  const { readers, actions, run } = useLibrary();
  const [userId, setUserId] = useState(readers[0]?.id || "");
  const [info, setInfo] = useState(null);

  const selectedId = readers.some((r) => r.id === Number(userId)) ? Number(userId) : readers[0]?.id || "";
  const check = async () => {
    if (!selectedId) return;
    const r = await run(actions.checkClearance(selectedId));
    if (r.ok) setInfo(r.data);
  };

  if (!readers.length) return <EmptyState icon={GraduationCap} title="Chưa có tài khoản độc giả nào" />;

  return (
    <div className="max-w-2xl space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <p className="text-sm text-slate-600">
        Kiểm tra điều kiện <b>không nợ sách, không giữ chỗ, không nợ tiền phạt</b> để cấp Giấy xác nhận hoàn thành nghĩa vụ thư viện cho sinh viên ra trường / bảo lưu.
      </p>
      <div className="flex flex-wrap gap-3">
        <select value={selectedId} onChange={(e) => setUserId(e.target.value)} className={`${inputCls} flex-1`}>
          {readers.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name} — {TYPE_LABEL[u.type]} ({u.code})
            </option>
          ))}
        </select>
        <button onClick={check} className={btnPrimary}>
          Kiểm tra nghĩa vụ
        </button>
      </div>

      {info && (
        <div className={`rounded-2xl border p-5 ${info.eligible ? "border-emerald-200 bg-emerald-50/70" : "border-rose-200 bg-rose-50/70"}`}>
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              {info.eligible ? <CheckCircle2 size={24} className="text-emerald-600" /> : <XCircle size={24} className="text-rose-600" />}
              <div>
                <p className="font-bold text-slate-900">
                  {info.user.name} ({info.user.code})
                </p>
                <p className={`text-sm font-semibold ${info.eligible ? "text-emerald-700" : "text-rose-700"}`}>
                  {info.eligible ? "Đủ điều kiện hoàn thành nghĩa vụ thư viện" : "Chưa đủ điều kiện cấp giấy xác nhận"}
                </p>
              </div>
            </div>
            {info.eligible && (
              <button
                onClick={() => run(actions.downloadFile(`/operations/clearance/${info.user.id}/pdf`, `xac-nhan-thu-vien-${info.user.code}.pdf`, true))}
                className={btnPrimary}
              >
                <Printer size={16} /> Xuất giấy xác nhận PDF
              </button>
            )}
          </div>
          {info.issues.length > 0 && (
            <ul className="mt-3 list-disc space-y-1 pl-9 text-xs font-medium text-rose-700">
              {info.issues.map((it, i) => (
                <li key={i}>{it}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/* ==================== 4. PHÒNG MÁY (90 PHÚT) & KHÔNG GIAN ==================== */
const KIND_META = {
  PC: { label: "Máy tính Internet (90p)", icon: Laptop, cls: "bg-sky-50 text-sky-700 ring-sky-200" },
  GROUP_ROOM: { label: "Phòng học nhóm", icon: UsersRound, cls: "bg-violet-50 text-violet-700 ring-violet-200" },
  LOCKER: { label: "Tủ gửi đồ", icon: KeyRound, cls: "bg-amber-50 text-amber-700 ring-amber-200" },
};

function SpacesTab() {
  const { spaces, readers, actions, run } = useLibrary();
  const now = useNow(1000);
  const [readerId, setReaderId] = useState(readers[0]?.id || "");
  const [newSpace, setNewSpace] = useState({ code: "", name: "", kind: "PC", location: "", capacity: 1 });

  const selectedReader = readers.some((r) => r.id === Number(readerId)) ? Number(readerId) : readers[0]?.id || "";

  const add = async (e) => {
    e.preventDefault();
    if (!newSpace.code.trim() || !newSpace.name.trim()) return run({ ok: false, message: "Nhập mã và tên tài nguyên." });
    const r = await run(actions.createSpace({ ...newSpace, capacity: Number(newSpace.capacity) || 1 }));
    if (r.ok) setNewSpace({ code: "", name: "", kind: "PC", location: "", capacity: 1 });
  };

  return (
    <div className="space-y-6">
      {readers.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Check-in cho độc giả:</span>
          <select value={selectedReader} onChange={(e) => setReaderId(e.target.value)} className={`${inputCls} max-w-sm`}>
            {readers.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.code})
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {spaces.map((s) => {
          const km = KIND_META[s.kind] || KIND_META.PC;
          const left = s.booking ? s.booking.dueAt - now : 0;
          return (
            <div key={s.id} className={`rounded-2xl border p-4 shadow-sm ${s.booking ? "border-amber-200 bg-amber-50/40" : "border-slate-200 bg-white"}`}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <Pill className={km.cls}>
                  <km.icon size={12} /> {s.code}
                </Pill>
                <Pill className={s.booking ? "bg-amber-100 text-amber-800 ring-amber-200" : "bg-emerald-50 text-emerald-700 ring-emerald-200"}>
                  {s.booking ? "Đang dùng" : "Trống"}
                </Pill>
              </div>
              <p className="font-bold text-slate-900">{s.name}</p>
              <p className="text-xs text-slate-500">
                {s.location} · {s.capacity} chỗ
              </p>
              {s.booking ? (
                <div className="mt-3 space-y-2">
                  <p className="text-xs text-slate-700">
                    {s.booking.status === "BOOKED" ? "Đã đặt trước:" : "Đang dùng:"} <b>{s.booking.userName}</b> ({s.booking.userCode})
                  </p>
                  <p className={`font-mono text-sm font-extrabold ${left <= 0 ? "text-rose-600" : "text-amber-700"}`}>
                    {s.booking.status === "BOOKED" ? "Chờ Check-in (hủy sau 5p)" : formatCountdown(left)}
                  </p>
                  <div className="flex gap-2">
                    {s.booking.status === "BOOKED" && (
                      <button onClick={() => run(actions.checkinSpace(s.booking.id))} className={`${btnPrimary} flex-1 !py-1.5 !text-xs`}>
                        Check-in
                      </button>
                    )}
                    <button onClick={() => run(actions.checkoutSpace(s.booking.id))} className={`${btnSecondary} flex-1 !py-1.5 !text-xs`}>
                      {s.booking.status === "BOOKED" ? "Hủy đặt" : "Trả chỗ"}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  disabled={!selectedReader}
                  onClick={() => run(actions.bookSpace(s.id, { userId: Number(selectedReader), minutes: s.kind === "PC" ? 90 : 120 }))}
                  className={`${btnPrimary} mt-3 w-full !py-1.5 !text-xs`}
                >
                  Check-in ({s.kind === "PC" ? "90 phút" : "120 phút"})
                </button>
              )}
            </div>
          );
        })}
      </div>

      <form onSubmit={add} className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-6">
        <input value={newSpace.code} onChange={(e) => setNewSpace({ ...newSpace, code: e.target.value })} placeholder="Mã (PC-05)" className={inputCls} />
        <input value={newSpace.name} onChange={(e) => setNewSpace({ ...newSpace, name: e.target.value })} placeholder="Tên máy/phòng" className={inputCls} />
        <select value={newSpace.kind} onChange={(e) => setNewSpace({ ...newSpace, kind: e.target.value })} className={inputCls}>
          <option value="PC">Máy tính (90p)</option>
          <option value="GROUP_ROOM">Phòng học nhóm</option>
          <option value="LOCKER">Tủ gửi đồ</option>
        </select>
        <input value={newSpace.location} onChange={(e) => setNewSpace({ ...newSpace, location: e.target.value })} placeholder="Vị trí (Tầng 2)" className={inputCls} />
        <input type="number" min={1} value={newSpace.capacity} onChange={(e) => setNewSpace({ ...newSpace, capacity: e.target.value })} placeholder="Sức chứa" className={inputCls} />
        <button type="submit" className={btnPrimary}>
          <Plus size={16} /> Thêm
        </button>
      </form>
    </div>
  );
}
