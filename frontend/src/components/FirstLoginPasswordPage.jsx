import { useState } from "react";
import { ArrowRight, Eye, EyeOff, Library, LoaderCircle, Lock, LogOut, ShieldCheck } from "lucide-react";
import { useAuth } from "../context/authContext";
import { btnPrimary, btnSecondary, inputCls, labelCls } from "../utils/styles";

/** Màn hình gợi ý đổi mật khẩu khi đăng nhập lần đầu (không cần nhập lại MK mặc định, có nút Bỏ qua). */
export default function FirstLoginPasswordPage() {
  const { user, changeFirstPassword, skipFirstPassword, logout } = useAuth();
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [skipping, setSkipping] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    if (newPassword.length < 6) return setError("Mật khẩu mới cần tối thiểu 6 ký tự.");
    if (newPassword !== confirm) return setError("Mật khẩu nhập lại không khớp.");

    setBusy(true);
    try {
      await changeFirstPassword(newPassword);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const handleSkip = async () => {
    setError("");
    setSkipping(true);
    try {
      await skipFirstPassword();
    } catch (err) {
      setError(err.message);
      setSkipping(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#450a0a] px-4 py-10">
      <div className="absolute inset-0 bg-cover bg-center scale-105" style={{ backgroundImage: "url(/library-hero.jpg)" }} />
      <div className="absolute inset-0 bg-gradient-to-br from-[#2a070b]/95 via-[#7f1d1d]/92 to-[#881337]/90" />

      <div className="relative w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-[0_25px_70px_-15px_rgba(0,0,0,0.45)] ring-1 ring-white/25">
        <div className="h-1.5 w-full bg-gradient-to-r from-red-900 via-red-600 to-rose-500" />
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
              <ShieldCheck size={18} className="mt-0.5 shrink-0 text-amber-600" />
              <div>
                <p className="font-bold">Xin chào, {user.name}</p>
                <p className="mt-0.5 text-xs text-amber-800">
                  Mã số: <span className="font-semibold">{user.code}</span>
                  {user.className ? ` · Lớp: ${user.className}` : ""}
                  {user.subject ? ` · Môn dạy: ${user.subject}` : ""}
                </p>
                <p className="mt-1.5 text-xs">
                  Bạn có thể đặt mật khẩu cá nhân mới ngay (không cần nhập lại mật khẩu mặc định) hoặc bấm <b>Bỏ qua</b> để đổi sau trong Hồ sơ cá nhân.
                </p>
              </div>
            </div>
          </div>

          <form onSubmit={submit} className="space-y-4">
            <div>
              <label className={labelCls}>Mật khẩu mới (tối thiểu 6 ký tự)</label>
              <div className="relative">
                <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  required
                  autoFocus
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
              <button
                type="button"
                disabled={busy || skipping}
                onClick={handleSkip}
                className={`${btnSecondary} flex-1 justify-center`}
              >
                {skipping ? <LoaderCircle size={16} className="animate-spin" /> : <ArrowRight size={16} />}
                Bỏ qua
              </button>
              <button type="submit" disabled={busy || skipping} className={`${btnPrimary} flex-[1.6] justify-center`}>
                {busy ? <LoaderCircle size={16} className="animate-spin" /> : <Lock size={16} />}
                Lưu & Tiếp tục
              </button>
            </div>

            <div className="pt-1 text-center">
              <button
                type="button"
                onClick={logout}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 transition hover:text-red-700"
              >
                <LogOut size={13} /> Đăng xuất tài khoản khác
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
