import { useRef, useState } from "react";
import { Banknote, BookCopy, CalendarOff, Clock3, Cpu, Download, FileSpreadsheet, Lock, LockOpen, Pencil, Plus, Save, ScrollText, Trash2, Upload, Users } from "lucide-react";
import { EmptyState, Modal, PageHeader, Pill, StatCard } from "../../components/ui";
import { useLibrary } from "../../context/libraryContext";
import { api } from "../../services/api";
import { formatDate, formatDateTime, formatVND } from "../../utils/helpers";
import { btnPrimary, btnSecondary, inputCls, labelCls, ROLE_LABEL, ROLE_STYLE, TYPE_LABEL } from "../../utils/styles";

/** Trang quản trị: section = overview | users | shelves | config | logs */
export default function AdminDashboard({ section }) {
  return (
    <div className="p-4 sm:p-8">
      {section === "overview" && <Overview />}
      {section === "users" && <UsersSection />}
      {section === "shelves" && <ShelvesSection />}
      {section === "config" && <ConfigSection />}
      {section === "logs" && <LogsSection />}
    </div>
  );
}

/* ------------------------------ TỔNG QUAN ------------------------------ */
function Overview() {
  const { stats, actions, run } = useLibrary();
  if (!stats) return null;
  const maxCat = Math.max(1, ...stats.perCategory.map((c) => c.count));

  return (
    <>
      <PageHeader
        title="Tổng quan hệ thống"
        subtitle="Số liệu thời gian thực từ cơ sở dữ liệu MySQL và giám sát AI Pipeline."
        actions={
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => run(actions.downloadFile("/admin/export/overdue", "bao-cao-qua-han.csv"))}
              className={btnSecondary}
            >
              <FileSpreadsheet size={16} className="text-emerald-600" /> Xuất Excel Quá hạn
            </button>
            <button
              onClick={() => run(actions.downloadFile("/admin/export/penalties", "bao-cao-tien-phat.csv"))}
              className={btnSecondary}
            >
              <FileSpreadsheet size={16} className="text-blue-600" /> Xuất Excel Tiền phạt
            </button>
          </div>
        }
      />
      <div className="mb-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={BookCopy} label="Đầu sách / bản sao" value={`${stats.titles} / ${stats.copies}`} hint={`${stats.digital} tài liệu số`} />
        <StatCard icon={Users} label="Người dùng" value={stats.users} hint={`${stats.locked} đang bị đình chỉ`} tone="violet" />
        <StatCard icon={Clock3} label="Đang mượn" value={stats.borrowing} hint={`${stats.overdue} quá hạn · ${stats.reserving} giữ chỗ`} tone="amber" />
        <StatCard icon={Banknote} label="Tiền phạt đã thu" value={formatVND(stats.paid)} hint={`Chưa thu: ${formatVND(stats.unpaid)}`} tone="emerald" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-2">
          <p className="mb-5 font-bold text-slate-900">Phân bố tài liệu theo chuyên ngành</p>
          <div className="space-y-4">
            {stats.perCategory.map((c) => (
              <div key={c.id}>
                <div className="mb-1 flex justify-between text-sm">
                  <span className="font-medium text-slate-700">{c.name}</span>
                  <span className="font-bold text-slate-900">{c.count}</span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-gradient-to-r from-blue-600 to-indigo-600" style={{ width: `${(c.count / maxCat) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <p className="mb-1 flex items-center gap-2 font-bold text-slate-900">
              <Cpu size={16} className="text-violet-600" /> Giám sát AI Pipeline
            </p>
            <div className="mt-3 space-y-2 text-xs text-slate-600">
              <p className="flex justify-between">
                <span>Tài liệu đã lập chỉ mục:</span>
                <b>{stats.ai?.indexedDocs ?? stats.titles}</b>
              </p>
              <p className="flex justify-between">
                <span>Độ trễ tìm kiếm ngữ nghĩa TB:</span>
                <b>{stats.ai?.avgSemanticMs ?? 0} ms</b>
              </p>
              <p className="flex justify-between">
                <span>Lượt tìm kiếm (Ngữ nghĩa / Tổng):</span>
                <b>
                  {stats.semanticSearches} / {stats.searches}
                </b>
              </p>
              <p className="flex justify-between">
                <span>Tesseract OCR:</span>
                <b className={stats.ai?.ocrAvailable ? "text-emerald-600" : "text-amber-600"}>{stats.ai?.ocrAvailable ? "Sẵn sàng" : "Chưa cài"}</b>
              </p>
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <p className="mb-1 font-bold text-slate-900">Scheduler / Cronjob</p>
            <p className="mb-4 text-xs text-slate-500">Tự động giải phóng giữ chỗ quá 24h, đánh dấu Overdue và mở khóa tài khoản hết hạn đình chỉ.</p>
            <button onClick={() => run(actions.runScheduler())} className={`${btnPrimary} w-full`}>
              Chạy Cronjob ngay
            </button>
          </div>
        </div>
      </div>

      <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <p className="mb-4 font-bold text-slate-900">Danh sách độc giả quá hạn ({stats.overdueList?.length || 0})</p>
        {stats.overdueList?.length ? (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Phiếu</th>
                <th className="px-4 py-2.5">Độc giả</th>
                <th className="px-4 py-2.5">Sách</th>
                <th className="px-4 py-2.5">Hạn trả</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {stats.overdueList.map((b) => (
                <tr key={b.id}>
                  <td className="px-4 py-2.5 font-mono text-xs font-bold">{b.id}</td>
                  <td className="px-4 py-2.5">
                    <span className="font-semibold">{b.userName}</span>{" "}
                    <span className="text-xs text-slate-500">
                      ({TYPE_LABEL[b.userType]} · {b.userCode})
                    </span>
                  </td>
                  <td className="px-4 py-2.5">{b.bookTitle}</td>
                  <td className="px-4 py-2.5 font-bold text-rose-600">{formatDate(b.dueAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-slate-500">Hiện không có độc giả nào quá hạn.</p>
        )}
      </div>
    </>
  );
}

/* ------------------------------ NGƯỜI DÙNG ------------------------------ */
function UserForm({ user, onClose }) {
  const { actions, run } = useLibrary();
  const [f, setF] = useState(user ? { ...user, password: "" } : { name: "", email: "", code: "", role: "librarian", type: "staff", password: "" });
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));

  const save = async () => {
    if (!f.name.trim() || !f.email.trim() || !f.code.trim()) return run({ ok: false, message: "Vui lòng nhập đủ họ tên, email và mã." });
    if (!user && f.password.length < 6) return run({ ok: false, message: "Mật khẩu cần tối thiểu 6 ký tự." });
    const payload = {
      name: f.name.trim(),
      email: f.email.trim(),
      code: f.code.trim(),
      role: f.role,
      type: f.role === "reader" ? (f.type === "staff" ? "student" : f.type) : "staff",
      ...(f.password ? { password: f.password } : {}),
    };
    const r = await run(user ? actions.updateUser(user.id, payload) : actions.addUser(payload));
    if (r.ok) {
      run({ ok: true, message: user ? "Đã cập nhật người dùng." : `Đã tạo tài khoản ${payload.name}.` });
      onClose();
    }
  };
  return (
    <Modal
      title={user ? "Sửa người dùng" : "Thêm người dùng"}
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose} className={btnSecondary}>
            Hủy
          </button>
          <button onClick={save} className={btnPrimary}>
            <Save size={16} /> Lưu
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label className={labelCls}>Họ và tên</label>
          <input value={f.name} onChange={(e) => set("name", e.target.value)} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Email</label>
          <input type="email" value={f.email} onChange={(e) => set("email", e.target.value)} className={inputCls} />
        </div>
        <div className="grid grid-cols-3 gap-4">
          <div>
            <label className={labelCls}>MSSV / Mã</label>
            <input value={f.code} onChange={(e) => set("code", e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Vai trò</label>
            <select value={f.role} onChange={(e) => set("role", e.target.value)} className={inputCls}>
              {Object.entries(ROLE_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Đối tượng</label>
            <select value={f.role === "reader" ? (f.type === "staff" ? "student" : f.type) : "staff"} disabled={f.role !== "reader"} onChange={(e) => set("type", e.target.value)} className={inputCls}>
              <option value="student">Sinh viên</option>
              <option value="lecturer">Giảng viên</option>
              <option value="staff">Cán bộ</option>
            </select>
          </div>
        </div>
        <div>
          <label className={labelCls}>{user ? "Đặt lại mật khẩu (bỏ trống nếu không đổi)" : "Mật khẩu"}</label>
          <input type="password" value={f.password} onChange={(e) => set("password", e.target.value)} placeholder="Tối thiểu 6 ký tự" className={inputCls} />
        </div>
      </div>
    </Modal>
  );
}

function LockModal({ user, onClose }) {
  const { actions, run } = useLibrary();
  const [weeks, setWeeks] = useState(1);
  const [reason, setReason] = useState("Vi phạm nội quy mượn trả thư viện");

  const confirm = async () => {
    const r = await run(actions.updateUser(user.id, { status: "locked", lockWeeks: Number(weeks), lockReason: reason }));
    if (r.ok) {
      run({ ok: true, message: `Đã đình chỉ tài khoản ${user.name}.` });
      onClose();
    }
  };
  return (
    <Modal
      title={`Đình chỉ tài khoản: ${user.name}`}
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose} className={btnSecondary}>
            Hủy
          </button>
          <button onClick={confirm} className={btnPrimary}>
            <Lock size={16} /> Xác nhận khóa
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label className={labelCls}>Thời hạn đình chỉ</label>
          <select value={weeks} onChange={(e) => setWeeks(Number(e.target.value))} className={inputCls}>
            <option value={1}>1 tuần</option>
            <option value={2}>2 tuần</option>
            <option value={3}>3 tuần</option>
            <option value={4}>4 tuần</option>
            <option value={0}>Vô thời hạn (đến khi mở thủ công)</option>
          </select>
        </div>
        <div>
          <label className={labelCls}>Lý do đình chỉ</label>
          <input value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls} />
        </div>
      </div>
    </Modal>
  );
}

function UsersSection() {
  const { users, currentUser, actions, run, notify } = useLibrary();
  const [q, setQ] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [editing, setEditing] = useState(null);
  const [locking, setLocking] = useState(null);
  const [importing, setImporting] = useState(false);
  const [dupMode, setDupMode] = useState("skip");
  const [importReport, setImportReport] = useState(null);
  const excelRef = useRef(null);

  const handleImportExcel = async (file) => {
    if (!file) return;
    setImporting(true);
    setImportReport(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("duplicate_mode", dupMode);
      const res = await api.upload("/admin/users/import-excel", fd);
      setImportReport(res);
      notify(res.message, "success");
      await actions.refresh();
    } catch (err) {
      notify(err.message || "Không thể nhập file Excel.", "error");
    } finally {
      setImporting(false);
      if (excelRef.current) excelRef.current.value = "";
    }
  };

  const list = users.filter((u) => {
    if (roleFilter !== "all" && u.role !== roleFilter) return false;
    if (statusFilter !== "all" && u.status !== statusFilter) return false;
    return `${u.name} ${u.email} ${u.code} ${u.className || ""} ${u.subject || ""}`.toLowerCase().includes(q.toLowerCase());
  });

  return (
    <>
      <PageHeader
        title="Quản lý người dùng (RBAC)"
        subtitle="Nhập danh sách Sinh viên / Giảng viên / Thủ thư từ file Excel (.xlsx), phân quyền và đình chỉ tài khoản."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={excelRef}
              type="file"
              hidden
              accept=".xlsx,.xlsm,.csv"
              onChange={(e) => handleImportExcel(e.target.files?.[0])}
            />
            <select
              value={dupMode}
              onChange={(e) => setDupMode(e.target.value)}
              title="Cách xử lý khi mã số hoặc email trong Excel bị trùng với tài khoản đã có"
              className={`${inputCls} !w-auto !py-2 !text-xs font-semibold`}
            >
              <option value="skip">Khi trùng: Bỏ qua tài khoản trùng (An toàn)</option>
              <option value="update">Khi trùng: Cập nhật thông tin (Giữ nguyên MK)</option>
            </select>
            <button
              onClick={() => run(actions.downloadFile("/admin/users/import-template", "Mau_Nhap_Danh_Sach_Nguoi_Dung_DAU.xlsx"))}
              className={btnSecondary}
            >
              <Download size={16} className="text-emerald-600" /> Tải Excel mẫu
            </button>
            <button
              disabled={importing}
              onClick={() => excelRef.current?.click()}
              className={btnSecondary}
            >
              <Upload size={16} className="text-red-700" /> {importing ? "Đang nhập…" : "Nhập từ Excel (.xlsx)"}
            </button>
            <button onClick={() => setEditing("new")} className={btnPrimary}>
              <Plus size={16} /> Thêm người dùng
            </button>
          </div>
        }
      />
      {importReport && (
        <div className="mb-4 rounded-2xl border border-emerald-200 bg-emerald-50/80 p-4 text-xs text-emerald-900">
          <p className="font-bold">{importReport.message}</p>
          <div className="mt-1.5 flex flex-wrap gap-2 text-[11px]">
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-800">Thêm mới: {importReport.created ?? 0}</span>
            <span className="rounded-full bg-blue-100 px-2.5 py-0.5 font-semibold text-blue-800">Cập nhật: {importReport.updated ?? 0}</span>
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-semibold text-amber-800">Trùng đã bỏ qua: {importReport.skippedDuplicates ?? 0}</span>
            {(importReport.skippedErrors ?? 0) > 0 && (
              <span className="rounded-full bg-rose-100 px-2.5 py-0.5 font-semibold text-rose-800">Dòng lỗi: {importReport.skippedErrors}</span>
            )}
          </div>
          {importReport.errors?.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-rose-700">
              {importReport.errors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="mb-4 flex flex-wrap gap-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm theo tên, email, mã…" className={`${inputCls} max-w-sm`} />
        <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className={`${inputCls} !w-44`}>
          <option value="all">Tất cả vai trò</option>
          <option value="reader">Độc giả</option>
          <option value="librarian">Thủ thư</option>
          <option value="admin">Admin</option>
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={`${inputCls} !w-44`}>
          <option value="all">Tất cả trạng thái</option>
          <option value="active">Hoạt động</option>
          <option value="locked">Đình chỉ</option>
        </select>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">Người dùng</th>
              <th className="px-4 py-3">Mã</th>
              <th className="px-4 py-3">Vai trò</th>
              <th className="px-4 py-3">Trạng thái</th>
              <th className="px-4 py-3 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {list.map((u) => (
              <tr key={u.id}>
                <td className="px-4 py-3">
                  <p className="font-semibold text-slate-900">{u.name}</p>
                  <p className="text-xs text-slate-500">
                    {TYPE_LABEL[u.type]}
                    {u.className ? ` · Lớp ${u.className}` : ""}
                    {u.subject ? ` · Môn: ${u.subject}` : ""}
                    {!u.className && !u.subject ? ` · ${u.email}` : ""}
                  </p>
                </td>
                <td className="px-4 py-3 font-mono text-xs">{u.code}</td>
                <td className="px-4 py-3">
                  <select
                    disabled={u.id === currentUser.id}
                    value={u.role}
                    onChange={(e) => run(actions.updateUser(u.id, { role: e.target.value }))}
                    className={`rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset outline-none ${ROLE_STYLE[u.role]}`}
                  >
                    {Object.entries(ROLE_LABEL).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-4 py-3">
                  <Pill className={u.status === "active" ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-rose-50 text-rose-700 ring-rose-200"}>
                    {u.status === "active" ? "Hoạt động" : u.lockedUntil ? `Khóa đến ${formatDate(u.lockedUntil)}` : "Đình chỉ"}
                  </Pill>
                  {u.status === "locked" && u.lockReason && <p className="mt-1 text-[11px] text-rose-600">{u.lockReason}</p>}
                </td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-1">
                    <button
                      disabled={u.id === currentUser.id}
                      title={u.status === "active" ? "Khóa (đình chỉ 1–4 tuần)" : "Mở khóa"}
                      onClick={() => (u.status === "active" ? setLocking(u) : run(actions.updateUser(u.id, { status: "active" })))}
                      className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                    >
                      {u.status === "active" ? <Lock size={16} /> : <LockOpen size={16} />}
                    </button>
                    <button title="Sửa" onClick={() => setEditing(u)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
                      <Pencil size={16} />
                    </button>
                    <button
                      title="Xóa"
                      disabled={u.id === currentUser.id}
                      onClick={() => window.confirm(`Xóa người dùng ${u.name}?`) && run(actions.deleteUser(u.id))}
                      className="rounded-lg p-2 text-rose-500 hover:bg-rose-50 disabled:opacity-30"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing && <UserForm user={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      {locking && <LockModal user={locking} onClose={() => setLocking(null)} />}
    </>
  );
}

/* ------------------------------ KỆ SÁCH & CÂY DANH MỤC ------------------------------ */
function ShelvesSection() {
  const { shelves, categories, books, actions, run } = useLibrary();
  const [f, setF] = useState({ code: "", floor: 1, aisle: "", categoryId: categories[0]?.id || "", capacity: 100 });
  const [catName, setCatName] = useState("");
  const [parentId, setParentId] = useState("");

  const addShelf = async (e) => {
    e.preventDefault();
    if (!f.code.trim()) return run({ ok: false, message: "Vui lòng nhập mã kệ." });
    const r = await run(
      actions.addShelf({
        code: f.code.trim().toUpperCase(),
        floor: Number(f.floor),
        aisle: f.aisle.trim(),
        categoryId: f.categoryId ? Number(f.categoryId) : null,
        capacity: Number(f.capacity),
      }),
    );
    if (r.ok) {
      run({ ok: true, message: `Đã thêm kệ ${f.code.trim().toUpperCase()}.` });
      setF({ ...f, code: "", aisle: "" });
    }
  };

  const addCat = async (e) => {
    e.preventDefault();
    if (!catName.trim()) return;
    const r = await run(actions.addCategory(catName.trim(), parentId ? Number(parentId) : null));
    if (r.ok) {
      run({ ok: true, message: `Đã thêm chuyên ngành "${catName.trim()}".` });
      setCatName("");
      setParentId("");
    }
  };

  const parentName = (pid) => categories.find((c) => c.id === pid)?.name;

  return (
    <>
      <PageHeader title="Cây danh mục & Sơ đồ kệ sách" subtitle="Quản lý danh mục học thuật (cha–con) và vị trí lưu trữ vật lý (Tầng, Dãy, Kệ)." />

      <div className="mb-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <p className="mb-3 text-sm font-bold text-slate-900">Danh mục chuyên ngành</p>
        <div className="mb-4 flex flex-wrap gap-2">
          {categories.map((c) => (
            <span key={c.id} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
              {c.parentId ? `${parentName(c.parentId)} / ${c.name}` : c.name}
              <button onClick={() => run(actions.deleteCategory(c.id))} className="text-slate-400 hover:text-rose-600" title="Xóa chuyên ngành">
                ×
              </button>
            </span>
          ))}
        </div>
        <form onSubmit={addCat} className="flex flex-wrap gap-2">
          <input value={catName} onChange={(e) => setCatName(e.target.value)} placeholder="Tên chuyên ngành mới…" className={`${inputCls} max-w-xs`} />
          <select value={parentId} onChange={(e) => setParentId(e.target.value)} className={`${inputCls} max-w-xs`}>
            <option value="">— Danh mục gốc (không có cha) —</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                Thuộc: {c.name}
              </option>
            ))}
          </select>
          <button type="submit" className={btnSecondary}>
            <Plus size={16} /> Thêm danh mục
          </button>
        </form>
      </div>

      <form onSubmit={addShelf} className="mb-6 grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-6">
        <div>
          <label className={labelCls}>Mã kệ</label>
          <input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} placeholder="CNTT-04" className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Tầng</label>
          <input type="number" min={0} value={f.floor} onChange={(e) => setF({ ...f, floor: e.target.value })} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Dãy</label>
          <input value={f.aisle} onChange={(e) => setF({ ...f, aisle: e.target.value })} placeholder="VD: A" className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Chuyên ngành</label>
          <select value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })} className={inputCls}>
            <option value="">Chung</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelCls}>Sức chứa</label>
          <input type="number" min={1} value={f.capacity} onChange={(e) => setF({ ...f, capacity: e.target.value })} className={inputCls} />
        </div>
        <div className="flex items-end">
          <button type="submit" className={`${btnPrimary} w-full`}>
            <Plus size={16} /> Thêm kệ
          </button>
        </div>
      </form>
      {shelves.length ? (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Vị trí kệ</th>
                <th className="px-4 py-3">Chuyên ngành</th>
                <th className="px-4 py-3">Sử dụng</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shelves.map((s) => {
                const titles = books.filter((b) => b.shelfId === s.id);
                const copies = titles.reduce((n, b) => n + b.counts.total, 0);
                return (
                  <tr key={s.id}>
                    <td className="px-4 py-3 font-bold">
                      Tầng {s.floor}
                      {s.aisle ? ` - Dãy ${s.aisle}` : ""} - Kệ {s.code}
                    </td>
                    <td className="px-4 py-3">{categories.find((c) => c.id === s.categoryId)?.name || "Chung"}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="h-2 w-40 overflow-hidden rounded-full bg-slate-100">
                          <div className="h-full bg-blue-600" style={{ width: `${Math.min(100, (copies / s.capacity) * 100)}%` }} />
                        </div>
                        <span className="text-xs text-slate-500">
                          {copies}/{s.capacity} bản · {titles.length} đầu sách
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button disabled={titles.length > 0} title={titles.length ? "Kệ còn sách" : "Xóa kệ"} onClick={() => run(actions.deleteShelf(s.id))} className="rounded-lg p-2 text-rose-500 hover:bg-rose-50 disabled:opacity-30">
                        <Trash2 size={16} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState icon={BookCopy} title="Chưa có kệ nào" hint="Hãy tạo ít nhất một kệ bằng biểu mẫu phía trên." />
      )}
    </>
  );
}

/* ------------------------------ CẤU HÌNH & LỊCH NGHỈ LỄ ------------------------------ */
function NumField({ label, value, onChange, suffix, step = 1 }) {
  return (
    <div>
      <label className={labelCls}>{label}</label>
      <div className="flex overflow-hidden rounded-xl border border-slate-200 bg-white transition focus-within:border-red-500 focus-within:ring-4 focus-within:ring-red-100">
        <input
          type="number"
          min={0}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="w-full min-w-0 px-3.5 py-2.5 text-sm font-semibold text-slate-800 outline-none"
        />
        {suffix && (
          <span className="flex shrink-0 items-center border-l border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-500">
            {suffix}
          </span>
        )}
      </div>
    </div>
  );
}

function ConfigSection() {
  const { config, holidays, actions, run } = useLibrary();
  const [c, setC] = useState(config);
  const [hDate, setHDate] = useState("");
  const [hName, setHName] = useState("");
  const set = (k, v) => setC((p) => ({ ...p, [k]: v }));

  const addHoliday = async (e) => {
    e.preventDefault();
    if (!hDate || !hName.trim()) return run({ ok: false, message: "Vui lòng chọn ngày và tên ngày lễ." });
    const r = await run(actions.addHoliday(hDate, hName.trim()));
    if (r.ok) {
      setHDate("");
      setHName("");
    }
  };

  return (
    <>
      <PageHeader
        title="Cấu hình quy định & Tham số AI"
        subtitle="Lưu vào MySQL (settings & holidays) và áp dụng ngay cho toàn hệ thống."
        actions={
          <button onClick={() => run(actions.updateConfig(c))} className={btnPrimary}>
            <Save size={16} /> Lưu cấu hình
          </button>
        }
      />
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="space-y-5 rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm">
          <div className="border-b border-slate-100 pb-3">
            <p className="text-base font-extrabold text-slate-900">Hạn mức mượn & Gia hạn</p>
            <p className="text-xs text-slate-500">Tách riêng chính sách giữa Sinh viên và Giảng viên</p>
          </div>

          <div className="rounded-2xl border border-red-100 bg-red-50/40 p-4">
            <p className="mb-3 text-xs font-extrabold uppercase tracking-wide text-red-800">1. Đối tượng Sinh viên</p>
            <div className="grid gap-4 sm:grid-cols-3">
              <NumField label="Số cuốn tối đa" value={c.studentLimit} onChange={(v) => set("studentLimit", v)} suffix="cuốn" />
              <NumField label="Thời hạn mượn" value={c.studentDays} onChange={(v) => set("studentDays", v)} suffix="ngày" />
              <NumField label="Gia hạn thêm" value={c.studentRenewDays} onChange={(v) => set("studentRenewDays", v)} suffix="ngày" />
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4">
            <p className="mb-3 text-xs font-extrabold uppercase tracking-wide text-slate-700">2. Đối tượng Giảng viên</p>
            <div className="grid gap-4 sm:grid-cols-3">
              <NumField label="Số cuốn tối đa" value={c.lecturerLimit} onChange={(v) => set("lecturerLimit", v)} suffix="cuốn" />
              <NumField label="Thời hạn mượn" value={c.lecturerDays} onChange={(v) => set("lecturerDays", v)} suffix="ngày" />
              <NumField label="Gia hạn thêm" value={c.lecturerRenewDays} onChange={(v) => set("lecturerRenewDays", v)} suffix="ngày" />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <NumField label="Số lần gia hạn tối đa" value={c.maxRenewals} onChange={(v) => set("maxRenewals", v)} suffix="lần" />
            <NumField label="Hiệu lực giữ chỗ sách" value={c.reservationHours} onChange={(v) => set("reservationHours", v)} suffix="giờ" />
          </div>
        </section>

        <section className="space-y-5 rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm">
          <div className="border-b border-slate-100 pb-3">
            <p className="text-base font-extrabold text-slate-900">Mức phạt & Bản quyền số</p>
            <p className="text-xs text-slate-500">Áp dụng tự động khi trả trễ, hư hỏng/mất sách và đọc tài liệu số</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <NumField label="Trễ hạn mỗi ngày" value={c.lateFeePerDay} onChange={(v) => set("lateFeePerDay", v)} suffix="đ/ngày" step={500} />
            <NumField label="Mất sách – hệ số giá bìa" value={c.lostMultiplier} onChange={(v) => set("lostMultiplier", v)} suffix="×" step={0.5} />
            <NumField label="Đền sách mới – phí xử lý" value={c.lostReplaceFee} onChange={(v) => set("lostReplaceFee", v)} suffix="đ" step={1000} />
            <NumField label="Hư hỏng – % giá bìa" value={c.damagedPercent} onChange={(v) => set("damagedPercent", v)} suffix="%" />
            <div className="sm:col-span-2">
              <NumField label="Tài liệu số mức Hạn chế – số trang xem trước" value={c.restrictedPreviewPages} onChange={(v) => set("restrictedPreviewPages", v)} suffix="trang" />
            </div>
          </div>
        </section>

        <section className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm xl:col-span-2">
          <p className="mb-4 flex items-center gap-2 text-base font-extrabold text-slate-900">
            <Cpu size={18} className="text-red-700" /> Tham số AI & Vector Database
          </p>
          <div className="grid gap-6 md:grid-cols-3">
            <div>
              <label className={labelCls}>Vector DB Host (ChromaDB)</label>
              <input value={c.vectorHost || ""} onChange={(e) => set("vectorHost", e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>
                Confidence Threshold (Biên mục): <span className="text-red-700">{Math.round(c.confidenceThreshold * 100)}%</span>
              </label>
              <input
                type="range"
                min={0.3}
                max={0.95}
                step={0.01}
                value={c.confidenceThreshold}
                onChange={(e) => set("confidenceThreshold", Number(e.target.value))}
                style={{ "--fill": `${((c.confidenceThreshold - 0.3) / 0.65) * 100}%` }}
                className="range-blue mt-2 w-full"
              />
            </div>
            <div>
              <label className={labelCls}>
                Ngưỡng Cosine (Tìm kiếm ngữ nghĩa): <span className="text-red-700">{Math.round(c.semanticMinScore * 100)}%</span>
              </label>
              <input
                type="range"
                min={0.01}
                max={0.5}
                step={0.01}
                value={c.semanticMinScore}
                onChange={(e) => set("semanticMinScore", Number(e.target.value))}
                style={{ "--fill": `${((c.semanticMinScore - 0.01) / 0.49) * 100}%` }}
                className="range-blue mt-2 w-full"
              />
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm xl:col-span-2">
          <p className="mb-1 flex items-center gap-2 font-bold text-slate-900">
            <CalendarOff size={16} className="text-rose-600" /> Lịch nghỉ Lễ / Tết (tự động trừ khi tính phạt trễ hạn)
          </p>
          <p className="mb-4 text-xs text-slate-500">Các ngày trong danh sách này sẽ không bị tính vào số ngày trễ hạn của độc giả.</p>
          <form onSubmit={addHoliday} className="mb-4 flex flex-wrap gap-3">
            <input type="date" value={hDate} onChange={(e) => setHDate(e.target.value)} className={`${inputCls} !w-48`} />
            <input value={hName} onChange={(e) => setHName(e.target.value)} placeholder="Tên ngày lễ (VD: Quốc khánh 2/9)…" className={`${inputCls} max-w-sm flex-1`} />
            <button type="submit" className={btnSecondary}>
              <Plus size={16} /> Thêm ngày nghỉ
            </button>
          </form>
          {holidays.length ? (
            <div className="flex flex-wrap gap-2">
              {holidays.map((h) => (
                <span key={h.id} className="inline-flex items-center gap-2 rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700 ring-1 ring-inset ring-rose-200">
                  <span className="font-mono">{h.date}</span> · {h.name}
                  <button onClick={() => run(actions.deleteHoliday(h.id))} className="text-rose-400 hover:text-rose-700" title="Xóa">
                    ×
                  </button>
                </span>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-400">Chưa có ngày nghỉ lễ nào được khai báo.</p>
          )}
        </section>
      </div>
    </>
  );
}

/* ------------------------------ NHẬT KÝ HỆ THỐNG ------------------------------ */
function LogsSection() {
  const { logs } = useLibrary();
  return (
    <>
      <PageHeader title="Nhật ký hệ thống (System Logs)" subtitle="Ghi nhận các thao tác quản trị, phân quyền, khóa tài khoản và xuất bản học liệu." />
      {logs.length ? (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Thời gian</th>
                <th className="px-4 py-3">Người thực hiện</th>
                <th className="px-4 py-3">Hành động</th>
                <th className="px-4 py-3">Đối tượng</th>
                <th className="px-4 py-3">Chi tiết</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-3 text-xs text-slate-500">{formatDateTime(l.at)}</td>
                  <td className="px-4 py-3 font-semibold text-slate-800">{l.actorName}</td>
                  <td className="px-4 py-3">
                    <Pill className="bg-slate-100 font-mono text-slate-700 ring-slate-200">{l.action}</Pill>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">{l.target || "—"}</td>
                  <td className="px-4 py-3 text-slate-600">{l.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState icon={ScrollText} title="Chưa có nhật ký nào" />
      )}
    </>
  );
}
