import { useState } from "react";
import { Library, LogOut, UserCog } from "lucide-react";
import { useAuth } from "../context/authContext";
import { useLibrary } from "../context/libraryContext";
import { ROLE_LABEL, ROLE_STYLE } from "../utils/styles";
import ProfileModal from "./ProfileModal";

/** Menu trái cho Thủ thư và Admin. items: [{ id, label, icon, badge }] */
export default function Sidebar({ title, items, active, onSelect }) {
  const { currentUser, notify } = useLibrary();
  const { logout } = useAuth();
  const [profile, setProfile] = useState(false);
  return (
    <aside className="sticky top-0 flex h-screen w-64 shrink-0 flex-col border-r border-red-100 bg-white shadow-sm">
      <div className="flex items-center gap-2.5 border-b border-red-100/80 px-5 py-4">
        <span className="rounded-xl bg-gradient-to-br from-red-700 via-red-600 to-rose-600 p-2 text-white shadow-md shadow-red-700/25">
          <Library size={20} />
        </span>
        <div className="leading-tight">
          <p className="text-sm font-extrabold text-slate-900">Thư viện Số AI</p>
          <p className="text-[11px] font-medium text-slate-500">{title}</p>
        </div>
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto p-3">
        {items.map((it) => (
          <button
            key={it.id}
            onClick={() => onSelect(it.id)}
            className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
              active === it.id ? "bg-red-50 text-red-700 ring-1 ring-red-200/70 shadow-xs" : "text-slate-600 hover:bg-red-50/40 hover:text-red-700"
            }`}
          >
            <it.icon size={18} />
            <span className="flex-1 text-left">{it.label}</span>
            {it.badge > 0 && <span className="rounded-full bg-rose-100 px-2 text-xs font-bold text-rose-700">{it.badge}</span>}
          </button>
        ))}
      </nav>
      <div className="border-t border-slate-100 p-4">
        <p className="truncate text-sm font-semibold text-slate-900">{currentUser.name}</p>
        <p className="mb-2 truncate text-xs text-slate-500">{currentUser.email}</p>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${ROLE_STYLE[currentUser.role]}`}>
          {ROLE_LABEL[currentUser.role]}
        </span>
        <div className="mt-3 flex gap-2">
          <button onClick={() => setProfile(true)} className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50">
            <UserCog size={14} /> Tài khoản
          </button>
          <button onClick={logout} className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50">
            <LogOut size={14} /> Đăng xuất
          </button>
        </div>
      </div>
      {profile && <ProfileModal onClose={() => setProfile(false)} notify={notify} />}
    </aside>
  );
}
