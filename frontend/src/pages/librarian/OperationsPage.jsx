import { useState } from "react";
import {
  Camera, CheckCircle2, ClipboardList, Download, FilePlus2, GraduationCap, KeyRound, Laptop, PackageCheck, Plus, Printer, QrCode, Search, ShoppingCart, Trash2, TriangleAlert, UsersRound, Wrench, XCircle,
} from "lucide-react";
import BarcodeScannerModal from "../../components/BarcodeScannerModal";
import ReaderCodePicker from "../../components/ReaderCodePicker";
import { EmptyState, Modal, PageHeader, Pill, Tabs } from "../../components/ui";
import { useLibrary } from "../../context/libraryContext";
import { API_ORIGIN } from "../../services/api";
import { formatCountdown, formatDateTime, formatVND, useNow } from "../../utils/helpers";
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
    <div className="p-4 sm:p-6 lg:p-8">
      <PageHeader title="Nghiệp vụ kho, Ra trường & Không gian" subtitle="Đề xuất bổ sung tài liệu, kiểm kê kệ sách, xác nhận hoàn thành nghĩa vụ thư viện và phòng máy 90 phút." />
      <Tabs tabs={tabs} active={tab} onChange={setTab} />
      {tab === "requests" && <RequestsTab />}
      {tab === "inventory" && <InventoryTab />}
      {tab === "clearance" && <ClearanceTab />}
      {tab === "spaces" && <SpacesTab />}
    </div>
  );
}

/* ==================== 1. ĐỀ XUẤT BỔ SUNG SÁCH (ACQUISITIONS) ==================== */
const STEP_ORDER = ["PENDING", "APPROVED", "ORDERED", "RECEIVED"];
const REASON_PRESETS = [
  "Phục vụ giảng dạy học phần chuyên ngành",
  "Bổ sung giáo trình chính khóa theo đề cương",
  "Tài liệu tham khảo Đồ án tốt nghiệp / NCKH",
  "Nhu cầu sinh viên mượn cao – kho hiện thiếu bản",
  "Thay thế bản in cũ / hư hỏng trong kho",
  "Cập nhật ấn bản mới nhất theo chương trình đào tạo",
  "Phục vụ ôn thi và thực hành chuyên môn",
];

