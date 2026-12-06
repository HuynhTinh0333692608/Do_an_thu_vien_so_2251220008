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

      <div className="relative mx-auto flex min-h-screen max-w-6xl flex-col justify-between px-5 py-4 sm:px-8 lg:px-10 lg:py-5">
        {/* Thanh thương hiệu phía trên */}
        <header className="flex flex-wrap items-center justify-between gap-3 text-white">
          <div className="flex items-center gap-3">
            <span className="rounded-xl bg-white/15 p-2 ring-1 ring-white/25 backdrop-blur-md shadow-lg shadow-black/15">
              <Library size={20} />
            </span>
            <div className="leading-tight">
              <p className="text-sm font-extrabold tracking-tight sm:text-base">THƯ VIỆN SỐ AI</p>
              <p className="text-[11px] font-medium text-rose-200">Trường Đại học Kiến trúc Đà Nẵng</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-medium text-emerald-200 ring-1 ring-white/15 backdrop-blur-md sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Trực tuyến 24/7
            </span>
            <span className="rounded-full bg-white/12 px-3 py-1 text-[11px] font-semibold text-rose-100 ring-1 ring-white/20 backdrop-blur-md">
              Cổng nội bộ · DAU
            </span>
          </div>
        </header>

        {/* Bố cục chính 2 cột cân đối, vừa khít màn hình ở mức zoom 100% */}
        <div className="my-auto grid items-center gap-8 py-4 lg:grid-cols-12 lg:gap-10">
          {/* Cột trái: Giới thiệu hệ thống */}
          <section className="hidden text-white lg:col-span-7 lg:block">
            <p className="mb-3.5 inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3.5 py-1 text-[11px] font-semibold text-amber-200 ring-1 ring-white/20 backdrop-blur-md">
              <Sparkles size={13} className="text-amber-300" /> Groq Vision AI · Tìm kiếm thông minh · Thư viện số 3 cấp
            </p>
            <h1 className="max-w-lg text-3xl font-extrabold leading-[1.18] tracking-tight xl:text-[2.35rem]">
              Tri thức trong tầm tay,
              <span className="mt-1 block bg-gradient-to-r from-amber-200 via-rose-100 to-white bg-clip-text text-transparent">
                quản lý thư viện thông minh.
              </span>
            </h1>
            <p className="mt-3 max-w-md text-[13px] leading-relaxed text-rose-100/85">
              Nền tảng hợp nhất quản lý sách giấy truyền thống và thư viện học liệu số tích hợp Trí tuệ nhân tạo dành cho sinh viên, giảng viên và thủ thư.
            </p>

            <div className="mt-5 grid max-w-xl gap-2.5">
              {FEATURES.map((ft) => (
                <div
                  key={ft.title}
                  className="flex items-start gap-3 rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-md transition duration-200 hover:border-white/25 hover:bg-white/15"
                >
                  <span className="rounded-lg bg-white/15 p-2 text-amber-200 ring-1 ring-white/20">
                    <ft.icon size={17} />
                  </span>
                  <div>
                    <p className="text-[13px] font-bold text-white">{ft.title}</p>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-rose-100/80">{ft.text}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Cột phải: Khung trắng đăng nhập nhỏ gọn, sắc nét */}
          <main className="flex justify-center lg:col-span-5 lg:justify-end">
            <div className="animate-fade-up w-full max-w-[375px] overflow-hidden rounded-2xl bg-white shadow-[0_22px_60px_-12px_rgba(0,0,0,0.45)] ring-1 ring-white/25">
              <div className="h-1.5 w-full bg-gradient-to-r from-red-900 via-red-600 to-rose-500" />
              <div className="p-6 sm:p-7">
                <div className="mb-4 flex items-center gap-3">
                  <span className="rounded-xl bg-gradient-to-br from-red-700 to-rose-600 p-2.5 text-white shadow-md shadow-red-700/25">
                    <Library size={19} />
                  </span>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-red-700">Cổng đăng nhập nội bộ</p>
                    <h2 className="text-xl font-extrabold tracking-tight text-slate-900">Chào mừng trở lại</h2>
                  </div>
                </div>

                <p className="text-xs leading-relaxed text-slate-500">
                  Nhập <b>Mã số sinh viên (MSSV)</b>, <b>Mã giảng viên</b> hoặc <b>Mã nhân viên</b> do nhà trường cấp để vào hệ thống.
                </p>

                <form onSubmit={submit} className="mt-4 space-y-3.5">
                  <div>
                    <label className={`${labelCls} !text-[11px]`}>Mã số đăng nhập (MSSV / Mã GV)</label>
                    <div className="relative">
                      <User size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        required
                        autoFocus
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        className={`${inputCls} !rounded-xl !py-2.5 !pl-10 text-[13px] font-medium`}
                        placeholder="VD: 2251220008 hoặc GV001"
                      />
                    </div>
                  </div>

                  <div>
                    <label className={`${labelCls} !text-[11px]`}>Mật khẩu</label>
                    <div className="relative">
                      <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        required
                        type={showPw ? "text" : "password"}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className={`${inputCls} !rounded-xl !py-2.5 !pl-10 !pr-10 text-[13px] font-medium`}
                        placeholder="Nhập mật khẩu của bạn"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPw((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 transition hover:bg-red-50 hover:text-red-700"
                      >
                        {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                  </div>

                  {error && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className={`${btnPrimary} mt-1 w-full !rounded-xl !py-2.5 text-[13px] font-bold shadow-lg shadow-red-700/25`}
                  >
                    {busy ? <LoaderCircle size={16} className="animate-spin" /> : <LogIn size={16} />}
                    Đăng nhập hệ thống
                  </button>
                </form>

                <div className="mt-4 rounded-xl border border-red-100 bg-red-50/70 p-3 text-[11px] leading-relaxed text-slate-600">
                  <p className="font-bold text-red-900">Lưu ý đăng nhập lần đầu:</p>
                  <p className="mt-0.5">
                    Tài khoản đã được cấp sẵn theo danh sách lớp và khoa. Sau lần đăng nhập đầu tiên bằng mật khẩu mặc định, bạn có thể đổi mật khẩu mới hoặc bấm Bỏ qua để đổi sau.
                  </p>
                </div>
              </div>
            </div>
          </main>
        </div>

        {/* Chân trang mảnh cân đối */}
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-3 text-[11px] text-rose-200/80">
          <span>© 2026 Thư viện Số AI · Trường Đại học Kiến trúc Đà Nẵng</span>
          <span className="font-medium text-rose-100">Groq AI · Cloud MySQL · 24/7</span>
        </footer>
      </div>
    </div>
  );
}
