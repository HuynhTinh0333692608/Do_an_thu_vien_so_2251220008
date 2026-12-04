import { useState } from "react";
import { Eye, EyeOff, KeyRound, Library, LoaderCircle, Lock, LogOut, ShieldAlert } from "lucide-react";
import { useAuth } from "../context/authContext";
import { btnPrimary, btnSecondary, inputCls, labelCls } from "../utils/styles";

/** Màn hình bắt buộc đổi mật khẩu khi Sinh viên / Giảng viên đăng nhập lần đầu. */
export default function FirstLoginPasswordPage() {
  const { user, changeFirstPassword, logout } = useAuth();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    if (newPassword.length < 6) return setError("Mật khẩu mới cần tối thiểu 6 ký tự.");
    if (newPassword === currentPassword) return setError("Mật khẩu mới không được trùng với mật khẩu mặc định.");
    if (newPassword !== confirm) return setError("Mật khẩu nhập lại không khớp.");

    setBusy(true);
    try {
      await changeFirstPassword(currentPassword, newPassword);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#faf7f7] px-4 py-10">
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-red-100 bg-white shadow-xl">
        <div className="h-1.5 w-full bg-gradient-to-r from-red-800 via-red-600 to-rose-500" />
        <div className="p-8">
        <div className="mb-6 flex items-center gap-3">
          <span className="rounded-xl bg-gradient-to-br from-red-700 to-rose-600 p-2.5 text-white shadow-md shadow-red-700/20">
            <Library size={22} />
          </span>
          <div>
            <p className="text-base font-extrabold text-slate-900">Đổi mật khẩu lần đầu</p>
            <p className="text-xs text-slate-500">Bảo mật tài khoản thư viện nội bộ</p>
          </div>
        </div>

        <div className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <div className="flex items-start gap-2.5">
            <ShieldAlert size={18} className="mt-0.5 shrink-0 text-amber-600" />
            <div>
              <p className="font-bold">Xin chào, {user.name}</p>
              <p className="mt-0.5 text-xs text-amber-800">
                Mã số: <span className="font-semibold">{user.code}</span>
                {user.className ? ` · Lớp: ${user.className}` : ""}
                {user.subject ? ` · Môn dạy: ${user.subject}` : ""}
              </p>
              <p className="mt-1.5 text-xs">
                Đây là lần đăng nhập đầu tiên của bạn. Vui lòng đổi mật khẩu mới trước khi sử dụng hệ thống.
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className={labelCls}>Mật khẩu mặc định hiện tại</label>
            <div className="relative">
              <KeyRound size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                required
                autoFocus
                type={showPw ? "text" : "password"}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className={`${inputCls} !pl-10`}
                placeholder={user.type === "lecturer" ? "VD: GV@123" : "VD: dau@123"}
              />
            </div>
          </div>

          <div>
            <label className={labelCls}>Mật khẩu mới (tối thiểu 6 ký tự)</label>
            <div className="relative">
              <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                required
                type={showPw ? "text" : "password"}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className={`${inputCls} !pl-10 !pr-11`}
                placeholder="Nhập mật khẩu cá nhân mới"
              />
              <button type="button" onClick={() => setShowPw((v) => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700">
                {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <div>
            <label className={labelCls}>Nhập lại mật khẩu mới</label>
            <div className="relative">
              <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                required
                type={showPw ? "text" : "password"}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className={`${inputCls} !pl-10`}
                placeholder="Xác nhận mật khẩu mới"
              />
            </div>
          </div>

          {error && <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">{error}</p>}

          <div className="flex gap-3 pt-2">
            <button type="button" onClick={logout} className={`${btnSecondary} flex-1 justify-center`}>
              <LogOut size={16} /> Đăng xuất
            </button>
            <button type="submit" disabled={busy} className={`${btnPrimary} flex-[2] justify-center`}>
              {busy ? <LoaderCircle size={16} className="animate-spin" /> : <Lock size={16} />}
              Lưu & Tiếp tục
            </button>
          </div>
        </form>
        </div>
      </div>
    </div>
  );
}
