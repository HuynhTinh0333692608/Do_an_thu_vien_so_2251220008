import { BookOpen, GraduationCap, ShieldCheck, Server } from "lucide-react";
import { useLibrary } from "../context/libraryContext";
import { ROLE_LABEL, TYPE_LABEL } from "../utils/styles";

const ROLES = [
  { id: "reader", label: "Độc giả", icon: GraduationCap },
  { id: "librarian", label: "Thủ thư", icon: BookOpen },
  { id: "admin", label: "Admin", icon: ShieldCheck },
];

/** Thanh trên cùng: chuyển nhanh 3 vai trò để demo (thay cho đăng nhập JWT khi chưa có Backend). */
export default function RoleSwitcherBar() {
  const { users, currentUser, actions } = useLibrary();

  const switchRole = (role) => {
    if (currentUser.role === role) return;
    const target = users.find((u) => u.role === role && u.status === "active") || users.find((u) => u.role === role);
    if (target) actions.setCurrentUser(target.id);
  };

  return (
    <div className="sticky top-0 z-40 flex flex-wrap items-center gap-3 bg-slate-900 px-4 py-2 text-xs text-slate-300">
      <span className="flex items-center gap-1.5 rounded-full bg-amber-400/15 px-2.5 py-1 font-bold uppercase tracking-wide text-amber-300">
        <Server size={12} /> Chế độ Demo · Mock API
      </span>
      <div className="flex gap-1 rounded-lg bg-slate-800 p-0.5">
        {ROLES.map((r) => (
          <button
            key={r.id}
            onClick={() => switchRole(r.id)}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1 font-semibold transition ${
              currentUser.role === r.id ? "bg-blue-600 text-white" : "text-slate-400 hover:text-white"
            }`}
          >
            <r.icon size={13} />
            {r.label}
          </button>
        ))}
      </div>
      <div className="ml-auto flex items-center gap-2">
        <span className="hidden sm:inline">Tài khoản:</span>
        <select
          value={currentUser.id}
          onChange={(e) => actions.setCurrentUser(Number(e.target.value))}
          className="rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-slate-100 outline-none"
        >
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name} — {ROLE_LABEL[u.role]}
              {u.role === "reader" ? ` (${TYPE_LABEL[u.type]})` : ""}
              {u.status === "locked" ? " 🔒" : ""}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
