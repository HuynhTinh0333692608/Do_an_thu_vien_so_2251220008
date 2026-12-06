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
    <div className="relative min-h-screen overflow-hidden bg-[#450a0a]">
      {/* Nền ảnh thư viện phủ đỏ đô toàn màn hình */}
      <div className="absolute inset-0 bg-cover bg-center scale-105" style={{ backgroundImage: "url(/library-hero.jpg)" }} />
      <div className="absolute inset-0 bg-gradient-to-br from-[#2a070b]/95 via-[#7f1d1d]/92 to-[#881337]/90" />
      <div className="pointer-events-none absolute -left-32 -top-32 h-[28rem] w-[28rem] rounded-full bg-rose-500/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 right-0 h-[28rem] w-[28rem] rounded-full bg-amber-400/15 blur-3xl" />

      <div className="relative mx-auto flex min-h-screen max-w-7xl flex-col justify-between px-5 py-6 sm:px-8 lg:px-12 lg:py-8">
        {/* Thanh thương hiệu phía trên */}
        <header className="flex flex-wrap items-center justify-between gap-4 text-white">
          <div className="flex items-center gap-3.5">
            <span className="rounded-2xl bg-white/15 p-2.5 ring-1 ring-white/25 backdrop-blur-md shadow-lg shadow-black/15">
              <Library size={24} />
            </span>
            <div className="leading-tight">
              <p className="text-base font-extrabold tracking-tight sm:text-lg">THƯ VIỆN SỐ AI</p>
              <p className="text-xs font-medium text-rose-200">Trường Đại học Kiến trúc Đà Nẵng</p>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <span className="hidden items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-medium text-emerald-200 ring-1 ring-white/15 backdrop-blur-md sm:inline-flex">
              <span className="h-2 w-2 rounded-full bg-emerald-400" /> Trực tuyến 24/7
            </span>
            <span className="rounded-full bg-white/12 px-3.5 py-1.5 text-xs font-semibold text-rose-100 ring-1 ring-white/20 backdrop-blur-md">
              Cổng nội bộ · DAU
            </span>
          </div>
        </header>

        {/* Bố cục chính 2 cột cân đối giữa màn hình */}
        <div className="my-auto grid items-center gap-10 py-8 lg:grid-cols-12 lg:gap-14">
          {/* Cột trái: Giới thiệu hệ thống */}
          <section className="hidden text-white lg:col-span-7 lg:block">
            <p className="mb-5 inline-flex items-center gap-2 rounded-full bg-white/12 px-4 py-1.5 text-xs font-semibold text-amber-200 ring-1 ring-white/20 backdrop-blur-md">
              <Sparkles size={14} className="text-amber-300" /> Groq Vision AI · Tìm kiếm thông minh · Thư viện số 3 cấp
            </p>
            <h1 className="max-w-xl text-4xl font-extrabold leading-[1.16] tracking-tight xl:text-[2.85rem]">
              Tri thức trong tầm tay,
              <span className="mt-1.5 block bg-gradient-to-r from-amber-200 via-rose-100 to-white bg-clip-text text-transparent">
                quản lý thư viện thông minh.
              </span>
            </h1>
            <p className="mt-4 max-w-lg text-sm leading-relaxed text-rose-100/85">
              Nền tảng hợp nhất quản lý sách giấy truyền thống và thư viện học liệu số tích hợp Trí tuệ nhân tạo dành cho sinh viên, giảng viên và thủ thư.
            </p>

            <div className="mt-7 grid gap-3">
              {FEATURES.map((ft) => (
                <div
                  key={ft.title}
                  className="flex items-start gap-4 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-md transition duration-200 hover:border-white/25 hover:bg-white/15"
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
          </section>

          {/* Cột phải: Khung trắng đăng nhập nổi bật */}
          <main className="flex justify-center lg:col-span-5 lg:justify-end">
            <div className="animate-fade-up w-full max-w-[430px] overflow-hidden rounded-3xl bg-white shadow-[0_25px_70px_-15px_rgba(0,0,0,0.45)] ring-1 ring-white/25">
              <div className="h-1.5 w-full bg-gradient-to-r from-red-900 via-red-600 to-rose-500" />
              <div className="p-7 sm:p-9">
                <div className="mb-6 flex items-center gap-3.5">
                  <span className="rounded-2xl bg-gradient-to-br from-red-700 to-rose-600 p-3 text-white shadow-lg shadow-red-700/25">
                    <Library size={22} />
                  </span>
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-red-700">Cổng đăng nhập nội bộ</p>
                    <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">Chào mừng trở lại</h2>
                  </div>
                </div>

                <p className="text-sm leading-relaxed text-slate-500">
                  Nhập <b>Mã số sinh viên (MSSV)</b>, <b>Mã giảng viên</b> hoặc <b>Mã nhân viên</b> do nhà trường cấp để vào hệ thống.
                </p>

                <form onSubmit={submit} className="mt-6 space-y-4">
                  <div>
                    <label className={labelCls}>Mã số đăng nhập (MSSV / Mã GV)</label>
                    <div className="relative">
                      <User size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        required
                        autoFocus
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        className={`${inputCls} !rounded-xl !py-3 !pl-11 text-sm font-medium`}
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
                        className={`${inputCls} !rounded-xl !py-3 !pl-11 !pr-11 text-sm font-medium`}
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
                    <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className={`${btnPrimary} mt-1 w-full !rounded-xl !py-3.5 text-sm font-bold shadow-lg shadow-red-700/25`}
                  >
                    {busy ? <LoaderCircle size={18} className="animate-spin" /> : <LogIn size={18} />}
                    Đăng nhập hệ thống
                  </button>
                </form>

                <div className="mt-6 rounded-2xl border border-red-100 bg-red-50/70 p-3.5 text-xs leading-relaxed text-slate-600">
                  <p className="font-bold text-red-900">Lưu ý đăng nhập lần đầu:</p>
                  <p className="mt-1">
                    Tài khoản đã được cấp sẵn theo danh sách lớp và khoa. Sau lần đăng nhập đầu tiên bằng mật khẩu mặc định, hệ thống sẽ yêu cầu đổi mật khẩu mới để bảo mật.
                  </p>
                </div>
              </div>
            </div>
          </main>
        </div>

        {/* Chân trang mảnh cân đối */}
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-4 text-xs text-rose-200/80">
          <span>© 2026 Thư viện Số AI · Trường Đại học Kiến trúc Đà Nẵng</span>
          <span className="font-medium text-rose-100">Groq AI · Cloud MySQL · 24/7</span>
        </footer>
      </div>
    </div>
  );
}
