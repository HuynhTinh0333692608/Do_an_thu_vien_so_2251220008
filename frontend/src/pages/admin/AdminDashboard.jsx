import { useState } from "react";
import { Banknote, BookCopy, Clock3, Cpu, Lock, LockOpen, Pencil, Plus, Save, Trash2, Users } from "lucide-react";
import { EmptyState, Modal, PageHeader, Pill, StatCard } from "../../components/ui";
import { CATEGORIES } from "../../data/mockData";
import { useLibrary } from "../../context/libraryContext";
import { formatVND, isActiveBorrow } from "../../utils/helpers";
import { btnPrimary, btnSecondary, inputCls, labelCls, ROLE_LABEL, ROLE_STYLE, TYPE_LABEL } from "../../utils/styles";

/** Trang quản trị: section = overview | users | shelves | config */
export default function AdminDashboard({ section }) {
  return (
    <div className="p-8">
      {section === "overview" && <Overview />}
      {section === "users" && <UsersSection />}
      {section === "shelves" && <ShelvesSection />}
      {section === "config" && <ConfigSection />}
    </div>
  );
}

/* ------------------------------ TỔNG QUAN ------------------------------ */
function Overview() {
  const { books, users, borrows, penalties, searchHistory, reservations, actions, run } = useLibrary();
  const totalCopies = books.reduce((s, b) => s + b.copies.length, 0);
  const active = borrows.filter(isActiveBorrow);
  const overdue = borrows.filter((b) => b.status === "OVERDUE").length;
  const unpaid = penalties.filter((p) => !p.paid).reduce((s, p) => s + p.amount, 0);
  const paid = penalties.filter((p) => p.paid).reduce((s, p) => s + p.amount, 0);
  const maxCat = Math.max(1, ...CATEGORIES.map((c) => books.filter((b) => b.categoryId === c.id).length));
  const semanticCount = searchHistory.filter((h) => h.mode === "semantic").length;

  const runCron = () => {
    const r = actions.runScheduler();
    run({ ok: true, message: `Cronjob: giải phóng ${r.released} giữ chỗ quá hạn, đánh dấu ${r.overdue} phiếu Overdue.` });
  };

  return (
    <>
      <PageHeader title="Tổng quan hệ thống" subtitle="Số liệu thời gian thực của thư viện truyền thống & thư viện số." />
      <div className="mb-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={BookCopy} label="Đầu sách / bản sao" value={`${books.length} / ${totalCopies}`} hint={`${books.filter((b) => b.hasDigital).length} tài liệu số`} />
        <StatCard icon={Users} label="Người dùng" value={users.length} hint={`${users.filter((u) => u.status === "locked").length} đang bị đình chỉ`} tone="violet" />
        <StatCard icon={Clock3} label="Đang mượn" value={active.length} hint={`${overdue} quá hạn · ${reservations.filter((r) => r.status === "ACTIVE").length} giữ chỗ`} tone="amber" />
        <StatCard icon={Banknote} label="Tiền phạt đã thu" value={formatVND(paid)} hint={`Chưa thu: ${formatVND(unpaid)}`} tone="emerald" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-2">
          <p className="mb-5 font-bold text-slate-900">Phân bố tài liệu theo chuyên ngành</p>
          <div className="space-y-4">
            {CATEGORIES.map((c) => {
              const n = books.filter((b) => b.categoryId === c.id).length;
              return (
                <div key={c.id}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span className="font-medium text-slate-700">{c.name}</span>
                    <span className="font-bold text-slate-900">{n}</span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-gradient-to-r from-blue-600 to-indigo-600" style={{ width: `${(n / maxCat) * 100}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <p className="mb-1 flex items-center gap-2 font-bold text-slate-900">
              <Cpu size={16} className="text-violet-600" /> Scheduler / Cronjob
            </p>
            <p className="mb-4 text-xs text-slate-500">Tự động chạy mỗi 20 giây (demo): giải phóng giữ chỗ &gt; 24h, quét phiếu Overdue.</p>
            <button onClick={runCron} className={`${btnPrimary} w-full`}>
              Chạy Cronjob ngay
            </button>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <p className="mb-1 font-bold text-slate-900">search_history</p>
            <p className="text-3xl font-extrabold text-slate-900">{searchHistory.length}</p>
            <p className="text-xs text-slate-500">lượt tìm kiếm · {semanticCount} lượt ngữ nghĩa AI</p>
          </div>
        </div>
      </div>
    </>
  );
}

/* ------------------------------ NGƯỜI DÙNG ------------------------------ */
function UserForm({ user, onClose }) {
  const { actions, run } = useLibrary();
  const [f, setF] = useState(user || { name: "", email: "", code: "", role: "reader", type: "student" });
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));
  const save = () => {
    if (!f.name.trim() || !f.email.trim() || !f.code.trim()) return run({ ok: false, message: "Vui lòng nhập đủ họ tên, email và mã." });
    const patch = { ...f, type: f.role === "reader" ? (f.type === "staff" ? "student" : f.type) : "staff" };
    const r = run(user ? actions.updateUser(user.id, patch) : actions.addUser(patch));
    if (r.ok) onClose();
    return r;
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
            <select value={f.role === "reader" ? f.type : "staff"} disabled={f.role !== "reader"} onChange={(e) => set("type", e.target.value)} className={inputCls}>
              <option value="student">Sinh viên</option>
              <option value="lecturer">Giảng viên</option>
              <option value="staff">Cán bộ</option>
            </select>
          </div>
        </div>
      </div>
    </Modal>
  );
}

function UsersSection() {
  const { users, currentUser, actions, run } = useLibrary();
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState(null); // null | "new" | user
  const list = users.filter((u) => `${u.name} ${u.email} ${u.code}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <>
      <PageHeader
        title="Quản lý người dùng (RBAC)"
        subtitle="Thêm, sửa, xóa, đổi vai trò và đình chỉ tài khoản vi phạm."
        actions={
          <button onClick={() => setEditing("new")} className={btnPrimary}>
            <Plus size={16} /> Thêm người dùng
          </button>
        }
      />
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm theo tên, email, mã…" className={`${inputCls} mb-4 max-w-md`} />
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-sm">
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
                    {u.email} · {TYPE_LABEL[u.type]}
                  </p>
                </td>
                <td className="px-4 py-3 font-mono text-xs">{u.code}</td>
                <td className="px-4 py-3">
                  <select
                    value={u.role}
                    onChange={(e) => run(actions.updateUser(u.id, { role: e.target.value, type: e.target.value === "reader" ? (u.type === "staff" ? "student" : u.type) : "staff" }))}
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
                  <Pill className={u.status === "active" ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-rose-50 text-rose-700 ring-rose-200"}>{u.status === "active" ? "Hoạt động" : "Đình chỉ"}</Pill>
                </td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-1">
                    <button
                      title={u.status === "active" ? "Khóa (đình chỉ)" : "Mở khóa"}
                      onClick={() => run(actions.updateUser(u.id, { status: u.status === "active" ? "locked" : "active" }))}
                      className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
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
    </>
  );
}

/* ------------------------------ KỆ SÁCH ------------------------------ */
function ShelvesSection() {
  const { shelves, books, actions, run } = useLibrary();
  const [f, setF] = useState({ code: "", floor: 1, categoryId: "cntt", capacity: 100 });
  const add = (e) => {
    e.preventDefault();
    if (!f.code.trim()) return run({ ok: false, message: "Vui lòng nhập mã kệ." });
    const r = run(actions.addShelf({ ...f, code: f.code.trim().toUpperCase(), floor: Number(f.floor), capacity: Number(f.capacity) }));
    if (r.ok) setF({ ...f, code: "" });
    return r;
  };
  return (
    <>
      <PageHeader title="Quản lý kệ sách" subtitle="Vị trí kệ được hiển thị trên thẻ sách của độc giả (VD: Tầng 2 - Kệ CNTT-04)." />
      <form onSubmit={add} className="mb-6 grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-5">
        <div>
          <label className={labelCls}>Mã kệ</label>
          <input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} placeholder="CNTT-05" className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Tầng</label>
          <input type="number" min={1} value={f.floor} onChange={(e) => setF({ ...f, floor: e.target.value })} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Chuyên ngành</label>
          <select value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })} className={inputCls}>
            {CATEGORIES.map((c) => (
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
                <th className="px-4 py-3">Kệ</th>
                <th className="px-4 py-3">Chuyên ngành</th>
                <th className="px-4 py-3">Sử dụng</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shelves.map((s) => {
                const titles = books.filter((b) => b.shelfCode === s.code);
                const copies = titles.reduce((n, b) => n + b.copies.length, 0);
                return (
                  <tr key={s.id}>
                    <td className="px-4 py-3 font-bold">
                      Tầng {s.floor} - Kệ {s.code}
                    </td>
                    <td className="px-4 py-3">{CATEGORIES.find((c) => c.id === s.categoryId)?.name}</td>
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
        <EmptyState icon={BookCopy} title="Chưa có kệ nào" />
      )}
    </>
  );
}

/* ------------------------------ CẤU HÌNH ------------------------------ */
function NumField({ label, value, onChange, suffix, step = 1 }) {
  return (
    <div>
      <label className={labelCls}>{label}</label>
      <div className="relative">
        <input type="number" min={0} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className={inputCls} />
        {suffix && <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">{suffix}</span>}
      </div>
    </div>
  );
}

function ConfigSection() {
  const { config, actions, run } = useLibrary();
  const [c, setC] = useState(config);
  const set = (k, v) => setC((p) => ({ ...p, [k]: v }));

  return (
    <>
      <PageHeader
        title="Cấu hình tham số hệ thống"
        subtitle="Hạn mức mượn, mức phạt và tham số AI Pipeline."
        actions={
          <button onClick={() => run(actions.updateConfig(c))} className={btnPrimary}>
            <Save size={16} /> Lưu cấu hình
          </button>
        }
      />
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <p className="mb-4 font-bold text-slate-900">Hạn mức mượn gộp</p>
          <div className="grid grid-cols-2 gap-4">
            <NumField label="Sinh viên – số cuốn" value={c.studentLimit} onChange={(v) => set("studentLimit", v)} suffix="cuốn" />
            <NumField label="Sinh viên – thời hạn" value={c.studentDays} onChange={(v) => set("studentDays", v)} suffix="ngày" />
            <NumField label="Giảng viên – số cuốn" value={c.lecturerLimit} onChange={(v) => set("lecturerLimit", v)} suffix="cuốn" />
            <NumField label="Giảng viên – thời hạn" value={c.lecturerDays} onChange={(v) => set("lecturerDays", v)} suffix="ngày" />
            <NumField label="Hiệu lực giữ chỗ" value={c.reservationHours} onChange={(v) => set("reservationHours", v)} suffix="giờ" />
          </div>
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <p className="mb-4 font-bold text-slate-900">Mức phạt</p>
          <div className="grid grid-cols-2 gap-4">
            <NumField label="Trễ hạn mỗi ngày" value={c.lateFeePerDay} onChange={(v) => set("lateFeePerDay", v)} suffix="đ/ngày" step={500} />
            <NumField label="Mất sách – hệ số giá bìa" value={c.lostMultiplier} onChange={(v) => set("lostMultiplier", v)} suffix="×" step={0.5} />
            <NumField label="Đền sách mới – phí xử lý" value={c.lostReplaceFee} onChange={(v) => set("lostReplaceFee", v)} suffix="đ" step={1000} />
            <NumField label="Hư hỏng – % giá bìa" value={c.damagedPercent} onChange={(v) => set("damagedPercent", v)} suffix="%" />
          </div>
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm xl:col-span-2">
          <p className="mb-4 flex items-center gap-2 font-bold text-slate-900">
            <Cpu size={16} className="text-violet-600" /> Tham số AI Pipeline
          </p>
          <div className="grid gap-4 md:grid-cols-3">
            <div>
              <label className={labelCls}>Vector DB Host (ChromaDB)</label>
              <input value={c.vectorHost} onChange={(e) => set("vectorHost", e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Collection</label>
              <input value={c.vectorCollection} onChange={(e) => set("vectorCollection", e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Embedding model</label>
              <input value={c.embeddingModel} onChange={(e) => set("embeddingModel", e.target.value)} className={inputCls} />
            </div>
            <div className="md:col-span-3">
              <label className={labelCls}>
                Confidence Threshold: <span className="text-blue-700">{Math.round(c.confidenceThreshold * 100)}%</span>
              </label>
              <input
                type="range"
                min={0.3}
                max={0.95}
                step={0.01}
                value={c.confidenceThreshold}
                onChange={(e) => set("confidenceThreshold", Number(e.target.value))}
                style={{ "--fill": `${((c.confidenceThreshold - 0.3) / 0.65) * 100}%` }}
                className="range-blue w-full"
              />
              <p className="mt-2 text-xs text-slate-500">Ngưỡng tương đồng tối thiểu của tìm kiếm ngữ nghĩa và ngưỡng cảnh báo “cần kiểm tra” khi biên mục AI.</p>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