function exportExcel(filename, sheetTitle, headers, rows) {
  const esc = (v) =>
    String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  const ths = headers
    .map(
      (h) =>
        `<th style="background:#991B1B;color:#FFFFFF;font-weight:bold;border:1px solid #CBD5E1;padding:8px 10px;text-align:center;">${esc(h)}</th>`,
    )
    .join("");
  const trs = rows
    .map(
      (r, idx) =>
        `<tr style="background:${idx % 2 === 1 ? "#F8FAFC" : "#FFFFFF"};">` +
        r
          .map(
            (cell) =>
              `<td style="border:1px solid #CBD5E1;padding:6px 10px;mso-number-format:'\\@';vertical-align:top;">${esc(cell)}</td>`,
          )
          .join("") +
        "</tr>",
    )
    .join("");
  const html =
    `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">` +
    `<head><meta charset="utf-8" /><style>table{border-collapse:collapse;font-family:Arial,sans-serif;font-size:11pt;}</style></head>` +
    `<body><h3 style="font-family:Arial,sans-serif;color:#991B1B;">${esc(sheetTitle)}</h3><table><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></body></html>`;
  const blob = new Blob(["\uFEFF" + html], { type: "application/vnd.ms-excel;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".xls") ? filename : `${filename}.xls`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function RequestsTab() {
  const { bookRequests, books, categories, shelves, actions, run } = useLibrary();
  const [notes, setNotes] = useState({});
  const [edits, setEdits] = useState({}); // { [id]: { quantity, unitPrice, categoryId, shelfId, barcodePrefix } }
  const [stockingId, setStockingId] = useState(null);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [q, setQ] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [newReq, setNewReq] = useState({ title: "", author: "", year: "", quantity: "", unitPrice: "", reason: "" });

  const getEdit = (r) => ({
    quantity: edits[r.id]?.quantity ?? r.quantity ?? 1,
    unitPrice: edits[r.id]?.unitPrice ?? r.unitPrice ?? 0,
    categoryId: edits[r.id]?.categoryId ?? categories[0]?.id ?? "",
    shelfId: edits[r.id]?.shelfId ?? shelves[0]?.id ?? "",
    barcodePrefix: edits[r.id]?.barcodePrefix ?? `DX${r.id}`,
  });
  const setEdit = (id, patch) => setEdits((p) => ({ ...p, [id]: { ...(p[id] || {}), ...patch } }));

  const filtered = bookRequests.filter((r) => {
    if (statusFilter !== "ALL" && r.status !== statusFilter) return false;
    if (!q.trim()) return true;
    return `${r.title} ${r.author} ${r.userName} ${r.userCode}`.toLowerCase().includes(q.toLowerCase());
  });

  const submitNew = async (e) => {
    e.preventDefault();
    if (!newReq.title.trim()) return;
    const res = await run(
      actions.createBookRequest({
        title: newReq.title.trim(),
        author: newReq.author.trim(),
        year: newReq.year ? Number(newReq.year) : null,
        quantity: Math.max(1, Number(newReq.quantity) || 1),
        unitPrice: Math.max(0, Number(newReq.unitPrice) || 0),
        reason: newReq.reason.trim() || "Đề xuất bổ sung bởi Thủ thư",
      }),
    );
    if (res.ok) {
      setNewReq({ title: "", author: "", year: "", quantity: "", unitPrice: "", reason: "" });
      setShowNew(false);
    }
  };

  const exportPurchaseList = () => {
    const list = filtered.length ? filtered : bookRequests;
    const totalQty = list.reduce((s, r) => s + (r.quantity || 1), 0);
    const totalMoney = list.reduce((s, r) => s + (r.quantity || 1) * (r.unitPrice || 0), 0);
    exportExcel(
      "danh-sach-de-xuat-mua-sach.xls",
      "DANH SÁCH ĐỀ XUẤT BỔ SUNG / DUYỆT MUA SÁCH THƯ VIỆN",
      ["Mã", "Nhan đề", "Tác giả", "Năm XB", "Số lượng", "Đơn giá (đ)", "Thành tiền (đ)", "Người đề xuất", "Mã số", "Trạng thái", "Mã sách kho", "Ghi chú Thủ thư"],
      [
        ...list.map((r) => [
          `DX-${r.id}`,
          r.title,
          r.author || "",
          r.year || "",
          r.quantity || 1,
          (r.unitPrice || 0).toLocaleString("vi-VN"),
          ((r.quantity || 1) * (r.unitPrice || 0)).toLocaleString("vi-VN"),
          r.userName,
          r.userCode,
          REQ_META[r.status]?.label || r.status,
          r.createdBookCode || "Chưa nhập kho",
          r.staffNote || "",
        ]),
        ["TỔNG", `${list.length} đầu sách`, "", "", totalQty, "", totalMoney.toLocaleString("vi-VN"), "", "", "", "", ""],
      ],
    );
  };

  const findDuplicate = (title) => {
    const t = (title || "").trim().toLowerCase();
    if (t.length < 4) return null;
    return books.find((b) => b.title.toLowerCase().includes(t) || t.includes(b.title.toLowerCase()));
  };

  const totalBudget = filtered.reduce((s, r) => s + (r.quantity || 1) * (r.unitPrice || 0), 0);

  return (
    <div className="space-y-5">
      {/* Thanh tổng quan & thao tác nhanh */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-100 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => setStatusFilter("ALL")}
            className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${statusFilter === "ALL" ? "bg-red-700 text-white" : "bg-slate-100 text-slate-600 hover:bg-red-50 hover:text-red-700"}`}
          >
            Tất cả ({bookRequests.length})
          </button>
          {Object.entries(REQ_META).map(([k, v]) => {
            const cnt = bookRequests.filter((r) => r.status === k).length;
            return (
              <button
                key={k}
                onClick={() => setStatusFilter(k)}
                className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${statusFilter === k ? "bg-red-700 text-white" : "bg-slate-100 text-slate-600 hover:bg-red-50 hover:text-red-700"}`}
              >
                {v.label} ({cnt})
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-xl bg-red-50 px-3 py-1.5 text-xs font-extrabold text-red-800">
            Tổng kinh phí: {formatVND(totalBudget)}
          </span>
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Tìm tên sách, người đề xuất…"
              className={`${inputCls} !w-52 !py-1.5 !pl-8 !text-xs`}
            />
          </div>
          <button type="button" onClick={() => setShowNew((v) => !v)} className={`${btnPrimary} !py-1.5 !text-xs`}>
            <Plus size={14} /> Tạo đề xuất mua
          </button>
          <button
            type="button"
            disabled={!bookRequests.length}
            onClick={exportPurchaseList}
            className={`${btnSecondary} !py-1.5 !text-xs`}
          >
            <Download size={14} /> Xuất Excel duyệt mua
          </button>
        </div>
      </div>

      {/* Form Thủ thư tự tạo đề xuất bổ sung */}
      {showNew && (
        <form onSubmit={submitNew} className="grid gap-3 rounded-2xl border border-red-200 bg-red-50/40 p-5 shadow-sm sm:grid-cols-6">
          <p className="col-span-full text-sm font-extrabold text-red-900">Tạo phiếu đề xuất bổ sung sách mới</p>
          <input
            required
            value={newReq.title}
            onChange={(e) => setNewReq({ ...newReq, title: e.target.value })}
            placeholder="Nhan đề sách cần mua *"
            className={`${inputCls} sm:col-span-2`}
          />
          <input
            value={newReq.author}
            onChange={(e) => setNewReq({ ...newReq, author: e.target.value })}
            placeholder="Tác giả"
            className={inputCls}
          />
          <input
            type="number"
            value={newReq.year}
            onChange={(e) => setNewReq({ ...newReq, year: e.target.value })}
            placeholder="Năm XB"
            className={inputCls}
          />
          <input
            type="number"
            min={1}
            value={newReq.quantity}
            onChange={(e) => setNewReq({ ...newReq, quantity: e.target.value })}
            placeholder="Số lượng (cuốn)"
            className={inputCls}
          />
          <input
            type="number"
            min={0}
            step={1000}
            value={newReq.unitPrice}
            onChange={(e) => setNewReq({ ...newReq, unitPrice: e.target.value })}
            placeholder="Đơn giá (VNĐ)"
            className={inputCls}
          />
          <input
            value={newReq.reason}
            onChange={(e) => setNewReq({ ...newReq, reason: e.target.value })}
            placeholder="Lý do / Môn học sử dụng (hoặc chọn nhanh bên dưới)"
            className={`${inputCls} sm:col-span-5`}
          />
          <button type="submit" className={btnPrimary}>
            Lưu đề xuất
          </button>
          <div className="col-span-full flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-xs font-semibold text-slate-500">Chọn nhanh lý do:</span>
            {REASON_PRESETS.map((preset) => {
              const active = newReq.reason === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setNewReq({ ...newReq, reason: preset })}
                  className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                    active
                      ? "border-red-600 bg-red-700 text-white shadow-sm"
                      : "border-red-200 bg-white text-slate-700 hover:border-red-400 hover:bg-red-50 hover:text-red-800"
                  }`}
                >
                  {preset}
                </button>
              );
            })}
          </div>
        </form>
      )}

      {!filtered.length ? (
        <EmptyState
          icon={FilePlus2}
          title={bookRequests.length ? "Không có đề xuất nào khớp bộ lọc" : "Chưa có đề xuất bổ sung sách nào"}
          hint="Độc giả / Giảng viên gửi yêu cầu tại mục Thư viện của tôi → Đề xuất mua sách, hoặc Thủ thư bấm 'Tạo đề xuất mua' ở trên."
        />
      ) : (
        <div className="space-y-4">
          {filtered.map((r) => {
            const m = REQ_META[r.status] || REQ_META.PENDING;
            const dup = !r.createdBookId ? findDuplicate(r.title) : null;
            const curNote = notes[r.id] ?? r.staffNote ?? "";
            const ed = getEdit(r);
            const estTotal = (Number(ed.quantity) || 1) * (Number(ed.unitPrice) || 0);
            const stepIdx = STEP_ORDER.indexOf(r.status);
            const isStocking = stockingId === r.id;

            return (
              <div key={r.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-red-200">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-600">DX-{r.id}</span>
                      <p className="text-base font-extrabold text-slate-900">{r.title}</p>
                      <Pill className={m.cls}>{m.label}</Pill>
                      {r.createdBookCode && (
                        <Pill className="bg-emerald-50 text-emerald-700 ring-emerald-200">Đã lên kho: {r.createdBookCode}</Pill>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {[r.author, r.year].filter(Boolean).join(" · ") || "Chưa rõ tác giả"} — Đề xuất bởi <b>{r.userName}</b> ({TYPE_LABEL[r.userType]} · {r.userCode}) · {formatDateTime(r.createdAt)}
                    </p>
                    <p className="mt-1.5 text-xs font-semibold text-slate-700">
                      Số lượng duyệt mua: <b className="text-red-700">{ed.quantity} cuốn</b> · Đơn giá: <b className="text-red-700">{formatVND(ed.unitPrice)}</b> · Thành tiền:{" "}
                      <b className="text-emerald-700">{formatVND(estTotal)}</b>
                    </p>
                    {r.reason && <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700"><b>Lý do:</b> {r.reason}</p>}
                    {dup && (
                      <p className="mt-2 inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800">
                        <TriangleAlert size={14} /> Lưu ý: Kho hiện đã có đầu sách tương tự “{dup.title}” ({dup.counts?.total || 0} bản giấy).
                      </p>
                    )}

                    {/* Thanh tiến trình quy trình duyệt mua 4 bước */}
                    {r.status !== "REJECTED" && (
                      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
                        {STEP_ORDER.map((st, idx) => {
                          const done = stepIdx >= idx;
                          return (
                            <span
                              key={st}
                              className={`rounded-full px-2.5 py-0.5 font-semibold ${done ? "bg-red-50 text-red-700 ring-1 ring-red-200" : "bg-slate-100 text-slate-400"}`}
                            >
                              {idx + 1}. {REQ_META[st].label}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Khu vực nhập Số lượng, Đơn giá, Ghi chú & nút chuyển trạng thái */}
                  <div className="flex w-full flex-col gap-2 lg:w-96">
                    {r.status !== "RECEIVED" && r.status !== "REJECTED" && (
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="mb-0.5 block text-[10px] font-bold uppercase text-slate-500">Số lượng mua</label>
                          <input
                            type="number"
                            min={1}
                            value={ed.quantity}
                            onChange={(e) => setEdit(r.id, { quantity: Math.max(1, Number(e.target.value) || 1) })}
                            className={`${inputCls} !py-1.5 !text-xs font-bold`}
                          />
                        </div>
                        <div>
                          <label className="mb-0.5 block text-[10px] font-bold uppercase text-slate-500">Đơn giá (VNĐ/cuốn)</label>
                          <input
                            type="number"
                            min={0}
                            step={1000}
                            value={ed.unitPrice}
                            onChange={(e) => setEdit(r.id, { unitPrice: Math.max(0, Number(e.target.value) || 0) })}
                            className={`${inputCls} !py-1.5 !text-xs font-bold`}
                          />
                        </div>
                      </div>
                    )}
                    <input
                      value={curNote}
                      onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))}
                      placeholder="Ghi chú gửi tới độc giả (VD: Đã duyệt đợt Q2)…"
                      className={`${inputCls} !py-1.5 !text-xs`}
                    />
                    <div className="flex flex-wrap gap-2">
                      {r.status === "PENDING" && (
                        <>
                          <button
                            onClick={() =>
                              run(
                                actions.reviewBookRequest(r.id, {
                                  status: "APPROVED",
                                  staffNote: curNote || `Đã duyệt mua ${ed.quantity} cuốn.`,
                                  quantity: Number(ed.quantity) || 1,
                                  unitPrice: Number(ed.unitPrice) || 0,
                                }),
                              )
                            }
                            className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white transition hover:bg-emerald-700"
                          >
                            <CheckCircle2 size={14} /> Duyệt mua
                          </button>
                          <button
                            onClick={() =>
                              run(
                                actions.reviewBookRequest(r.id, {
                                  status: "REJECTED",
                                  staffNote: curNote || "Chưa phù hợp danh mục bổ sung kỳ này.",
                                }),
                              )
                            }
                            className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100"
                          >
                            <XCircle size={14} /> Từ chối
                          </button>
                        </>
                      )}
                      {r.status === "APPROVED" && (
                        <button
                          onClick={() =>
                            run(
                              actions.reviewBookRequest(r.id, {
                                status: "ORDERED",
                                staffNote: curNote || `Đã đặt mua ${ed.quantity} cuốn (${formatVND(estTotal)}).`,
                                quantity: Number(ed.quantity) || 1,
                                unitPrice: Number(ed.unitPrice) || 0,
                              }),
                            )
                          }
                          className={`${btnPrimary} w-full !py-2 !text-xs`}
                        >
                          <ShoppingCart size={14} /> Đánh dấu Đã đặt hàng
                        </button>
                      )}
                      {r.status === "ORDERED" && !isStocking && (
                        <button
                          onClick={() => setStockingId(r.id)}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white transition hover:bg-emerald-700"
                        >
                          <PackageCheck size={14} /> Nhập kho & Lên kệ ngay ({ed.quantity} bản)
                        </button>
                      )}
                      {r.status === "RECEIVED" && (
                        <div className="w-full rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-center text-xs font-semibold text-emerald-800">
                          {r.createdBookCode
                            ? `✓ Đã tự động nhập vào Kho Sách giấy (${r.createdBookCode}) — xem tại mục “Quản lý sách”`
                            : "✓ Đã nhập kho (phiếu cũ — có thể bấm Nhập lại vào kho nếu chưa tạo sách)"}
                        </div>
                      )}
                      {r.status === "REJECTED" && (
                        <button
                          onClick={() => run(actions.reviewBookRequest(r.id, { status: "PENDING", staffNote: curNote }))}
                          className={`${btnSecondary} w-full !py-1.5 !text-xs`}
                        >
                          Mở lại xét duyệt
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Khung chọn Chuyên ngành, Kệ & Tiền tố Mã cá biệt để tự động tạo sách vào kho */}
                {isStocking && (
                  <div className="mt-4 grid gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 sm:grid-cols-4">
                    <p className="col-span-full text-xs font-extrabold text-emerald-900">
                      Xác nhận nhập kho tự động: tạo đầu sách mới + sinh sẵn {ed.quantity} bản sao (AVAILABLE) trong “Quản lý sách → Sách giấy”
                    </p>
                    <div>
                      <label className="mb-1 block text-[10px] font-bold uppercase text-slate-600">Chuyên ngành</label>
                      <select
                        value={ed.categoryId}
                        onChange={(e) => setEdit(r.id, { categoryId: Number(e.target.value) })}
                        className={`${inputCls} !py-1.5 !text-xs`}
                      >
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] font-bold uppercase text-slate-600">Xếp vào kệ</label>
                      <select
                        value={ed.shelfId}
                        onChange={(e) => setEdit(r.id, { shelfId: Number(e.target.value) })}
                        className={`${inputCls} !py-1.5 !text-xs`}
                      >
                        {shelves.map((s) => (
                          <option key={s.id} value={s.id}>
                            Tầng {s.floor}
                            {s.aisle ? ` - Dãy ${s.aisle}` : ""} - Kệ {s.code}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] font-bold uppercase text-slate-600">Tiền tố Mã cá biệt</label>
                      <input
                        value={ed.barcodePrefix}
                        onChange={(e) => setEdit(r.id, { barcodePrefix: e.target.value })}
                        placeholder={`DX${r.id}`}
                        className={`${inputCls} !py-1.5 !text-xs font-mono`}
                      />
                    </div>
                    <div className="flex items-end gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await run(
                            actions.reviewBookRequest(r.id, {
                              status: "RECEIVED",
                              staffNote: curNote || `Đã nhập kho ${ed.quantity} cuốn.`,
                              quantity: Number(ed.quantity) || 1,
                              unitPrice: Number(ed.unitPrice) || 0,
                              categoryId: ed.categoryId ? Number(ed.categoryId) : null,
                              shelfId: ed.shelfId ? Number(ed.shelfId) : null,
                              barcodePrefix: ed.barcodePrefix || `DX${r.id}`,
                            }),
                          );
                          if (res.ok) setStockingId(null);
                        }}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        <PackageCheck size={14} /> Xác nhận nhập kho
                      </button>
                      <button type="button" onClick={() => setStockingId(null)} className={`${btnSecondary} !py-1.5 !text-xs`}>
                        Hủy
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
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
  const [copyQuery, setCopyQuery] = useState("");
  const [copyFilter, setCopyFilter] = useState("ISSUE"); // ISSUE | ALL

  const selectedShelf = shelves.some((s) => s.id === Number(shelfId)) ? Number(shelfId) : shelves[0]?.id || "";
  const expectedOnShelf = books
    .filter((b) => b.shelfId === Number(selectedShelf))
    .flatMap((b) => (b.copies || []).filter((c) => c.status === "AVAILABLE").map((c) => ({ ...c, title: b.title })));

  const allCopies = books.flatMap((b) => (b.copies || []).map((c) => ({ ...c, title: b.title, shelfLabel: b.shelfLabel })));
  const shownCopies = allCopies.filter((c) => {
    if (copyFilter === "ISSUE" && !["DAMAGED", "MAINTENANCE", "WEEDED"].includes(c.status)) return false;
    if (!copyQuery.trim()) return true;
    return `${c.barcode} ${c.title} ${c.status}`.toLowerCase().includes(copyQuery.toLowerCase());
  });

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
          <div className="flex items-center justify-between">
            <p className="font-extrabold text-slate-900">Kiểm kê định kỳ theo kệ (Stocktaking)</p>
            <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-bold text-red-700">
              Kỳ vọng: {expectedOnShelf.length} bản
            </span>
          </div>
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

          {expectedOnShelf.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-600">Bản sao đang kỳ vọng trên kệ này:</span>
                <button
                  type="button"
                  onClick={() => setRawCodes(expectedOnShelf.map((c) => c.barcode).join("\n"))}
                  className="font-bold text-red-700 hover:underline"
                >
                  Điền nhanh tất cả ({expectedOnShelf.length})
                </button>
              </div>
              <div className="flex max-h-20 flex-wrap gap-1.5 overflow-y-auto">
                {expectedOnShelf.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setRawCodes((cur) => (cur.includes(c.barcode) ? cur : cur.trim() ? `${cur.trim()}\n${c.barcode}` : c.barcode))}
                    className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 hover:border-red-300 hover:text-red-700"
                    title={c.title}
                  >
                    + {c.barcode}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-bold uppercase tracking-wide text-slate-500">Danh sách mã cá biệt quét được trên kệ</label>
              <button type="button" onClick={() => setScanOpen(true)} className="inline-flex items-center gap-1 text-xs font-bold text-red-700 hover:underline">
                <Camera size={14} /> Quét bằng Webcam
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
            <div className="rounded-2xl border border-red-200 bg-red-50/70 p-5 text-sm">
              <p className="font-extrabold text-red-900">Kết quả đối chiếu vừa chạy</p>
              <p className="mt-1 text-xs text-slate-700">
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
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 font-extrabold text-slate-900">
                <Wrench size={16} className="text-red-700" /> Bảo trì, Hư hỏng & Thanh lọc
              </p>
              <div className="flex gap-1 rounded-lg bg-slate-100 p-0.5 text-xs">
                <button
                  onClick={() => setCopyFilter("ISSUE")}
                  className={`rounded-md px-2.5 py-1 font-bold ${copyFilter === "ISSUE" ? "bg-white text-red-700 shadow-xs" : "text-slate-500"}`}
                >
                  Đang xử lý
                </button>
                <button
                  onClick={() => setCopyFilter("ALL")}
                  className={`rounded-md px-2.5 py-1 font-bold ${copyFilter === "ALL" ? "bg-white text-red-700 shadow-xs" : "text-slate-500"}`}
                >
                  Toàn kho ({allCopies.length})
                </button>
              </div>
            </div>

            <div className="relative mb-3">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={copyQuery}
                onChange={(e) => setCopyQuery(e.target.value)}
                placeholder="Tìm mã cá biệt hoặc tên sách để đưa đi bảo trì / thanh lọc…"
                className={`${inputCls} !py-1.5 !pl-8 !text-xs`}
              />
            </div>

            {shownCopies.length ? (
              <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto text-xs">
                {shownCopies.map((c) => (
                  <div key={c.id} className="flex flex-wrap items-center gap-2 py-2.5">
                    <span className="font-mono font-bold text-slate-800">{c.barcode}</span>
                    <span className="min-w-0 flex-1 truncate text-slate-600">{c.title}</span>
                    <Pill className={COPY_STATUS_STYLE[c.status]}>{c.status}</Pill>
                    {c.status !== "AVAILABLE" && c.status !== "BORROWED" && (
                      <button onClick={() => run(actions.setCopyStatus(c.id, "AVAILABLE"))} className="font-bold text-emerald-700 hover:underline">
                        Về kệ
                      </button>
                    )}
                    {c.status !== "MAINTENANCE" && c.status !== "BORROWED" && (
                      <button onClick={() => run(actions.setCopyStatus(c.id, "MAINTENANCE"))} className="font-bold text-amber-700 hover:underline">
                        Bảo trì
                      </button>
                    )}
                    {c.status !== "WEEDED" && c.status !== "BORROWED" && (
                      <button onClick={() => run(actions.setCopyStatus(c.id, "WEEDED"))} className="inline-flex items-center gap-0.5 font-bold text-rose-600 hover:underline">
                        <Trash2 size={11} /> Thanh lọc
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="py-4 text-center text-xs text-slate-400">
                {copyFilter === "ISSUE"
                  ? "Chưa có bản sao nào đang hư hỏng/bảo trì. Bấm tab 'Toàn kho' để chọn sách đưa đi bảo trì hoặc thanh lọc."
                  : "Chưa có bản sao sách giấy nào trong kho."}
              </p>
            )}
          </div>
        </div>
      </div>

      {audits.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
            <span className="text-sm font-extrabold text-slate-900">Lịch sử biên bản kiểm kê ({audits.length})</span>
            <button
              type="button"
              onClick={() =>
                exportExcel(
                  "lich-su-kiem-ke-kho.xls",
                  "LỊCH SỬ BIÊN BẢN KIỂM KÊ KHO SÁCH THƯ VIỆN",
                  ["Thời gian", "Kệ", "Thủ thư", "Kỳ vọng", "Quét được", "Bản thiếu", "Bản xếp nhầm"],
                  audits.map((a) => [
                    formatDateTime(a.at),
                    a.shelfCode,
                    a.librarianName,
                    a.expectedCount,
                    a.scannedCount,
                    a.missing.join("; "),
                    a.misplaced.join("; "),
                  ]),
                )
              }
              className={`${btnSecondary} !py-1 !text-xs`}
            >
              <Download size={13} /> Xuất Excel
            </button>
          </div>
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
  const [userId, setUserId] = useState("");
  const [info, setInfo] = useState(null);

  const selectedId = readers.some((r) => r.id === Number(userId)) ? Number(userId) : "";
  const check = async () => {
    if (!selectedId) return run({ ok: false, message: "Vui lòng nhập và chọn Mã số sinh viên / giảng viên." });
    const r = await run(actions.checkClearance(selectedId));
    if (r.ok) setInfo(r.data);
  };

  if (!readers.length) return <EmptyState icon={GraduationCap} title="Chưa có tài khoản độc giả nào" />;

  return (
    <div className="max-w-2xl space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <p className="text-sm text-slate-600">
        Kiểm tra điều kiện <b>không nợ sách, không giữ chỗ, không nợ tiền phạt</b> để cấp Giấy xác nhận hoàn thành nghĩa vụ thư viện cho sinh viên ra trường / bảo lưu.
      </p>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-64 flex-1">
          <ReaderCodePicker
            readers={readers}
            value={selectedId}
            onChange={(id) => {
              setUserId(id);
              setInfo(null);
            }}
            placeholder="Nhập MSSV cần kiểm tra ra trường (VD: 2251220008)…"
          />
        </div>
        <button onClick={check} disabled={!selectedId} className={btnPrimary}>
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
  const [readerId, setReaderId] = useState("");
  const [seatPicks, setSeatPicks] = useState({});
  const [newSpace, setNewSpace] = useState({ code: "", name: "", kind: "PC", location: "", capacity: 1 });
  const [qrSpace, setQrSpace] = useState(null); // single space or "ALL"

  const selectedReader = readers.some((r) => r.id === Number(readerId)) ? Number(readerId) : "";
  const origin = typeof window !== "undefined" ? window.location.origin : "https://do-an-thu-vien-so-2251220008.vercel.app";
  const qrImgUrl = (code) => `${API_ORIGIN}/api/operations/spaces/${encodeURIComponent(code)}/qr?origin=${encodeURIComponent(origin)}`;

  const add = async (e) => {
    e.preventDefault();
    if (!newSpace.code.trim() || !newSpace.name.trim()) return run({ ok: false, message: "Nhập mã và tên tài nguyên." });
    const r = await run(actions.createSpace({ ...newSpace, capacity: Number(newSpace.capacity) || 1 }));
    if (r.ok) setNewSpace({ code: "", name: "", kind: "PC", location: "", capacity: 1 });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-red-100 bg-white p-5 shadow-sm">
        <div className="min-w-64 flex-1">
          {readers.length > 0 ? (
            <ReaderCodePicker
              readers={readers}
              value={selectedReader}
              onChange={setReaderId}
              label="Check-in thủ công (dự phòng) theo Mã số (MSSV / Mã GV)"
              placeholder="Nhập MSSV / Mã GV để Check-in (VD: 2251220008)…"
            />
          ) : (
            <p className="text-xs text-slate-600">
              Bạn đọc tự quét <b>mã QR dán trên mỗi bàn máy tính / phòng học</b> bằng điện thoại để Check-in tại chỗ.
            </p>
          )}
        </div>
        <button type="button" onClick={() => setQrSpace("ALL")} className={btnPrimary}>
          <QrCode size={16} /> In tất cả mã QR dán bàn ({spaces.length})
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {spaces.map((s) => {
          const km = KIND_META[s.kind] || KIND_META.PC;
          const isMulti = (s.capacity || 1) > 1;
          const avail = s.availableSeats ?? (s.booking ? 0 : s.capacity || 1);
          const used = s.usedSeats ?? Math.max(0, (s.capacity || 1) - avail);
          const bks = s.bookings?.length ? s.bookings : s.booking ? [s.booking] : [];
          const chosenSeats = Math.min(Math.max(1, seatPicks[s.id] || 1), Math.max(1, avail));
          return (
            <div key={s.id} className={`rounded-2xl border p-4 shadow-sm ${used > 0 ? "border-amber-200 bg-amber-50/30" : "border-slate-200 bg-white"}`}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <Pill className={km.cls}>
                  <km.icon size={12} /> {s.code}
                </Pill>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setQrSpace(s)}
                    title="Xem mã QR dán trên bàn"
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:border-red-300 hover:text-red-700"
                  >
                    <QrCode size={14} />
                  </button>
                  <Pill
                    className={
                      avail === 0
                        ? "bg-rose-100 text-rose-800 ring-rose-200"
                        : used > 0
                          ? "bg-sky-50 text-sky-700 ring-sky-200"
                          : "bg-emerald-50 text-emerald-700 ring-emerald-200"
                    }
                  >
                    {isMulti ? (avail === 0 ? `Kín ${used}/${s.capacity}` : used > 0 ? `Còn ${avail}/${s.capacity}` : "Trống") : s.booking ? (s.booking.status === "BOOKED" ? "Đã đặt" : "Đang dùng") : "Trống"}
                  </Pill>
                </div>
              </div>
              <p className="font-bold text-slate-900">{s.name}</p>
              <p className="text-xs text-slate-500">
                {s.location} · {s.capacity} chỗ{isMulti ? ` (trống ${avail})` : ""}
              </p>

              {bks.length > 0 && (
                <div className="mt-3 space-y-2">
                  {bks.map((bk) => {
                    const left = bk.dueAt - now;
                    return (
                      <div key={bk.id} className="space-y-1.5 rounded-xl border border-amber-200/70 bg-white/80 p-2.5">
                        <p className="text-xs text-slate-700">
                          {bk.status === "BOOKED" ? "Đặt trước:" : "Đang dùng:"} <b>{bk.userName}</b> ({bk.userCode})
                          {isMulti && <span className="ml-1 rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-red-700">{bk.seats || 1} chỗ</span>}
                        </p>
                        <p className={`font-mono text-xs font-extrabold ${left <= 0 ? "text-rose-600" : "text-amber-700"}`}>
                          {bk.status === "BOOKED" ? `Hẹn lúc ${formatDateTime(bk.scheduledAt)}` : formatCountdown(left)}
                        </p>
                        <div className="flex gap-1.5">
                          {bk.status === "BOOKED" && (
                            <button onClick={() => run(actions.checkinSpace(bk.id))} className={`${btnPrimary} flex-1 !py-1 !text-[11px]`}>
                              Check-in
                            </button>
                          )}
                          <button onClick={() => run(actions.checkoutSpace(bk.id))} className={`${btnSecondary} flex-1 !py-1 !text-[11px]`}>
                            {bk.status === "BOOKED" ? "Hủy đặt" : "Trả chỗ"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {avail > 0 && (
                <div className="mt-3 space-y-2">
                  {isMulti && (
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-500">Số chỗ Check-in:</span>
                      <select
                        value={chosenSeats}
                        onChange={(e) => setSeatPicks((p) => ({ ...p, [s.id]: Number(e.target.value) }))}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-bold"
                      >
                        {Array.from({ length: avail }, (_, i) => i + 1).map((n) => (
                          <option key={n} value={n}>
                            {n} chỗ
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <button
                    disabled={!selectedReader}
                    onClick={() =>
                      run(
                        actions.bookSpace(s.id, {
                          userId: Number(selectedReader),
                          minutes: s.kind === "PC" ? 90 : 120,
                          seats: isMulti ? chosenSeats : 1,
                        }),
                      )
                    }
                    className={`${btnPrimary} w-full !py-1.5 !text-xs`}
                  >
                    Check-in{isMulti ? ` ${chosenSeats} chỗ` : ""} ({s.kind === "PC" ? "90 phút" : "120 phút"})
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {qrSpace && (
        <Modal
          title={qrSpace === "ALL" ? "Bộ mã QR dán trên bàn máy tính & phòng học" : `Mã QR Check-in tại bàn — ${qrSpace.code}`}
          onClose={() => setQrSpace(null)}
          wide={qrSpace === "ALL"}
          footer={
            <>
              <button onClick={() => setQrSpace(null)} className={btnSecondary}>
                Đóng
              </button>
              <button onClick={() => window.print()} className={btnPrimary}>
                <Printer size={16} /> In mã QR dán bàn
              </button>
            </>
          }
        >
          <p className="mb-4 text-xs text-slate-600">
            Bạn đọc dùng camera điện thoại quét mã QR này để tự động Check-in tại chỗ. Nếu bàn đã có lịch đặt sau đó, hệ thống tự tính thời gian hoàn trả hoặc thông báo quay lại sau khi người đặt trước hết giờ.
          </p>
          <div className={`grid gap-4 ${qrSpace === "ALL" ? "sm:grid-cols-2 lg:grid-cols-3" : "grid-cols-1"}`}>
            {(qrSpace === "ALL" ? spaces : [qrSpace]).map((sp) => (
              <div key={sp.id} className="flex flex-col items-center rounded-2xl border border-slate-200 bg-white p-4 text-center">
                <img src={qrImgUrl(sp.code)} alt={`QR ${sp.code}`} className="h-44 w-44 rounded-lg border border-slate-100" />
                <p className="mt-2 font-mono text-base font-extrabold text-red-700">{sp.code}</p>
                <p className="text-xs font-bold text-slate-800">{sp.name}</p>
                <p className="text-[11px] text-slate-500">{sp.location}</p>
              </div>
            ))}
          </div>
        </Modal>
      )}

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
