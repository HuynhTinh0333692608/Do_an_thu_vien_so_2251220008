import { BookMarked, Home, Library, LibraryBig } from "lucide-react";
import { useLibrary } from "../context/libraryContext";
import { TYPE_LABEL } from "../utils/styles";

const NAV = [
  { id: "home", label: "Trang chủ", icon: Home },
  { id: "catalog", label: "Khám phá sách", icon: LibraryBig },
  { id: "my", label: "Thư viện của tôi", icon: BookMarked },
];

/** Thanh điều hướng của Cổng Độc giả. */
export default function Header({ page, onNavigate }) {
  const { currentUser, reservations, borrows } = useLibrary();
  const activeRes = reservations.filter((r) => r.userId === currentUser.id && r.status === "ACTIVE").length;
  const activeBorrow = borrows.filter(
    (b) => b.userId === currentUser.id && (b.status === "BORROWED" || b.status === "OVERDUE"),
  ).length;
  const badge = activeRes + activeBorrow;

  return (
    <header className="sticky top-[41px] z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center gap-6 px-4 py-3">
        <button onClick={() => onNavigate("home")} className="flex items-center gap-2.5">
          <span className="rounded-xl bg-gradient-to-br from-blue-700 to-indigo-700 p-2 text-white shadow">
            <Library size={20} />
          </span>
          <span className="text-left leading-tight">
            <span className="block text-sm font-extrabold text-slate-900">Thư viện Số AI</span>
            <span className="block text-[11px] font-medium text-slate-500">Hanoi University</span>
          </span>
        </button>
        <nav className="flex flex-1 gap-1">
          {NAV.map((n) => (
            <button
              key={n.id}
              onClick={() => onNavigate(n.id)}
              className={`relative flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition ${
                page === n.id ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <n.icon size={17} />
              <span className="hidden md:inline">{n.label}</span>
              {n.id === "my" && badge > 0 && (
                <span className="rounded-full bg-blue-600 px-1.5 text-[11px] font-bold text-white">{badge}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="flex items-center gap-3">
          <div className="hidden text-right leading-tight sm:block">
            <p className="text-sm font-semibold text-slate-900">{currentUser.name}</p>
            <p className="text-[11px] text-slate-500">
              {TYPE_LABEL[currentUser.type]} · {currentUser.code}
            </p>
          </div>
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-100 text-sm font-bold text-blue-700">
            {currentUser.name.split(" ").pop()[0]}
          </span>
        </div>
      </div>
    </header>
  );
}
