import { useState } from "react";
import { Bell, BookMarked, CheckCheck, Home, Library, LibraryBig, LogOut } from "lucide-react";
import { useAuth } from "../context/authContext";
import { useLibrary } from "../context/libraryContext";
import { formatDateTime } from "../utils/helpers";
import { TYPE_LABEL } from "../utils/styles";
import ProfileModal from "./ProfileModal";

const NAV = [
  { id: "home", label: "Trang chủ", icon: Home },
  { id: "catalog", label: "Khám phá sách", icon: LibraryBig },
  { id: "my", label: "Thư viện của tôi", icon: BookMarked },
];

/** Thanh điều hướng của Cổng Độc giả (kèm Chuông thông báo tự động). */
export default function Header({ page, onNavigate }) {
  const { currentUser, reservations, borrows, notifications, holidays, actions, notify } = useLibrary();
  const { logout } = useAuth();
  const [profile, setProfile] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const badge = reservations.filter((r) => r.userId === currentUser.id).length + borrows.filter((b) => b.userId === currentUser.id).length;
  const unread = notifications.filter((n) => !n.isRead).length;
  const nowDate = new Date();
  const todayIso = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, "0")}-${String(nowDate.getDate()).padStart(2, "0")}`;
  const todayHoliday = (holidays || []).find((h) => h.date === todayIso);

  return (
    <header className="sticky top-0 z-30 border-b border-red-100 bg-white/95 shadow-sm backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:gap-5 sm:px-4 sm:py-3">
        <button onClick={() => onNavigate("home")} className="flex min-w-0 items-center gap-2 sm:gap-2.5">
          <span className="shrink-0 rounded-xl bg-gradient-to-br from-red-700 via-red-600 to-rose-600 p-1.5 text-white shadow-md shadow-red-700/25 sm:p-2">
            <Library size={18} className="sm:h-5 sm:w-5" />
          </span>
          <span className="min-w-0 text-left leading-tight">
            <span className="block truncate text-sm font-extrabold text-slate-900">Thư viện Số AI</span>
            <span className="block truncate text-[10px] font-medium text-slate-500 sm:text-[11px]">Cổng Độc giả</span>
          </span>
        </button>

        {/* Điều hướng trên máy tính bảng / máy tính (md+) */}
        <nav className="hidden flex-1 gap-1 md:flex">
          {NAV.map((n) => (
            <button
              key={n.id}
              onClick={() => onNavigate(n.id)}
              className={`relative flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
                page === n.id ? "bg-red-50 text-red-700 ring-1 ring-red-200/70" : "text-slate-600 hover:bg-red-50/40 hover:text-red-700"
              }`}
            >
              <n.icon size={17} />
              <span>{n.label}</span>
              {n.id === "my" && badge > 0 && <span className="rounded-full bg-red-600 px-1.5 text-[11px] font-bold text-white">{badge}</span>}
            </button>
          ))}
        </nav>

        <div className="relative flex shrink-0 items-center gap-1 sm:gap-2">
          <button
            onClick={() => setBellOpen((v) => !v)}
            className="relative rounded-xl p-2 text-slate-600 hover:bg-slate-100"
            title="Thông báo"
          >
            <Bell size={19} />
            {unread > 0 && (
              <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                {unread}
              </span>
            )}
          </button>

          {bellOpen && (
            <div className="fixed inset-x-3 top-14 z-40 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-96">
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                <p className="text-sm font-bold text-slate-900">Thông báo ({unread} chưa đọc)</p>
                {unread > 0 && (
                  <button
                    onClick={() => actions.readAllNotifications()}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:underline"
                  >
                    <CheckCheck size={14} /> Đọc tất cả
                  </button>
                )}
              </div>
              <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                {notifications.length ? (
                  notifications.map((n) => (
                    <div
                      key={n.id}
                      onClick={() => !n.isRead && actions.readNotification(n.id)}
                      className={`cursor-pointer px-4 py-3 text-xs transition hover:bg-slate-50 ${n.isRead ? "opacity-65" : "bg-red-50/40"}`}
                    >
                      <p className="font-bold text-slate-900">{n.title}</p>
                      <p className="mt-0.5 leading-relaxed text-slate-600">{n.message}</p>
                      <p className="mt-1 text-[10px] text-slate-400">{formatDateTime(n.at)}</p>
                    </div>
                  ))
                ) : (
                  <p className="px-4 py-8 text-center text-xs text-slate-400">Chưa có thông báo nào.</p>
                )}
              </div>
            </div>
          )}

          <button onClick={() => setProfile(true)} className="flex items-center gap-2 rounded-xl px-1.5 py-1 transition hover:bg-slate-100 sm:gap-3 sm:px-2" title="Tài khoản của tôi">
            <div className="hidden text-right leading-tight sm:block">
              <p className="text-sm font-semibold text-slate-900">{currentUser.name}</p>
              <p className="text-[11px] text-slate-500">
                {TYPE_LABEL[currentUser.type]} · {currentUser.code}
              </p>
            </div>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-red-100 text-xs font-bold text-red-700 sm:h-9 sm:w-9 sm:text-sm">
              {currentUser.name.trim().split(" ").pop()[0]}
            </span>
          </button>
          <button onClick={logout} title="Đăng xuất" className="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-600">
            <LogOut size={18} />
          </button>
        </div>
      </div>

      {/* Thanh tab gọn gàng riêng cho điện thoại (< md) tránh chồng chéo */}
      <nav className="grid grid-cols-3 gap-1 border-t border-red-100/70 bg-slate-50/70 px-2 py-1.5 md:hidden">
        {NAV.map((n) => (
          <button
            key={n.id}
            onClick={() => onNavigate(n.id)}
            className={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-1.5 text-xs font-semibold transition ${
              page === n.id ? "bg-white text-red-700 shadow-xs ring-1 ring-red-200/80" : "text-slate-600"
            }`}
          >
            <n.icon size={15} className="shrink-0" />
            <span className="truncate">{n.id === "home" ? "Trang chủ" : n.id === "catalog" ? "Khám phá" : "Thư viện"}</span>
            {n.id === "my" && badge > 0 && <span className="rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white">{badge}</span>}
          </button>
        ))}
      </nav>
      {profile && <ProfileModal onClose={() => setProfile(false)} notify={notify} />}
      {todayHoliday && (
        <div className="border-t border-red-200 bg-gradient-to-r from-red-700 to-rose-600 px-3 py-2 text-center text-[11px] font-semibold text-white sm:px-4 sm:text-xs">
          Thông báo: Hôm nay ({todayHoliday.date.split("-").reverse().join("/")} – {todayHoliday.name}) thư viện đóng cửa nghỉ lễ. Tạm ngưng đặt chỗ trực tiếp (bạn vẫn có thể đọc tài liệu số trực tuyến).
        </div>
      )}
    </header>
  );
}
