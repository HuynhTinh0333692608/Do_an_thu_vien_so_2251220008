import { useEffect, useState } from "react";
import { BookOpen, Eye, EyeOff, GraduationCap, Library, LoaderCircle, Lock, LogIn, ShieldCheck, Sparkles, User } from "lucide-react";
import { useAuth } from "../context/authContext";
import { warmupServer } from "../services/api";
import { btnPrimary, inputCls, labelCls } from "../utils/styles";

const FEATURES = [
  { icon: GraduationCap, title: "Cổng Độc giả", text: "Tra cứu AI, đọc tài liệu số, đặt giữ chỗ sách giấy." },
  { icon: BookOpen, title: "Phân hệ Thủ thư", text: "Biên mục AI, quầy mượn – trả và thu phạt." },
  { icon: ShieldCheck, title: "Trang Quản trị", text: "Người dùng, kệ sách và cấu hình hệ thống." },
];

/** Màn hình Đăng nhập nội bộ nhà trường (chỉ dùng Mã số + Mật khẩu, không mở tự đăng ký). */
export default function AuthPage() {
  const { login } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");

  useEffect(() => {
    warmupServer();
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await login(identifier.trim(), password);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <aside className="relative hidden overflow-hidden lg:block">
        <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: "url(/library-hero.jpg)" }} />
        <div className="absolute inset-0 bg-gradient-to-br from-slate-950/92 via-red-950/88 to-rose-900/85" />
        <div className="relative flex h-full flex-col justify-between p-12 text-white">
          <div className="flex items-center gap-3">
            <span className="rounded-xl bg-white/15 p-2.5 ring-1 ring-white/25">
              <Library size={26} />
            </span>
            <div className="leading-tight">
              <p className="text-lg font-extrabold">Thư viện Số AI</p>
              <p className="text-xs text-rose-200">Hệ thống quản lý thư viện số & truyền thống</p>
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
                    <p className="text-sm text-rose-100/80">{ft.text}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <p className="text-xs text-rose-200/70">© Hệ thống Quản lý Thư viện Số – Đại học Kiến trúc Đà Nẵng</p>
        </div>
      </aside>

      <main className="flex items-center justify-center bg-[#faf7f7] px-6 py-12">
        <div className="animate-fade-up w-full max-w-md rounded-3xl border border-red-100/80 bg-white p-8 shadow-xl shadow-red-950/5">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <span className="rounded-xl bg-gradient-to-br from-red-700 to-rose-600 p-2.5 text-white shadow">
              <Library size={22} />
            </span>
            <p className="text-lg font-extrabold text-slate-900">Thư viện Số AI</p>
          </div>

          <h2 className="text-3xl font-extrabold tracking-tight text-slate-900">Đăng nhập hệ thống</h2>
          <p className="mt-2 text-sm text-slate-500">
            Sử dụng Mã số sinh viên (MSSV), Mã giảng viên hoặc Mã nhân viên do nhà trường cấp để truy cập thư viện.
          </p>

          <form onSubmit={submit} className="mt-8 space-y-5">
            <div>
              <label className={labelCls}>Mã số (MSSV / Mã GV)</label>
              <div className="relative">
                <User size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  required
                  autoFocus
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className={`${inputCls} !pl-10`}
                  placeholder="VD: 2251220008 hoặc GV001"
                />
              </div>
            </div>

            <div>
              <label className={labelCls}>Mật khẩu</label>
              <div className="relative">
                <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  required
                  type={showPw ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={`${inputCls} !pl-10 !pr-11`}
                  placeholder="Nhập mật khẩu"
                />
                <button type="button" onClick={() => setShowPw((v) => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700">
                  {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {error && <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">{error}</p>}

            <button type="submit" disabled={busy} className={`${btnPrimary} w-full !py-3`}>
              {busy ? <LoaderCircle size={18} className="animate-spin" /> : <LogIn size={18} />}
              Đăng nhập
            </button>
          </form>

          <div className="mt-6 rounded-2xl border border-red-100 bg-red-50/70 px-4 py-3 text-xs leading-relaxed text-slate-600">
            <p className="font-bold text-red-900">Lưu ý cho lần đăng nhập đầu tiên:</p>
            <p className="mt-1">
              Tài khoản đã được nhà trường khởi tạo sẵn theo danh sách lớp và khoa. Sau khi đăng nhập lần đầu bằng mật khẩu mặc định, hệ thống sẽ yêu cầu bạn đổi mật khẩu cá nhân để bảo mật.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
