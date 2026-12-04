import { useEffect, useState } from "react";
import { BookOpen, Eye, EyeOff, GraduationCap, KeyRound, Library, LoaderCircle, Lock, Mail, ShieldCheck, Sparkles, User, UserPlus, LogIn } from "lucide-react";
import { useAuth } from "../context/authContext";
import { warmupServer } from "../services/api";
import { btnPrimary, inputCls, labelCls } from "../utils/styles";

const FEATURES = [
  { icon: GraduationCap, title: "Cổng Độc giả", text: "Tra cứu AI, đọc tài liệu số, đặt giữ chỗ sách giấy." },
  { icon: BookOpen, title: "Phân hệ Thủ thư", text: "Biên mục AI, quầy mượn – trả và thu phạt." },
  { icon: ShieldCheck, title: "Trang Quản trị", text: "Người dùng, kệ sách và cấu hình hệ thống." },
];

/** Màn hình Đăng nhập / Đăng ký. Sau khi đăng nhập hệ thống tự vào không gian theo vai trò. */
export default function AuthPage() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState("login");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [f, setF] = useState({ identifier: "", password: "", name: "", email: "", code: "", userType: "student", confirm: "" });
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));

  // Đánh thức Backend Render ngay khi người dùng mở trang đăng nhập
  useEffect(() => {
    warmupServer();
  }, []);

  const switchMode = (m) => {
    setMode(m);
    setError("");
  };

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    if (mode === "register") {
      if (f.password.length < 6) return setError("Mật khẩu cần tối thiểu 6 ký tự.");
      if (f.password !== f.confirm) return setError("Mật khẩu nhập lại không khớp.");
    }
    setBusy(true);
    try {
      if (mode === "login") {
        await login(f.identifier.trim(), f.password);
      } else {
        await register({ name: f.name.trim(), email: f.email.trim(), code: f.code.trim(), userType: f.userType, password: f.password });
      }
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <aside className="relative hidden overflow-hidden lg:block">
        <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: "url(/library-hero.jpg)" }} />
        <div className="absolute inset-0 bg-gradient-to-br from-slate-900/92 via-blue-950/88 to-indigo-900/85" />
        <div className="relative flex h-full flex-col justify-between p-12 text-white">
          <div className="flex items-center gap-3">
            <span className="rounded-xl bg-white/15 p-2.5 ring-1 ring-white/25">
              <Library size={26} />
            </span>
            <div className="leading-tight">
              <p className="text-lg font-extrabold">Thư viện Số AI</p>
              <p className="text-xs text-blue-200">Hệ thống quản lý thư viện số & truyền thống</p>
            </div>
          </div>
          <div>
            <p className="mb-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-1.5 text-xs font-semibold ring-1 ring-white/20">
              <Sparkles size={14} className="text-amber-300" /> Tìm kiếm ngữ nghĩa · Biên mục AI
            </p>
            <h1 className="text-4xl font-extrabold leading-tight">Tri thức trong tầm tay,<br />quản lý thư viện thông minh.</h1>
            <div className="mt-10 space-y-5">
              {FEATURES.map((ft) => (
                <div key={ft.title} className="flex items-start gap-4">
                  <span className="rounded-xl bg-white/10 p-2.5 ring-1 ring-white/20">
                    <ft.icon size={20} />
                  </span>
                  <div>
                    <p className="font-bold">{ft.title}</p>
                    <p className="text-sm text-blue-100/80">{ft.text}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <p className="text-xs text-blue-200/70">© Hệ thống Quản lý Thư viện Số</p>
        </div>
      </aside>

      <main className="flex items-center justify-center bg-slate-50 px-6 py-12">
        <div className="animate-fade-up w-full max-w-md">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <span className="rounded-xl bg-gradient-to-br from-blue-700 to-indigo-700 p-2.5 text-white shadow">
              <Library size={22} />
            </span>
            <p className="text-lg font-extrabold text-slate-900">Thư viện Số AI</p>
          </div>

          <h2 className="text-3xl font-extrabold tracking-tight text-slate-900">{mode === "login" ? "Đăng nhập" : "Tạo tài khoản độc giả"}</h2>
          <p className="mt-2 text-sm text-slate-500">
            {mode === "login"
              ? "Đăng nhập để vào không gian làm việc theo vai trò: Độc giả, Thủ thư hoặc Quản trị viên."
              : "Dành cho sinh viên và giảng viên. Tài khoản Thủ thư và Quản trị viên do Admin cấp."}
          </p>

          <div className="mt-6 flex rounded-xl bg-slate-200/70 p-1">
            {[
              { id: "login", label: "Đăng nhập", icon: LogIn },
              { id: "register", label: "Đăng ký", icon: UserPlus },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => switchMode(t.id)}
                className={`flex flex-1 items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold transition ${mode === t.id ? "bg-white text-blue-700 shadow-sm" : "text-slate-500"}`}
              >
                <t.icon size={16} /> {t.label}
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="mt-6 space-y-4">
            {mode === "register" && (
              <>
                <div>
                  <label className={labelCls}>Họ và tên</label>
                  <div className="relative">
                    <User size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input required value={f.name} onChange={(e) => set("name", e.target.value)} className={`${inputCls} !pl-10`} placeholder="Nguyễn Văn A" />
                  </div>
                </div>
                <div>
                  <label className={labelCls}>Email</label>
                  <div className="relative">
                    <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input required type="email" value={f.email} onChange={(e) => set("email", e.target.value)} className={`${inputCls} !pl-10`} placeholder="email@truong.edu.vn" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className={labelCls}>MSSV / Mã GV</label>
                    <div className="relative">
                      <KeyRound size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input required value={f.code} onChange={(e) => set("code", e.target.value)} className={`${inputCls} !pl-10`} placeholder="2110001" />
                    </div>
                  </div>
                  <div>
                    <label className={labelCls}>Bạn là</label>
                    <select value={f.userType} onChange={(e) => set("userType", e.target.value)} className={inputCls}>
                      <option value="student">Sinh viên</option>
                      <option value="lecturer">Giảng viên</option>
                    </select>
                  </div>
                </div>
              </>
            )}

            {mode === "login" && (
              <div>
                <label className={labelCls}>Email hoặc MSSV / Mã GV</label>
                <div className="relative">
                  <User size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input required autoFocus value={f.identifier} onChange={(e) => set("identifier", e.target.value)} className={`${inputCls} !pl-10`} placeholder="email hoặc mã đăng nhập" />
                </div>
              </div>
            )}

            <div>
              <label className={labelCls}>Mật khẩu</label>
              <div className="relative">
                <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  required
                  type={showPw ? "text" : "password"}
                  value={f.password}
                  onChange={(e) => set("password", e.target.value)}
                  className={`${inputCls} !pl-10 !pr-11`}
                  placeholder="••••••••"
                />
                <button type="button" onClick={() => setShowPw((v) => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700">
                  {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {mode === "register" && (
              <div>
                <label className={labelCls}>Nhập lại mật khẩu</label>
                <div className="relative">
                  <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input required type={showPw ? "text" : "password"} value={f.confirm} onChange={(e) => set("confirm", e.target.value)} className={`${inputCls} !pl-10`} placeholder="••••••••" />
                </div>
              </div>
            )}

            {error && <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">{error}</p>}

            <button type="submit" disabled={busy} className={`${btnPrimary} w-full !py-3`}>
              {busy ? <LoaderCircle size={18} className="animate-spin" /> : mode === "login" ? <LogIn size={18} /> : <UserPlus size={18} />}
              {mode === "login" ? "Đăng nhập" : "Đăng ký tài khoản"}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
