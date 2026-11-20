import { Library } from "lucide-react";
import { useLibrary } from "../context/libraryContext";
import { ROLE_LABEL, ROLE_STYLE } from "../utils/styles";

/** Menu trái cho Thủ thư và Admin. items: [{ id, label, icon, badge }] */
export default function Sidebar({ title, items, active, onSelect }) {
  const { currentUser } = useLibrary();
  return (
    <aside className="sticky top-[41px] flex h-[calc(100vh-41px)] w-64 shrink-0 flex-col border-r border-slate-200 bg-white">
      <div className="flex items-center gap-2.5 border-b border-slate-100 px-5 py-4">
        <span className="rounded-xl bg-gradient-to-br from-blue-700 to-indigo-700 p-2 text-white shadow">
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
              active === it.id ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <it.icon size={18} />
            <span className="flex-1 text-left">{it.label}</span>
            {it.badge > 0 && (
              <span className="rounded-full bg-rose-100 px-2 text-xs font-bold text-rose-700">{it.badge}</span>
            )}
          </button>
        ))}
      </nav>
      <div className="border-t border-slate-100 p-4">
        <p className="text-sm font-semibold text-slate-900">{currentUser.name}</p>
        <p className="mb-2 text-xs text-slate-500">{currentUser.email}</p>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${ROLE_STYLE[currentUser.role]}`}>
          {ROLE_LABEL[currentUser.role]}
        </span>
      </div>
    </aside>
  );
}
