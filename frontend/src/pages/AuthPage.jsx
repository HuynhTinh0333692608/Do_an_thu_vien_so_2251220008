import { useEffect, useState } from "react";
import { BookOpen, Eye, EyeOff, GraduationCap, Library, LoaderCircle, Lock, LogIn, ShieldCheck, Sparkles, User } from "lucide-react";
import { useAuth } from "../context/authContext";
import { warmupServer } from "../services/api";
import { btnPrimary, inputCls, labelCls } from "../utils/styles";

const FEATURES = [
  {
    icon: GraduationCap,
    title: "Cổng Độc giả Thông minh",
    text: "Tra cứu ngữ nghĩa AI, đọc tài liệu số có dấu chìm, đặt lịch mượn sách giấy & phòng máy.",
  },
  {
    icon: BookOpen,
    title: "Phân hệ Thủ thư AI",
    text: "Quét bìa sách bằng Groq Vision AI, quản lý lưu thông QR, kiểm kê kho & xác nhận ra trường.",
  },
  {
    icon: ShieldCheck,
    title: "Quản trị Tập trung",
    text: "Phân quyền RBAC chặt chẽ, cấu hình tham số động, lịch Lễ/Tết và thống kê trực quan.",
  },
];

/** Trang Đăng nhập hiện đại — Tone Đỏ Đô Đại học Kiến trúc Đà Nẵng (chỉ dùng Mã số + Mật khẩu). */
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
    <div className="relative min-h-screen overflow-hidden">
      {/* Nền đỏ đô phủ toàn màn hình */}
      <div className="absolute inset-0 bg-cover bg-center scale-105" style={{ backgroundImage: "url(/library-hero.jpg)" }} />
      <div className="absolute inset-0 bg-gradient-to-br from-[#2a070b]/95 via-[#7f1d1d]/92 to-[#9f1239]/88" />
      <div className="pointer-events-none absolute -left-24 -top-24 h-96 w-96 rounded-full bg-rose-500/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 right-0 h-96 w-96 rounded-full bg-amber-400/15 blur-3xl" />

      <div className="relative grid min-h-screen lg:grid-cols-12">
        {/* Cột trái: Hero thương hiệu Đỏ Đô hiện đại */}
        <aside className="hidden lg:col-span-7 lg:flex lg:flex-col lg:justify-between">
          <div className="flex h-full flex-col justify-between p-12 xl:p-16 text-white">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3.5">
                <span className="rounded-2xl bg-white/15 p-3 ring-1 ring-white/25 backdrop-blur-md">
                  <Library size={26} />
                </span>
                <div className="leading-tight">
                  <p className="text-lg font-extrabold tracking-tight">THƯ VIỆN SỐ AI</p>
                  <p className="text-xs font-medium text-rose-200">Trường Đại học Kiến trúc Đà Nẵng</p>
                </div>
              </div>
              <span className="rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-rose-100 ring-1 ring-white/20 backdrop-blur-md">
                Cổng nội bộ · DAU
              </span>
            </div>

            <div className="my-auto py-10">
              <p className="mb-5 inline-flex items-center gap-2 rounded-full bg-white/12 px-4 py-1.5 text-xs font-semibold text-amber-200 ring-1 ring-white/20 backdrop-blur-md">
                <Sparkles size={14} className="text-amber-300" /> Groq Vision AI · Tìm kiếm ngữ nghĩa · Thư viện số 3 cấp
              </p>
              <h1 className="max-w-xl text-4xl font-extrabold leading-[1.18] tracking-tight xl:text-5xl">
                Tri thức trong tầm tay,
                <span className="mt-1 block bg-gradient-to-r from-amber-200 via-rose-100 to-white bg-clip-text text-transparent">
                  quản lý thư viện thông minh.
                </span>
              </h1>
              <p className="mt-4 max-w-lg text-sm leading-relaxed text-rose-100/85">
                Nền tảng hợp nhất quản lý sách giấy truyền thống và thư viện học liệu số tích hợp Trí tuệ nhân tạo dành cho sinh viên, giảng viên và thủ thư.
              </p>

              <div className="mt-8 grid gap-3.5">
                {FEATURES.map((ft) => (
                  <div
                    key={ft.title}
                    className="flex items-start gap-4 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-md transition hover:bg-white/15"
                  >
                    <span className="rounded-xl bg-white/15 p-2.5 text-amber-200 ring-1 ring-white/20">
                      <ft.icon size={20} />
                    </span>
                    <div>
                      <p className="text-sm font-bold text-white">{ft.title}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-rose-100/80">{ft.text}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/15 pt-5 text-xs text-rose-200/80">
              <span>© 2026 Thư viện Số AI · Đồ án Tốt nghiệp CNTT</span>
              <span className="font-medium text-rose-100">Groq AI · Cloud MySQL · 24/7</span>
            </div>
          </div>
        </aside>

        {/* Cột phải: Chỉ khung nhập thông tin đăng nhập màu trắng nổi trên nền đỏ đô */}
        <main className="flex items-center justify-center px-6 py-12 lg:col-span-5 lg:px-10">
          <div className="animate-fade-up w-full max-w-md overflow-hidden rounded-3xl border border-white/20 bg-white shadow-2xl shadow-black/35">
          <div className="h-2 w-full bg-gradient-to-r from-red-800 via-red-600 to-rose-500" />
          <div className="p-8 sm:p-10">
            <div className="mb-7 flex items-center gap-3">
              <span className="rounded-2xl bg-gradient-to-br from-red-700 to-rose-600 p-3 text-white shadow-lg shadow-red-700/25">
                <Library size={24} />
              </span>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-red-700">Cổng đăng nhập nội bộ</p>
                <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">Chào mừng trở lại</h2>
              </div>
            </div>

            <p className="text-sm leading-relaxed text-slate-500">
              Nhập <b>Mã số sinh viên (MSSV)</b>, <b>Mã giảng viên</b> hoặc <b>Mã nhân viên</b> do nhà trường cấp để vào không gian làm việc.
            </p>

            <form onSubmit={submit} className="mt-7 space-y-5">
              <div>
                <label className={labelCls}>Mã số đăng nhập (MSSV / Mã GV)</label>
                <div className="relative">
                  <User size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    required
                    autoFocus
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    className={`${inputCls} !py-3 !pl-11 text-sm font-medium`}
                    placeholder="VD: 2251220008 hoặc GV001"
                  />
                </div>
              </div>

              <div>
                <label className={labelCls}>Mật khẩu</label>
                <div className="relative">
                  <Lock size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    required
                    type={showPw ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className={`${inputCls} !py-3 !pl-11 !pr-11 text-sm font-medium`}
                    placeholder="Nhập mật khẩu của bạn"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-700"
                  >
                    {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              {error && (
                <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
                  {error}
                </div>
              )}

              <button type="submit" disabled={busy} className={`${btnPrimary} w-full !rounded-2xl !py-3.5 text-sm font-bold`}>
                {busy ? <LoaderCircle size={18} className="animate-spin" /> : <LogIn size={18} />}
                Đăng nhập hệ thống
              </button>
            </form>

            <div className="mt-7 rounded-2xl border border-red-100 bg-red-50/60 p-4 text-xs leading-relaxed text-slate-600">
              <p className="font-bold text-red-900">Lưu ý đăng nhập lần đầu:</p>
              <p className="mt-1">
                Tài khoản đã được cấp sẵn theo danh sách lớp và khoa. Sau lần đăng nhập đầu tiên bằng mật khẩu mặc định, hệ thống sẽ yêu cầu đổi mật khẩu mới để bảo mật.
              </p>
            </div>
          </div>
        </div>
      </main>
      </div>
    </div>
  );
}
