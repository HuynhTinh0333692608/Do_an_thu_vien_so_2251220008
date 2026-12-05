import { useState } from "react";
import { Library, LogOut, Menu, UserCog, X } from "lucide-react";
import { useAuth } from "../context/authContext";
import { useLibrary } from "../context/libraryContext";
import { ROLE_LABEL, ROLE_STYLE } from "../utils/styles";
import ProfileModal from "./ProfileModal";

/** Menu trái cho Thủ thư và Admin (tự động chuyển thành Drawer trên điện thoại). */
export default function Sidebar({ title, items, active, onSelect }) {
  const { currentUser, notify } = useLibrary();
  const { logout } = useAuth();
  const [profile, setProfile] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const activeItem = items.find((i) => i.id === active);

  const pick = (id) => {
    onSelect(id);
    setDrawerOpen(false);
  };

  const navContent = (
    <>
      <div className="flex items-center justify-between border-b border-red-100/80 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <span className="rounded-xl bg-gradient-to-br from-red-700 via-red-600 to-rose-600 p-2 text-white shadow-md shadow-red-700/25">
            <Library size={20} />
          </span>
          <div className="leading-tight">
            <p className="text-sm font-extrabold text-slate-900">Thư viện Số AI</p>
            <p className="text-[11px] font-medium text-slate-500">{title}</p>
          </div>
        </div>
        <button onClick={() => setDrawerOpen(false)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden">
          <X size={18} />
        </button>
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto p-3">
        {items.map((it) => (
          <button
            key={it.id}
            onClick={() => pick(it.id)}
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
    </>
  );

  return (
    <>
      {/* Thanh điều hướng di động (< lg) */}
      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-red-100 bg-white/95 px-4 py-3 shadow-xs backdrop-blur lg:hidden">
        <button
          onClick={() => setDrawerOpen(true)}
          className="inline-flex items-center gap-2 rounded-xl border border-red-100 bg-red-50/60 px-3 py-2 text-xs font-bold text-red-700"
        >
          <Menu size={18} /> Menu
        </button>
        <div className="min-w-0 flex-1 px-3 text-center">
          <p className="truncate text-sm font-extrabold text-slate-900">{activeItem?.label || title}</p>
          <p className="truncate text-[11px] text-slate-500">{title}</p>
        </div>
        <button onClick={logout} title="Đăng xuất" className="rounded-lg p-2 text-rose-600 hover:bg-rose-50">
          <LogOut size={18} />
        </button>
      </div>

      {/* Overlay drawer cho điện thoại */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs" onClick={() => setDrawerOpen(false)} />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col bg-white shadow-2xl">{navContent}</aside>
        </div>
      )}

      {/* Sidebar cố định trên máy tính (lg+) */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-red-100 bg-white shadow-sm lg:flex">
        {navContent}
      </aside>

      {profile && <ProfileModal onClose={() => setProfile(false)} notify={notify} />}
    </>
  );
}
