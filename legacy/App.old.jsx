import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUp,
  Award,
  Ban,
  Banknote,
  Bell,
  BookOpen,
  Bookmark,
  Check,
  ChartColumn,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  CircleCheck,
  CircleX,
  ClipboardCheck,
  Cog,
  Cpu,
  Database,
  Eye,
  EyeOff,
  FilePlus2,
  Files,
  FileText,
  GraduationCap,
  Info,
  KeyRound,
  LayoutDashboard,
  LoaderCircle,
  Lock,
  LogIn,
  LogOut,
  Mail,
  MessageSquare,
  Monitor,
  Pencil,
  Plus,
  ScanText,
  Scale,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Star,
  Tags,
  Trash2,
  TriangleAlert,
  Unlock,
  Upload,
  User,
  UserPlus,
  Users,
  Wifi,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

/* ====================================================================
 *  DỮ LIỆU MẪU & TIỆN ÍCH
 * ==================================================================== */

const STORAGE_KEY = "hanu_users_v1";

const ROLE_LABEL = { reader: "Độc giả", librarian: "Thủ thư", admin: "Admin" };
const ROLE_STYLE = {
  reader: "bg-slate-100 text-slate-700 ring-slate-200",
  librarian: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  admin: "bg-violet-50 text-violet-700 ring-violet-200",
};

/* Tài khoản mẫu: mật khẩu dùng để demo đăng nhập (frontend only) */
const SEED_USERS = [
  { id: 101, name: "Nguyễn Văn A", email: "a.nguyen@email.com", username: "", password: "123456", role: "reader", status: "active" },
  { id: 102, name: "Trần Thị B", email: "b.tran@email.com", username: "", password: "123456", role: "librarian", status: "locked" },
  { id: 103, name: "Lê Văn C", email: "c.le@email.com", username: "", password: "123456", role: "reader", status: "active" },
  { id: 104, name: "Phạm Thị D", email: "d.pham@email.com", username: "", password: "123456", role: "admin", status: "active" },
  { id: 105, name: "Hoàng Văn E", email: "e.hoang@email.com", username: "", password: "123456", role: "reader", status: "locked" },
  { id: 106, name: "Lê Văn B", email: "admin@hanu.edu.vn", username: "admin", password: "admin123", role: "admin", status: "active" },
  { id: 107, name: "Nguyễn Thu Hà", email: "thuthu@hanu.edu.vn", username: "thuthu", password: "thuthu123", role: "librarian", status: "active" },
  { id: 108, name: "Trần Minh Đức", email: "docgia@hanu.edu.vn", username: "docgia", password: "docgia123", role: "reader", status: "active" },
];

const DEMO_ACCOUNTS = [
  { label: "Quản trị viên", icon: ShieldCheck, id: "admin@hanu.edu.vn", pw: "admin123", tone: "from-violet-600 to-indigo-700" },
  { label: "Thủ thư", icon: BookOpen, id: "thuthu@hanu.edu.vn", pw: "thuthu123", tone: "from-blue-600 to-cyan-600" },
  { label: "Độc giả", icon: GraduationCap, id: "docgia@hanu.edu.vn", pw: "docgia123", tone: "from-emerald-600 to-teal-600" },
];

function loadUsers() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr) && arr.length) return arr;
    }
  } catch {
    /* bỏ qua lỗi đọc localStorage */
  }
  return SEED_USERS;
}

const norm = (s) =>
  (s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase();

const CATEGORIES = [
  { id: "cntt", name: "Công nghệ thông tin", icon: Monitor, tone: "bg-sky-50 text-sky-600" },
  { id: "kinh-te", name: "Kinh tế", icon: Banknote, tone: "bg-emerald-50 text-emerald-600" },
  { id: "luat", name: "Luật", icon: Scale, tone: "bg-amber-50 text-amber-600" },
  { id: "ky-thuat", name: "Kỹ thuật", icon: Cog, tone: "bg-slate-100 text-slate-600" },
];

const MAJORS = [
  { id: "di-san", name: "Lịch sử & Di sản" },
  { id: "cntt", name: "Công nghệ thông tin" },
  { id: "kinh-te", name: "Kinh tế" },
  { id: "luat", name: "Luật" },
  { id: "ky-thuat", name: "Kỹ thuật" },
];
const CAT_NAME = Object.fromEntries(MAJORS.map((m) => [m.id, m.name]));

const DOCS = [
  {
    id: 1, title: "Nhập môn Học máy và Ứng dụng trong Y tế", short: "HỌC MÁY", author: "Nguyễn Đại Nam", year: 2023,
    rating: 4.9, reviews: 128, cat: "cntt", kind: "book", cover: "from-blue-600 to-indigo-900",
    tags: ["học máy", "machine learning", "trí tuệ nhân tạo", "y tế", "chẩn đoán", "ai"],
    summary: "Giới thiệu các thuật toán học máy cơ bản và cách triển khai trong chẩn đoán hình ảnh, dự báo bệnh và quản trị dữ liệu y tế.",
  },
  {
    id: 2, title: "Kinh tế học Vĩ mô", short: "KINH TẾ", author: "Nguyễn Thị Kim", year: 2022,
    rating: 4.7, reviews: 96, cat: "kinh-te", kind: "pdf", cover: "",
    tags: ["kinh tế", "vĩ mô", "lạm phát", "gdp", "chính sách tiền tệ"],
    summary: "Các nguyên lý kinh tế vĩ mô: tổng cung - tổng cầu, lạm phát, thất nghiệp, chính sách tài khóa và tiền tệ.",
  },
  {
    id: 3, title: "Tổng quan Luật Hình sự Việt Nam", short: "LUẬT HÌNH SỰ", author: "Trần Anh Lộc", year: 2023,
    rating: 4.8, reviews: 74, cat: "luat", kind: "book", cover: "from-slate-700 to-slate-950",
    tags: ["luật", "hình sự", "pháp luật", "tội phạm", "bộ luật"],
    summary: "Phân tích hệ thống quy phạm của Bộ luật Hình sự hiện hành cùng các án lệ và vụ việc điển hình.",
  },
  {
    id: 4, title: "Kết cấu Bê tông Cốt thép", short: "BÊ TÔNG", author: "Nguyễn Văn Thông", year: 2021,
    rating: 4.6, reviews: 58, cat: "ky-thuat", kind: "pdf", cover: "",
    tags: ["kết cấu", "bê tông", "cốt thép", "xây dựng", "kỹ thuật"],
    summary: "Lý thuyết tính toán và thiết kế cấu kiện bê tông cốt thép theo tiêu chuẩn TCVN hiện hành.",
  },
  {
    id: 5, title: "Cơ sở dữ liệu Vector và Tìm kiếm Ngữ nghĩa", short: "VECTOR DB", author: "Phạm Thanh Tín", year: 2024,
    rating: 5.0, reviews: 211, cat: "cntt", kind: "pdf", cover: "",
    tags: ["vector", "embedding", "tìm kiếm ngữ nghĩa", "cơ sở dữ liệu", "ai", "chuyển đổi số"],
    summary: "Xây dựng hệ thống truy xuất tri thức bằng embedding, chỉ mục vector và các kỹ thuật xếp hạng lại kết quả.",
  },
  {
    id: 6, title: "Luật Sở hữu trí tuệ và Bản quyền số", short: "SỞ HỮU TRÍ TUỆ", author: "Lê Minh Tuấn", year: 2022,
    rating: 4.7, reviews: 83, cat: "luat", kind: "book", cover: "from-sky-600 to-blue-900",
    tags: ["luật", "sở hữu trí tuệ", "bản quyền", "pháp luật", "nội dung số"],
    summary: "Bảo hộ quyền tác giả, nhãn hiệu, sáng chế trong môi trường số và các tranh chấp liên quan.",
  },
  {
    id: 7, title: "Kỹ thuật Điện - Điện tử Cơ bản", short: "ĐIỆN TỬ", author: "Nguyễn Như Thuật", year: 2020,
    rating: 4.5, reviews: 41, cat: "ky-thuat", kind: "pdf", cover: "",
    tags: ["điện", "điện tử", "mạch", "kỹ thuật", "vi điều khiển"],
    summary: "Kiến thức nền tảng về mạch điện, linh kiện bán dẫn, mạch số và vi điều khiển.",
  },
  {
    id: 8, title: "Thương mại điện tử và Marketing số", short: "MARKETING SỐ", author: "Sarah Tường", year: 2023,
    rating: 4.8, reviews: 102, cat: "kinh-te", kind: "book", cover: "from-emerald-600 to-teal-900",
    tags: ["thương mại điện tử", "marketing", "kinh tế", "chuyển đổi số", "bán hàng"],
    summary: "Chiến lược thương mại điện tử, quảng cáo số, phân tích dữ liệu khách hàng và xây dựng thương hiệu trực tuyến.",
  },
];

const STOP_WORDS = new Set([
  "tai", "lieu", "ung", "dung", "trong", "cua", "cho", "cac", "nhung", "mot", "can", "tim", "noi", "cau", "hoi",
  "nhap", "nao", "co", "the", "duoc", "voi", "khi", "den", "hay", "mo", "ta",
]);

function semanticScore(doc, q) {
  const text = norm([doc.title, doc.summary, doc.tags.join(" ")].join(" "));
  const tokens = q.split(/[^a-z0-9]+/).filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
  const tagHits = doc.tags.filter((t) => q.includes(norm(t))).length;
  const tokHits = tokens.filter((t) => text.includes(t)).length;
  const raw = tagHits * 2 + tokHits;
  return raw === 0 ? 0 : Math.min(98, 52 + raw * 9);
}

const DEMO_FILE = "Lịch sử Kiến trúc VN.pdf";
const DEMO_META = {
  title: "Lịch sử Kiến trúc Việt Nam",
  author: "PGS.TS Trần Văn Bình",
  summary:
    "Nghiên cứu về các triều đại và phong cách kiến trúc Việt Nam từ thời Đông Sơn, Lý - Trần, Lê - Nguyễn đến giai đoạn Pháp thuộc và đương đại; phân tích vật liệu, kỹ thuật xây dựng và giá trị di sản.",
  major: "di-san",
};

const inputCls =
  "w-full h-11 rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-800 placeholder:text-slate-400 outline-none transition focus:border-blue-600 focus:ring-4 focus:ring-blue-100 disabled:bg-slate-50 disabled:text-slate-400";

const scrollToId = (id) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

/* ====================================================================
 *  THÀNH PHẦN DÙNG CHUNG
 * ==================================================================== */

function Avatar({ name, size = "h-9 w-9", className = "" }) {
  const ini = name
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-linear-to-br from-blue-500 to-indigo-700 text-xs font-bold text-white ${size} ${className}`}
    >
      {ini}
    </span>
  );
}

function Logo({ small = false }) {
  return (
    <span
      className={`grid place-items-center rounded-xl bg-linear-to-br from-blue-600 to-blue-900 text-white shadow-md shadow-blue-600/30 ${
        small ? "h-9 w-9" : "h-10 w-10"
      }`}
    >
      <BookOpen className={small ? "h-[18px] w-[18px]" : "h-5 w-5"} />
    </span>
  );
}

function Toast({ toast }) {
  if (!toast) return null;
  const error = toast.type === "error";
  return (
    <div
      key={toast.id}
      role="status"
      className={`fixed right-4 top-14 z-[80] flex max-w-sm animate-toast-in items-start gap-3 rounded-2xl border px-4 py-3 text-sm font-medium shadow-xl backdrop-blur ${
        error ? "border-red-200 bg-red-50/95 text-red-800" : "border-emerald-200 bg-white/95 text-slate-800"
      }`}
    >
      {error ? (
        <CircleX className="mt-0.5 h-5 w-5 shrink-0 text-red-500" />
      ) : (
        <CircleCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" />
      )}
      <span>{toast.text}</span>
    </div>
  );
}

function Modal({ title, onClose, children, width = "max-w-md" }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
      onMouseDown={onClose}
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className={`w-full ${width} max-h-[92vh] animate-pop overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl`}
      >
        <div className="mb-5 flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-800">{title}</h3>
          <button
            onClick={onClose}
            aria-label="Đóng"
            className="grid h-8 w-8 place-items-center rounded-full text-slate-500 transition hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Field({ label, icon: Icon, error, hint, children }) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-center justify-between text-sm font-semibold text-slate-700">
        <span>{label}</span>
        {hint}
      </span>
      <span className="relative block">
        {Icon && <Icon className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-slate-400" />}
        {children}
      </span>
      {error && (
        <span className="mt-1.5 flex items-center gap-1 text-xs font-medium text-red-600">
          <TriangleAlert className="h-3.5 w-3.5" /> {error}
        </span>
      )}
    </label>
  );
}

function Cover({ doc }) {
  if (doc.kind === "pdf") {
    return (
      <div className="relative flex h-full w-full flex-col gap-1.5 border border-slate-200 bg-white p-2">
        <span className="absolute left-1 top-1 rounded-[3px] bg-red-600 px-1 text-[8px] font-extrabold tracking-wide text-white">PDF</span>
        <div className="mt-5 h-1.5 w-4/5 rounded bg-slate-300" />
        <div className="h-1 w-full rounded bg-slate-200" />
        <div className="h-1 w-11/12 rounded bg-slate-200" />
        <div className="h-8 w-full rounded bg-linear-to-br from-slate-100 to-slate-200" />
        <div className="h-1 w-full rounded bg-slate-200" />
        <div className="h-1 w-3/4 rounded bg-slate-200" />
        <div className="h-1 w-5/6 rounded bg-slate-200" />
      </div>
    );
  }
  return (
    <div className={`relative flex h-full w-full flex-col justify-between overflow-hidden bg-linear-to-br p-2 ${doc.cover}`}>
      <div className="absolute -right-4 -top-4 h-14 w-14 rounded-full bg-white/10" />
      <div className="absolute -bottom-6 -left-4 h-16 w-16 rounded-full bg-white/10" />
      <span className="relative text-[7px] font-semibold uppercase tracking-widest text-white/70">Hanoi Uni</span>
      <span className="relative text-[10px] font-extrabold leading-tight text-white">{doc.short}</span>
      <span className="relative h-0.5 w-6 rounded bg-white/70" />
    </div>
  );
}

function Stars({ value }) {
  if (!value) {
    return <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">Mới</span>;
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700">
      <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
      {value.toFixed(1)}
    </span>
  );
}

function DocCard({ doc, saved, onToggleSave, onOpen, score }) {
  return (
    <article
      onClick={() => onOpen(doc)}
      className="group relative flex cursor-pointer gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm transition duration-300 hover:-translate-y-1 hover:border-blue-200 hover:shadow-xl hover:shadow-blue-900/10"
    >
      <div className="h-28 w-[76px] shrink-0 overflow-hidden rounded-lg shadow-md ring-1 ring-black/5">
        <Cover doc={doc} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col pr-5">
        <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-slate-800 transition group-hover:text-blue-700">
          {doc.title}
        </h3>
        <p className="mt-1 truncate text-xs text-slate-500">{doc.author}</p>
        <p className="text-xs text-slate-500">Năm xuất bản: {doc.year}</p>
        <div className="mt-auto flex items-center justify-between pt-2">
          <Stars value={doc.rating} />
          <button
            aria-label={saved ? "Bỏ khỏi bộ sưu tập" : "Lưu vào bộ sưu tập"}
            onClick={(e) => {
              e.stopPropagation();
              onToggleSave(doc);
            }}
            className={`grid h-7 w-7 place-items-center rounded-full transition ${
              saved ? "bg-blue-600 text-white" : "text-slate-400 hover:bg-blue-50 hover:text-blue-600"
            }`}
          >
            <Bookmark className={`h-4 w-4 ${saved ? "fill-current" : ""}`} />
          </button>
        </div>
      </div>
      <Award className="absolute right-2.5 top-2.5 h-5 w-5 text-amber-500" />
      {score > 0 && (
        <span className="absolute -top-2 left-3 inline-flex items-center gap-1 rounded-full bg-linear-to-r from-blue-600 to-violet-600 px-2 py-0.5 text-[10px] font-bold text-white shadow">
          <Sparkles className="h-3 w-3" /> AI {score}%
        </span>
      )}
    </article>
  );
}

function SkeletonCard() {
  return (
    <div className="flex gap-3 rounded-2xl border border-slate-200 bg-white p-3">
      <div className="skeleton h-28 w-[76px] animate-shimmer rounded-lg" />
      <div className="flex-1 space-y-2 pt-1">
        <div className="skeleton h-3.5 w-11/12 animate-shimmer rounded" />
        <div className="skeleton h-3 w-2/3 animate-shimmer rounded" />
        <div className="skeleton h-3 w-1/2 animate-shimmer rounded" />
      </div>
    </div>
  );
}

function NavButtons({ items, active, savedCount, cls = "" }) {
  return items.map((n) => (
    <button
      key={n.key}
      onClick={n.onClick}
      className={`${cls} rounded-lg px-3.5 py-2 text-sm font-medium transition ${
        active === n.key ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
      }`}
    >
      {n.label}
      {n.key === "saved" && savedCount > 0 && (
        <span className="ml-1.5 rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white">{savedCount}</span>
      )}
    </button>
  ));
}

function SortHead({ k, sort, onSort, children }) {
  const on = sort.key === k;
  return (
    <th className="px-4 py-3">
      <button onClick={() => onSort(k)} className="inline-flex items-center gap-1 font-semibold transition hover:text-blue-700">
        {children}
        <ArrowUp className={`h-3 w-3 transition ${on ? "text-blue-700" : "opacity-30"} ${on && sort.dir === "desc" ? "rotate-180" : ""}`} />
      </button>
    </th>
  );
}

/* ====================================================================
 *  MÀN HÌNH 1 - TRANG ĐỘC GIẢ
 * ==================================================================== */

function HomePage({ user, docs, go, logout, notify }) {
  const [mode, setMode] = useState("keyword");
  const [query, setQuery] = useState("");
  const [submitted, setSubmitted] = useState(null); // { q, mode }
  const [loading, setLoading] = useState(false);
  const [cat, setCat] = useState(null);
  const [view, setView] = useState("all"); // all | saved
  const [saved, setSaved] = useState(() => new Set());
  const [detail, setDetail] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const timer = useRef(null);

  const semantic = mode === "semantic";

  useEffect(() => () => clearTimeout(timer.current), []);

  const runSearch = (text, m = mode) => {
    const q = text.trim();
    clearTimeout(timer.current);
    if (!q) {
      setSubmitted(null);
      setLoading(false);
      return;
    }
    setView("all");
    if (m === "semantic") {
      setLoading(true);
      timer.current = setTimeout(() => {
        setSubmitted({ q, mode: m });
        setLoading(false);
      }, 900);
    } else {
      setSubmitted({ q, mode: m });
    }
    setTimeout(() => scrollToId("docs-section"), 50);
  };

  const results = useMemo(() => {
    let base = docs;
    if (view === "saved") base = base.filter((d) => saved.has(d.id));
    if (cat) base = base.filter((d) => d.cat === cat);
    if (!submitted) return base.map((doc) => ({ doc, score: 0 }));
    const q = norm(submitted.q);
    if (submitted.mode === "keyword") {
      return base
        .filter((d) => norm(`${d.title} ${d.author} ${d.tags.join(" ")}`).includes(q))
        .map((doc) => ({ doc, score: 0 }));
    }
    return base
      .map((doc) => ({ doc, score: semanticScore(doc, q) }))
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score);
  }, [docs, view, cat, submitted, saved]);

  const toggleSave = (doc) => {
    if (!user) {
      go("login", { type: "warn", text: "Vui lòng đăng nhập để lưu tài liệu vào bộ sưu tập của bạn." });
      return;
    }
    setSaved((prev) => {
      const next = new Set(prev);
      if (next.has(doc.id)) {
        next.delete(doc.id);
        notify("Đã bỏ khỏi bộ sưu tập");
      } else {
        next.add(doc.id);
        notify("Đã lưu vào bộ sưu tập của bạn");
      }
      return next;
    });
  };

  const clearAll = () => {
    setSubmitted(null);
    setQuery("");
    setCat(null);
    setView("all");
    setLoading(false);
  };


  const navItems = [
    { key: "home", label: "Trang chủ", onClick: () => { clearAll(); window.scrollTo({ top: 0, behavior: "smooth" }); } },
    { key: "explore", label: "Khám phá tài liệu", onClick: () => { setView("all"); scrollToId("docs-section"); } },
    {
      key: "saved",
      label: "Bộ sưu tập của tôi",
      onClick: () => {
        if (!user) {
          go("login", { type: "warn", text: "Vui lòng đăng nhập để xem Bộ sưu tập của bạn." });
          return;
        }
        setSubmitted(null);
        setCat(null);
        setView("saved");
        scrollToId("docs-section");
      },
    },
    { key: "about", label: "Giới thiệu", onClick: () => scrollToId("about-section") },
  ];
  const activeNav = view === "saved" ? "saved" : "home";

  const heading =
    view === "saved"
      ? "Bộ sưu tập của tôi"
      : submitted
        ? `Kết quả cho “${submitted.q}”`
        : cat
          ? `Danh mục: ${CAT_NAME[cat]}`
          : "Tài liệu mới & Được gợi ý";

  const hasFilter = submitted || cat || view === "saved";


  return (
    <div className="bg-slate-50">
      {/* HEADER */}
      <header className="sticky top-10 z-40 border-b border-slate-200 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <button
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
            className="flex items-center gap-2.5 text-left"
          >
            <Logo />
            <span className="text-[15px] font-bold leading-tight text-slate-800">Thư viện Số - Hanoi University</span>
          </button>

          <nav className="hidden items-center gap-1 lg:flex"><NavButtons items={navItems} active={activeNav} savedCount={saved.size} /></nav>

          <div className="flex items-center gap-2.5">
            {user ? (
              <div className="relative">
                <button
                  onClick={() => setMenuOpen((o) => !o)}
                  className="flex items-center gap-2 rounded-full border border-slate-200 bg-white py-1 pl-1 pr-3 transition hover:border-blue-300 hover:shadow-sm"
                >
                  <Avatar name={user.name} />
                  <span className="hidden text-sm font-semibold text-slate-700 sm:block">{user.name}</span>
                  <ChevronDown className="h-4 w-4 text-slate-400" />
                </button>
                {menuOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
                    <div className="absolute right-0 z-50 mt-2 w-60 animate-pop overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl">
                      <div className="px-3 py-2">
                        <p className="text-sm font-semibold text-slate-800">{user.name}</p>
                        <p className="text-xs text-slate-500">{user.email}</p>
                        <span className={`mt-1.5 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${ROLE_STYLE[user.role]}`}>
                          {ROLE_LABEL[user.role]}
                        </span>
                      </div>
                      {user.role !== "reader" && (
                        <button
                          onClick={() => go(user.role === "admin" ? "admin" : "librarian")}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-slate-700 transition hover:bg-slate-100"
                        >
                          <LayoutDashboard className="h-4 w-4" />
                          {user.role === "admin" ? "Vào trang Quản trị" : "Vào trang Thủ thư"}
                        </button>
                      )}
                      <button
                        onClick={() => { setMenuOpen(false); logout(); }}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-red-600 transition hover:bg-red-50"
                      >
                        <LogOut className="h-4 w-4" /> Đăng xuất
                      </button>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <>
                <button
                  id="btn-login"
                  onClick={() => go("login")}
                  className="rounded-lg border border-blue-800 px-4 py-2 text-sm font-semibold text-blue-800 transition hover:bg-blue-50"
                >
                  Đăng nhập
                </button>
                <button
                  id="btn-register"
                  onClick={() => go("register")}
                  className="rounded-lg bg-blue-800 px-4 py-2 text-sm font-semibold text-white shadow-md shadow-blue-800/25 transition hover:bg-blue-900"
                >
                  Đăng ký
                </button>
                <span className="hidden h-10 w-10 place-items-center rounded-full bg-slate-200 text-slate-500 sm:grid">
                  <User className="h-5 w-5" />
                </span>
              </>
            )}
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-4 pb-2 lg:hidden"><NavButtons items={navItems} active={activeNav} savedCount={saved.size} cls="whitespace-nowrap" /></nav>
      </header>

      {/* HERO */}
      <section className="relative isolate overflow-hidden">
        <img src="/library-hero.jpg" alt="" className="absolute inset-0 -z-20 h-full w-full scale-105 object-cover blur-[3px]" />
        <div className="absolute inset-0 -z-10 bg-linear-to-b from-blue-950/80 via-blue-900/65 to-blue-950/85" />
        <div className="mx-auto max-w-4xl px-4 py-16 text-center sm:py-20">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3 py-1 text-xs font-semibold text-sky-100 backdrop-blur">
            <Sparkles className="h-3.5 w-3.5" /> Hệ thống Thư viện số tích hợp AI
          </span>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
            Tra cứu tri thức <span className="text-sky-300">thông minh</span> cùng AI
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-sm text-blue-100/90 sm:text-base">
            Hàng trăm nghìn tài liệu học thuật, được OCR, trích xuất metadata và phân loại tự động bởi AI.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <span className="text-sm font-medium text-white/90">Chế độ tìm kiếm:</span>
            <div className="flex items-center gap-2 rounded-full border border-white/25 bg-white/10 p-1.5 backdrop-blur">
              <button
                id="mode-keyword"
                onClick={() => setMode("keyword")}
                className={`rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${
                  !semantic ? "bg-blue-600 text-white shadow" : "text-white/80 hover:text-white"
                }`}
              >
                Tìm theo từ khóa
              </button>
              <button
                id="mode-switch"
                role="switch"
                aria-checked={semantic}
                aria-label="Chuyển chế độ tìm kiếm"
                onClick={() => setMode(semantic ? "keyword" : "semantic")}
                className={`relative h-6 w-11 shrink-0 rounded-full transition ${semantic ? "bg-sky-400" : "bg-white/40"}`}
              >
                <span
                  className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform duration-300 ${
                    semantic ? "translate-x-5" : ""
                  }`}
                />
              </button>
              <button
                id="mode-semantic"
                onClick={() => setMode("semantic")}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${
                  semantic ? "bg-blue-600 text-white shadow" : "text-white/80 hover:text-white"
                }`}
              >
                <Sparkles className="h-4 w-4" /> Tìm kiếm ngữ nghĩa bằng AI
              </button>
            </div>
          </div>

          <form
            onSubmit={(e) => { e.preventDefault(); runSearch(query); }}
            className="relative mx-auto mt-5 max-w-3xl"
          >
            <input
              id="search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Nhập câu hỏi hoặc mô tả nội dung bạn cần tìm (Ví dụ: Tài liệu về ứng dụng học máy trong y tế...)"
              className="h-14 w-full rounded-full bg-white pl-6 pr-16 text-sm text-slate-800 shadow-2xl shadow-blue-950/30 outline-none ring-4 ring-transparent transition placeholder:text-slate-400 focus:ring-sky-300/50 sm:text-[15px]"
            />
            <button
              type="submit"
              aria-label="Tìm kiếm"
              className="absolute right-2 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-slate-500 text-white transition hover:bg-blue-600"
            >
              {loading ? <LoaderCircle className="h-5 w-5 animate-spin" /> : <Search className="h-5 w-5" />}
            </button>
          </form>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs">
            <span className="text-blue-100/80">Gợi ý:</span>
            {["học máy trong y tế", "luật sở hữu trí tuệ", "kết cấu bê tông", "chuyển đổi số"].map((s) => (
              <button
                key={s}
                onClick={() => { setQuery(s); runSearch(s); }}
                className="rounded-full border border-white/25 bg-white/10 px-3 py-1 font-medium text-white backdrop-blur transition hover:bg-white/25"
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* DANH MỤC */}
      <section className="mx-auto max-w-6xl px-4 pt-10 sm:px-6">
        <h2 className="mb-4 text-xl font-bold text-slate-800">Danh mục nổi bật</h2>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {CATEGORIES.map((c) => {
            const Icon = c.icon;
            const active = cat === c.id;
            const count = docs.filter((d) => d.cat === c.id).length;
            return (
              <button
                key={c.id}
                onClick={() => {
                  setCat(active ? null : c.id);
                  setView("all");
                  setSubmitted(null);
                  scrollToId("docs-section");
                }}
                className={`group flex items-center gap-3 rounded-2xl border bg-white p-4 text-left shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-lg ${
                  active ? "border-blue-600 ring-4 ring-blue-100" : "border-slate-200 hover:border-blue-200"
                }`}
              >
                <span className={`grid h-14 w-14 shrink-0 place-items-center rounded-xl transition group-hover:scale-110 ${c.tone}`}>
                  <Icon className="h-7 w-7" />
                </span>
                <span>
                  <span className="block text-[15px] font-semibold leading-tight text-slate-800">{c.name}</span>
                  <span className="mt-0.5 block text-xs text-slate-500">{count} tài liệu</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* DANH SÁCH TÀI LIỆU */}
      <section id="docs-section" className="mx-auto max-w-6xl scroll-mt-32 px-4 py-10 sm:px-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-800">{heading}</h2>
            {submitted?.mode === "semantic" && !loading && (
              <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-violet-700">
                <Sparkles className="h-3.5 w-3.5" /> AI ngữ nghĩa - {results.length} kết quả, sắp xếp theo độ liên quan
              </p>
            )}
          </div>
          {hasFilter && (
            <button onClick={clearAll} className="inline-flex items-center gap-1 text-sm font-medium text-blue-700 hover:underline">
              <X className="h-4 w-4" /> Xóa bộ lọc
            </button>
          )}
        </div>

        {loading ? (
          <>
            <p className="mb-3 inline-flex items-center gap-2 text-sm font-medium text-blue-700">
              <LoaderCircle className="h-4 w-4 animate-spin" /> AI đang phân tích ngữ nghĩa truy vấn của bạn...
            </p>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => <SkeletonCard key={i} />)}
            </div>
          </>
        ) : results.length === 0 ? (
          <div className="grid place-items-center rounded-3xl border border-dashed border-slate-300 bg-white py-16 text-center">
            <Search className="h-10 w-10 text-slate-300" />
            <p className="mt-3 font-semibold text-slate-700">
              {view === "saved" ? "Bộ sưu tập của bạn đang trống" : "Không tìm thấy tài liệu phù hợp"}
            </p>
            <p className="mt-1 text-sm text-slate-500">
              {view === "saved"
                ? "Nhấn biểu tượng đánh dấu trên tài liệu để lưu vào đây."
                : "Hãy thử đổi từ khóa hoặc chuyển sang tìm kiếm ngữ nghĩa bằng AI."}
            </p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {results.map(({ doc, score }, i) => (
              <div key={doc.id} className="animate-fade-up" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
                <DocCard doc={doc} score={score} saved={saved.has(doc.id)} onToggleSave={toggleSave} onOpen={setDetail} />
              </div>
            ))}
          </div>
        )}
      </section>

      {/* GIỚI THIỆU */}
      <section id="about-section" className="scroll-mt-28 border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <h2 className="text-center text-2xl font-bold text-slate-800">Giới thiệu hệ thống</h2>
          <p className="mx-auto mt-2 max-w-2xl text-center text-sm text-slate-500">
            Thư viện số Hanoi University ứng dụng AI xuyên suốt vòng đời tài liệu - từ lúc tải lên đến khi tra cứu.
          </p>
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {[
              { icon: ScanText, t: "OCR & Trích xuất tự động", d: "Nhận dạng văn bản từ tài liệu quét, tự động điền tiêu đề, tác giả và tóm tắt." },
              { icon: Tags, t: "Phân loại thông minh", d: "Mô hình AI phân loại tài liệu vào đúng chuyên ngành với ngưỡng tin cậy tùy chỉnh." },
              { icon: Sparkles, t: "Tìm kiếm ngữ nghĩa", d: "Hiểu ý nghĩa câu hỏi thay vì chỉ khớp từ khóa nhờ vector embedding." },
            ].map((f) => (
              <div key={f.t} className="rounded-2xl border border-slate-200 bg-slate-50 p-6 transition hover:-translate-y-1 hover:shadow-lg">
                <span className="grid h-12 w-12 place-items-center rounded-xl bg-blue-600 text-white shadow-md shadow-blue-600/30">
                  <f.icon className="h-6 w-6" />
                </span>
                <h3 className="mt-4 font-semibold text-slate-800">{f.t}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-500">{f.d}</p>
              </div>
            ))}
          </div>
        </div>
        <footer className="border-t border-slate-200 py-5 text-center text-xs text-slate-500">
          © 2026 Thư viện Số - Hanoi University. Hệ thống Thư viện số tích hợp AI.
        </footer>
      </section>

      {detail && (
        <Modal title="Chi tiết tài liệu" onClose={() => setDetail(null)} width="max-w-lg">
          <div className="flex gap-4">
            <div className="h-44 w-32 shrink-0 overflow-hidden rounded-xl shadow-lg ring-1 ring-black/5">
              <Cover doc={detail} />
            </div>
            <div className="min-w-0">
              <h4 className="text-lg font-bold leading-snug text-slate-800">{detail.title}</h4>
              <p className="mt-1 text-sm text-slate-600">{detail.author} • {detail.year}</p>
              <div className="mt-2 flex items-center gap-3">
                <Stars value={detail.rating} />
                {detail.reviews && <span className="text-xs text-slate-500">{detail.reviews} lượt đánh giá</span>}
              </div>
              <span className="mt-2 inline-block rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                {CAT_NAME[detail.cat] || "Chưa phân loại"}
              </span>
            </div>
          </div>
          <p className="mt-4 text-sm leading-relaxed text-slate-600">{detail.summary}</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {detail.tags.map((t) => (
              <span key={t} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">#{t}</span>
            ))}
          </div>
          <div className="mt-6 flex gap-3">
            <button
              onClick={() => { notify(`Đang mở “${detail.title}”...`); setDetail(null); }}
              className="flex-1 rounded-xl bg-blue-700 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-800"
            >
              Đọc tài liệu
            </button>
            <button
              onClick={() => toggleSave(detail)}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <Bookmark className={`h-4 w-4 ${saved.has(detail.id) ? "fill-blue-600 text-blue-600" : ""}`} />
              {saved.has(detail.id) ? "Đã lưu" : "Lưu"}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ====================================================================
 *  TRANG ĐĂNG NHẬP / ĐĂNG KÝ
 * ==================================================================== */

function AuthShell({ go, title, subtitle, children, notice }) {
  const noticeStyle = {
    warn: "border-amber-200 bg-amber-50 text-amber-800",
    success: "border-emerald-200 bg-emerald-50 text-emerald-800",
    info: "border-blue-200 bg-blue-50 text-blue-800",
  };
  return (
    <div className="grid min-h-[calc(100vh-2.5rem)] lg:grid-cols-[1.1fr_1fr]">
      {/* Cột trái - hình ảnh */}
      <aside className="relative isolate hidden overflow-hidden lg:block">
        <img src="/library-hero.jpg" alt="" className="absolute inset-0 -z-20 h-full w-full object-cover" />
        <div className="absolute inset-0 -z-10 bg-linear-to-br from-blue-950/90 via-blue-900/80 to-indigo-900/80" />
        <div className="flex h-full flex-col justify-between p-12 text-white">
          <button onClick={() => go("home")} className="flex items-center gap-3 text-left">
            <Logo />
            <span className="text-lg font-bold">Thư viện Số - Hanoi University</span>
          </button>
          <div>
            <h2 className="text-4xl font-extrabold leading-tight tracking-tight">
              Tri thức số,<br /> kết nối bởi <span className="text-sky-300">trí tuệ nhân tạo</span>
            </h2>
            <ul className="mt-8 space-y-4 text-blue-50">
              {[
                [ScanText, "OCR & trích xuất metadata tự động"],
                [Sparkles, "Tìm kiếm ngữ nghĩa hiểu đúng ý bạn"],
                [ShieldCheck, "Phân quyền Độc giả - Thủ thư - Quản trị"],
              ].map(([Icon, text]) => (
                <li key={text} className="flex items-center gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-white/15 backdrop-blur">
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="font-medium">{text}</span>
                </li>
              ))}
            </ul>
          </div>
          <p className="text-xs text-blue-200/80">© 2026 Hanoi University Digital Library</p>
        </div>
      </aside>

      {/* Cột phải - form */}
      <main className="relative flex items-center justify-center bg-linear-to-br from-slate-50 via-white to-blue-50 px-4 py-10">
        <div className="absolute left-4 top-4">
          <button
            onClick={() => go("home")}
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-white hover:shadow"
          >
            <ArrowLeft className="h-4 w-4" /> Về trang chủ
          </button>
        </div>
        <div className="w-full max-w-md animate-fade-up">
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <Logo />
            <span className="font-bold text-slate-800">Thư viện Số - Hanoi University</span>
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">{title}</h1>
          <p className="mt-1.5 text-sm text-slate-500">{subtitle}</p>
          {notice && (
            <div className={`mt-5 flex items-start gap-2 rounded-xl border px-3.5 py-3 text-sm font-medium ${noticeStyle[notice.type] || noticeStyle.info}`}>
              {notice.type === "success" ? <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" /> : <Info className="mt-0.5 h-4 w-4 shrink-0" />}
              {notice.text}
            </div>
          )}
          {children}
        </div>
      </main>
    </div>
  );
}

function PasswordInput({ id, value, onChange, placeholder, autoComplete }) {
  const [show, setShow] = useState(false);
  return (
    <>
      <input
        id={id}
        type={show ? "text" : "password"}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        autoComplete={autoComplete}
        className={`${inputCls} pl-10 pr-11`}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
        className="absolute right-2.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
      >
        {show ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
      </button>
    </>
  );
}

function LoginPage({ go, onLogin, notice, prefill }) {
  const [identifier, setIdentifier] = useState(prefill || "");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = (e) => {
    e.preventDefault();
    if (!identifier.trim() || !password) {
      setError("Vui lòng nhập đầy đủ email/tên đăng nhập và mật khẩu.");
      return;
    }
    setBusy(true);
    setError("");
    setTimeout(() => {
      const res = onLogin(identifier, password);
      if (!res.ok) {
        setError(res.error);
        setBusy(false);
      }
    }, 600);
  };

  return (
    <AuthShell go={go} title="Chào mừng trở lại" subtitle="Đăng nhập để truy cập kho tri thức số của bạn." notice={notice}>
      <form onSubmit={submit} className="mt-6 space-y-4">
        <Field label="Email hoặc tên đăng nhập" icon={Mail}>
          <input
            id="login-identifier"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="ten@hanu.edu.vn"
            autoComplete="username"
            className={`${inputCls} pl-10`}
          />
        </Field>
        <Field label="Mật khẩu" icon={Lock}>
          <PasswordInput id="login-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Nhập mật khẩu" autoComplete="current-password" />
        </Field>

        <div className="flex items-center justify-between text-sm">
          <label className="inline-flex cursor-pointer items-center gap-2 text-slate-600">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-4 w-4 rounded border-slate-300 accent-blue-700" />
            Ghi nhớ đăng nhập
          </label>
          <button type="button" onClick={() => setError("Vui lòng liên hệ Quản trị viên để đặt lại mật khẩu.")} className="font-medium text-blue-700 hover:underline">
            Quên mật khẩu?
          </button>
        </div>

        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm font-medium text-red-700">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        <button
          id="login-submit"
          type="submit"
          disabled={busy}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-linear-to-r from-blue-700 to-blue-900 text-sm font-bold text-white shadow-lg shadow-blue-800/30 transition hover:shadow-xl hover:brightness-110 disabled:opacity-70"
        >
          {busy ? <LoaderCircle className="h-5 w-5 animate-spin" /> : <LogIn className="h-5 w-5" />}
          {busy ? "Đang xác thực..." : "Đăng nhập"}
        </button>
      </form>

      <p className="mt-5 text-center text-sm text-slate-600">
        Chưa có tài khoản?{" "}
        <button onClick={() => go("register")} className="font-semibold text-blue-700 hover:underline">Đăng ký ngay</button>
      </p>

      <div className="mt-7 rounded-2xl border border-dashed border-slate-300 bg-white/70 p-4">
        <p className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
          <KeyRound className="h-3.5 w-3.5" /> Tài khoản demo - bấm để điền nhanh
        </p>
        <div className="grid gap-2 sm:grid-cols-3">
          {DEMO_ACCOUNTS.map((a) => (
            <button
              key={a.label}
              type="button"
              onClick={() => { setIdentifier(a.id); setPassword(a.pw); setError(""); }}
              className={`group rounded-xl bg-linear-to-br p-3 text-left text-white shadow-md transition hover:-translate-y-0.5 hover:shadow-lg ${a.tone}`}
            >
              <a.icon className="h-5 w-5 opacity-90" />
              <span className="mt-1.5 block text-sm font-bold leading-tight">{a.label}</span>
              <span className="mt-0.5 block truncate text-[11px] opacity-90">{a.id}</span>
              <span className="block text-[11px] opacity-90">mk: {a.pw}</span>
            </button>
          ))}
        </div>
      </div>
    </AuthShell>
  );
}

function RegisterPage({ go, onRegister }) {
  const [f, setF] = useState({ name: "", email: "", password: "", confirm: "", agree: false });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));

  const strength = useMemo(() => {
    let s = 0;
    if (f.password.length >= 6) s++;
    if (f.password.length >= 8) s++;
    if (/[A-Z]/.test(f.password) && /[a-z]/.test(f.password)) s++;
    if (/\d/.test(f.password) && /[^A-Za-z0-9]/.test(f.password)) s++;
    return s;
  }, [f.password]);
  const strengthMeta = [
    ["", "bg-slate-200"],
    ["Yếu", "bg-red-500"],
    ["Trung bình", "bg-amber-500"],
    ["Khá", "bg-lime-500"],
    ["Mạnh", "bg-emerald-500"],
  ][f.password ? Math.max(1, strength) : 0];

  const submit = (e) => {
    e.preventDefault();
    const er = {};
    if (f.name.trim().length < 2) er.name = "Vui lòng nhập họ và tên.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) er.email = "Email không hợp lệ.";
    if (f.password.length < 6) er.password = "Mật khẩu tối thiểu 6 ký tự.";
    if (f.confirm !== f.password) er.confirm = "Mật khẩu xác nhận không khớp.";
    if (!f.agree) er.agree = "Bạn cần đồng ý với điều khoản sử dụng.";
    setErrors(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    setTimeout(() => {
      const res = onRegister({ name: f.name.trim(), email: f.email.trim(), password: f.password });
      if (!res.ok) {
        setErrors({ email: res.error });
        setBusy(false);
      }
    }, 600);
  };

  return (
    <AuthShell go={go} title="Tạo tài khoản mới" subtitle="Đăng ký miễn phí để lưu và tra cứu tài liệu theo cách của bạn.">
      <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
        <Field label="Họ và tên" icon={User} error={errors.name}>
          <input id="register-name" value={f.name} onChange={set("name")} placeholder="Nguyễn Văn A" className={`${inputCls} pl-10`} />
        </Field>
        <Field label="Email" icon={Mail} error={errors.email}>
          <input id="register-email" type="email" value={f.email} onChange={set("email")} placeholder="ten@hanu.edu.vn" className={`${inputCls} pl-10`} />
        </Field>
        <Field label="Mật khẩu" icon={Lock} error={errors.password} hint={strengthMeta[0] && <span className="text-xs font-medium text-slate-500">{strengthMeta[0]}</span>}>
          <PasswordInput id="register-password" value={f.password} onChange={set("password")} placeholder="Tối thiểu 6 ký tự" autoComplete="new-password" />
        </Field>
        <div className="-mt-2 flex gap-1.5">
          {[1, 2, 3, 4].map((i) => (
            <span key={i} className={`h-1.5 flex-1 rounded-full transition-colors ${f.password && i <= Math.max(1, strength) ? strengthMeta[1] : "bg-slate-200"}`} />
          ))}
        </div>
        <Field label="Xác nhận mật khẩu" icon={Lock} error={errors.confirm}>
          <PasswordInput id="register-confirm" value={f.confirm} onChange={set("confirm")} placeholder="Nhập lại mật khẩu" autoComplete="new-password" />
        </Field>

        <div>
          <label className="inline-flex cursor-pointer items-start gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={f.agree} onChange={set("agree")} className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-blue-700" />
            <span>Tôi đồng ý với <span className="font-medium text-blue-700">Điều khoản sử dụng</span> và <span className="font-medium text-blue-700">Chính sách bảo mật</span>.</span>
          </label>
          {errors.agree && <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-red-600"><TriangleAlert className="h-3.5 w-3.5" /> {errors.agree}</p>}
        </div>

        <button
          id="register-submit"
          type="submit"
          disabled={busy}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-linear-to-r from-blue-700 to-blue-900 text-sm font-bold text-white shadow-lg shadow-blue-800/30 transition hover:shadow-xl hover:brightness-110 disabled:opacity-70"
        >
          {busy ? <LoaderCircle className="h-5 w-5 animate-spin" /> : <UserPlus className="h-5 w-5" />}
          {busy ? "Đang tạo tài khoản..." : "Đăng ký"}
        </button>
      </form>
      <p className="mt-5 text-center text-sm text-slate-600">
        Đã có tài khoản?{" "}
        <button onClick={() => go("login")} className="font-semibold text-blue-700 hover:underline">Đăng nhập</button>
      </p>
    </AuthShell>
  );
}

/* ====================================================================
 *  MÀN HÌNH 2 - TRANG THỦ THƯ
 * ==================================================================== */

function Sketch({ variant }) {
  return (
    <svg viewBox="0 0 220 80" className="w-full" fill="none" stroke="#475569" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
      {variant === 1 ? (
        <>
          <path d="M10 70 H210" />
          <path d="M30 70 V42 M70 70 V42 M110 70 V42 M150 70 V42 M190 70 V42" />
          <path d="M18 42 Q50 22 110 24 Q170 22 202 42" />
          <path d="M30 42 H190 M30 56 H190" />
          <path d="M80 24 L110 8 L140 24" />
        </>
      ) : (
        <>
          <path d="M10 72 H210" />
          <path d="M40 72 V50 H180 V72" />
          <path d="M30 50 Q110 14 190 50" />
          <path d="M60 72 V58 H80 V72 M140 72 V58 H160 V72" />
          <path d="M100 50 V30 M120 50 V30 M92 30 H128" />
        </>
      )}
    </svg>
  );
}

function PdfPreview({ fileName }) {
  const [zoom, setZoom] = useState(100);
  return (
    <div className="flex h-full min-h-[420px] flex-col overflow-hidden rounded-xl border border-slate-300 bg-white shadow-inner">
      <div className="flex items-center gap-1 border-b border-slate-200 bg-slate-100 px-2 py-1.5 text-[11px] text-slate-600">
        <span className="rounded px-2 py-1 font-medium hover:bg-slate-200">Home</span>
        <span className="rounded px-2 py-1 font-medium hover:bg-slate-200">Tools</span>
        <span className="ml-1 flex max-w-[55%] items-center gap-1.5 truncate rounded-t-md border border-b-0 border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-800">
          <FileText className="h-3 w-3 shrink-0 text-red-500" />
          <span className="truncate">{fileName}</span>
        </span>
        <span className="ml-auto rounded bg-blue-600 px-2 py-0.5 font-semibold text-white">Sign in</span>
      </div>
      <div className="flex items-center justify-between border-b border-slate-200 bg-white px-3 py-1.5 text-[11px] text-slate-600">
        <span className="flex items-center gap-2">
          <ChevronLeft className="h-3.5 w-3.5" /> <b className="font-semibold">1</b> / 12 <ChevronRight className="h-3.5 w-3.5" />
        </span>
        <span className="flex items-center gap-1.5">
          <button aria-label="Thu nhỏ" onClick={() => setZoom((z) => Math.max(60, z - 10))} className="rounded p-1 hover:bg-slate-100"><ZoomOut className="h-3.5 w-3.5" /></button>
          <span className="w-9 text-center font-semibold">{zoom}%</span>
          <button aria-label="Phóng to" onClick={() => setZoom((z) => Math.min(160, z + 10))} className="rounded p-1 hover:bg-slate-100"><ZoomIn className="h-3.5 w-3.5" /></button>
        </span>
      </div>
      <div className="flex-1 overflow-auto bg-slate-300/80 p-3">
        <div
          className="mx-auto bg-white p-5 text-slate-700 shadow-lg"
          style={{ fontSize: `${(10 * zoom) / 100}px`, width: `${zoom}%`, minWidth: 240, lineHeight: 1.5 }}
        >
          <p className="mb-2 border-b border-slate-200 pb-1 text-[0.85em] italic text-slate-400">Lịch sử Kiến trúc Việt Nam</p>
          <h4 className="mb-1 font-bold text-slate-900" style={{ fontSize: "1.2em" }}>3.1. Nhóm cổ đại</h4>
          <p className="mb-2 text-justify">
            Kiến trúc cổ đại Việt Nam hình thành từ nền văn hóa Đông Sơn, gắn với nghề trồng lúa nước và kết cấu nhà sàn bằng gỗ, tre, nứa.
            Các di tích Cổ Loa, Luy Lâu cho thấy kỹ thuật đắp thành, đào hào và quy hoạch phòng thủ đặc trưng.
          </p>
          <Sketch variant={1} />
          <p className="mb-3 mt-1 text-center text-[0.85em] italic text-slate-500">Hình 3.1. Nhà sàn Đông Sơn trên trống đồng</p>
          <h4 className="mb-1 font-bold text-slate-900" style={{ fontSize: "1.2em" }}>3.2. Kiến trúc thời Lý - Trần</h4>
          <p className="mb-2 text-justify">
            Kiến trúc Phật giáo thời Lý phát triển rực rỡ với chùa Một Cột, tháp Báo Thiên. Vật liệu gạch nung, ngói men xanh
            và hệ vì kèo gỗ chồng rường là dấu ấn của giai đoạn này, tiếp nối ở thời Trần với phong cách giản dị, khỏe khoắn.
          </p>
          <Sketch variant={2} />
          <p className="mt-1 text-center text-[0.85em] italic text-slate-500">Hình 3.2. Mặt cắt công trình thời Trần</p>
          <p className="mt-3 text-justify">
            Sang thế kỷ XV - XVIII, đình làng trở thành trung tâm sinh hoạt cộng đồng, kết hợp điêu khắc gỗ dân gian với kết cấu
            chịu lực tinh xảo của người thợ cả.
          </p>
        </div>
      </div>
    </div>
  );
}

const PROCESS_STEPS = [
  { label: "Đang OCR văn bản...", icon: ScanText },
  { label: "AI đang trích xuất Metadata...", icon: Sparkles },
  { label: "Đang phân loại danh mục...", icon: Tags },
];

function formatSize(bytes) {
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function buildMeta(file) {
  if (!file || file.demo) return DEMO_META;
  const title = file.name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim();
  return {
    title,
    author: "Chưa xác định",
    summary: `AI đã trích xuất nội dung từ tệp “${file.name}”. Vui lòng kiểm tra và bổ sung phần tóm tắt trước khi xuất bản.`,
    major: "cntt",
  };
}

function UploadWorkflow({ autoDemo, onPublish, notify }) {
  const [file, setFile] = useState(autoDemo ? { name: DEMO_FILE, size: "4,8 MB", demo: true } : null);
  const [progress, setProgress] = useState(0);
  const [edits, setEdits] = useState({});
  const [drag, setDrag] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!file) return undefined;
    const t = setInterval(() => {
      setProgress((p) => {
        if (p >= 100) {
          clearInterval(t);
          return 100;
        }
        return p + 1;
      });
    }, 55);
    return () => clearInterval(t);
  }, [file]);

  const meta = useMemo(() => buildMeta(file), [file]);
  const stage = progress >= 100 ? 3 : Math.floor(progress / (100 / 3));
  const done = stage === 3;

  const readyFor = { title: stage >= 2, author: stage >= 2, summary: stage >= 2, major: stage >= 3 };
  const val = (k) => edits[k] ?? (readyFor[k] ? meta[k] : "");
  const setVal = (k) => (e) => setEdits((p) => ({ ...p, [k]: e.target.value }));

  const startFile = (f) => {
    if (!f) return;
    if (!/\.pdf$/i.test(f.name)) {
      notify("Chỉ hỗ trợ tệp PDF.", "error");
      return;
    }
    setFile({ name: f.name, size: formatSize(f.size), demo: false });
    setProgress(0);
    setEdits({});
  };

  const publish = () => {
    if (!val("title").trim() || !val("author").trim()) {
      notify("Vui lòng nhập Tiêu đề và Tác giả trước khi xuất bản.", "error");
      return;
    }
    setPublishing(true);
    setTimeout(() => {
      onPublish({ title: val("title").trim(), author: val("author").trim(), summary: val("summary").trim(), major: val("major") || "cntt" });
    }, 900);
  };

  if (!file) {
    return (
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); startFile(e.dataTransfer.files[0]); }}
        className={`grid place-items-center rounded-3xl border-2 border-dashed bg-white/70 px-6 py-16 text-center backdrop-blur-xl transition ${
          drag ? "border-blue-600 bg-blue-50/80" : "border-slate-300"
        }`}
      >
        <span className="grid h-16 w-16 animate-float place-items-center rounded-2xl bg-linear-to-br from-blue-600 to-indigo-700 text-white shadow-xl shadow-blue-600/30">
          <Upload className="h-8 w-8" />
        </span>
        <h3 className="mt-5 text-lg font-bold text-slate-800">Kéo thả tài liệu PDF vào đây</h3>
        <p className="mt-1 text-sm text-slate-500">AI sẽ tự động OCR, trích xuất metadata và phân loại danh mục.</p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <button onClick={() => inputRef.current?.click()} className="rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white shadow-md transition hover:bg-blue-800">
            Chọn tệp PDF
          </button>
          <button
            onClick={() => { setFile({ name: DEMO_FILE, size: "4,8 MB", demo: true }); setProgress(0); setEdits({}); }}
            className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            Dùng tệp mẫu
          </button>
        </div>
        <input ref={inputRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => startFile(e.target.files[0])} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* QUY TRÌNH XỬ LÝ AI */}
      <div className="rounded-3xl border border-white/70 bg-white/80 p-5 shadow-xl shadow-blue-950/5 backdrop-blur-xl">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wide text-slate-800">
            <Cpu className="h-4 w-4 text-blue-700" /> Quy trình xử lý AI
          </h3>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-sm text-slate-700">
              <FileText className="h-4 w-4 text-red-500" /> Tài liệu: <b className="font-semibold">{file.name.replace(/\.pdf$/i, "")}</b>
              <span className="text-xs text-slate-400">({file.size})</span>
            </span>
            <button onClick={() => inputRef.current?.click()} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 transition hover:bg-slate-50">
              Tải tệp khác
            </button>
            <input ref={inputRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => startFile(e.target.files[0])} />
          </div>
        </div>

        <div className="mt-4 flex items-center gap-3">
          <div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-200">
            <div
              className={`h-full rounded-full transition-[width] duration-100 ${done ? "bg-linear-to-r from-emerald-500 to-green-500" : "bg-linear-to-r from-blue-600 to-sky-400"}`}
              style={{ width: `${progress}%` }}
            />
          </div>
          <span className={`w-12 text-right text-sm font-bold ${done ? "text-emerald-600" : "text-blue-700"}`}>{progress}%</span>
        </div>

        <div className="mt-4 grid gap-2 md:grid-cols-[1fr_auto_1fr_auto_1fr] md:items-center">
          {PROCESS_STEPS.map((s, i) => {
            const state = stage > i ? "done" : stage === i ? "active" : "pending";
            return (
              <div key={s.label} className="contents">
                <div
                  className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold transition ${
                    state === "done" ? "bg-blue-50 text-slate-800" : state === "active" ? "bg-sky-50 text-blue-800 ring-1 ring-sky-200" : "text-slate-400"
                  }`}
                >
                  {state === "done" ? (
                    <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-blue-600 text-white"><Check className="h-3 w-3" strokeWidth={3} /></span>
                  ) : state === "active" ? (
                    <LoaderCircle className="h-5 w-5 shrink-0 animate-spin text-blue-600" />
                  ) : (
                    <span className="h-5 w-5 shrink-0 rounded-full border-2 border-slate-300" />
                  )}
                  <span className="leading-tight">{s.label}</span>
                </div>
                {i < PROCESS_STEPS.length - 1 && <ChevronRight className="hidden h-4 w-4 text-slate-400 md:block" />}
              </div>
            );
          })}
        </div>
      </div>

      {/* DUYỆT & XUẤT BẢN */}
      <div className="rounded-3xl border border-white/70 bg-white/80 p-5 shadow-xl shadow-blue-950/5 backdrop-blur-xl">
        <h3 className="mb-4 text-center text-sm font-extrabold uppercase tracking-wide text-slate-800">Duyệt & Xuất bản học liệu</h3>
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="flex min-h-0 flex-col">
            <h4 className="mb-2 text-sm font-bold text-slate-800">
              XEM TRƯỚC FILE GỐC <span className="font-medium text-slate-500">({file.name})</span>
            </h4>
            <PdfPreview fileName={file.name} />
          </div>

          <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4">
            <h4 className="mb-3 flex items-center justify-between text-sm font-bold text-slate-800">
              FORM THÔNG TIN AI TRÍCH XUẤT
              {!done && <span className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600"><LoaderCircle className="h-3 w-3 animate-spin" /> đang điền...</span>}
            </h4>
            <div className="flex-1 space-y-3">
              {[
                ["title", "Tiêu đề:", "98%"],
                ["author", "Tác giả:", "94%"],
              ].map(([k, label, conf]) => (
                <Field key={k} label={label} hint={readyFor[k] && <AiBadge conf={conf} />}>
                  <input
                    id={`review-${k}`}
                    value={val(k)}
                    onChange={setVal(k)}
                    disabled={!readyFor[k]}
                    placeholder="AI đang trích xuất..."
                    className={`${inputCls} ${!readyFor[k] ? "skeleton animate-shimmer" : ""}`}
                  />
                </Field>
              ))}
              <Field label="Tóm tắt:" hint={readyFor.summary && <AiBadge conf="91%" />}>
                <textarea
                  id="review-summary"
                  rows={4}
                  value={val("summary")}
                  onChange={setVal("summary")}
                  disabled={!readyFor.summary}
                  placeholder="AI đang trích xuất..."
                  className={`${inputCls} h-auto resize-none py-2.5 leading-relaxed ${!readyFor.summary ? "skeleton animate-shimmer" : ""}`}
                />
              </Field>
              <Field label="Chuyên ngành:" hint={readyFor.major && <AiBadge conf="96%" />}>
                <select
                  id="review-major"
                  value={val("major")}
                  onChange={setVal("major")}
                  disabled={!readyFor.major}
                  className={`${inputCls} ${!readyFor.major ? "skeleton animate-shimmer" : ""}`}
                >
                  {!readyFor.major && <option value="">AI đang phân loại...</option>}
                  {MAJORS.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </Field>
            </div>

            <div className="mt-5 flex items-center justify-end gap-3">
              {!done && <span className="text-xs text-slate-500">Chờ AI hoàn tất để xuất bản</span>}
              <button
                id="btn-publish"
                disabled={!done || publishing}
                onClick={publish}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-emerald-500/30 transition hover:-translate-y-0.5 hover:bg-emerald-600 hover:shadow-xl disabled:translate-y-0 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
              >
                {publishing ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CircleCheck className="h-4 w-4" />}
                {publishing ? "Đang xuất bản..." : "[ Duyệt & Xuất bản ]"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function AiBadge({ conf }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-bold text-violet-700">
      <Sparkles className="h-3 w-3" /> AI {conf}
    </span>
  );
}

function LibrarianPage({ user, docs, onPublish, logout, notify }) {
  const [tab, setTab] = useState("upload");
  const [freshDemo, setFreshDemo] = useState(true);
  const [pending, setPending] = useState([
    { id: "p1", title: "Giáo trình Cấu trúc Dữ liệu và Giải thuật", author: "Lê Hoàng Nam", uploader: "Nguyễn Thu Hà", size: "6,2 MB", major: "cntt", summary: "Cấu trúc dữ liệu cơ bản và phân tích độ phức tạp thuật toán." },
    { id: "p2", title: "Luật Doanh nghiệp 2020 - Bình luận", author: "Trần Thị Mai", uploader: "Nguyễn Thu Hà", size: "3,1 MB", major: "luat", summary: "Bình luận các điều khoản mới của Luật Doanh nghiệp 2020." },
    { id: "p3", title: "Quản trị Chuỗi cung ứng hiện đại", author: "Phạm Quốc Huy", uploader: "Trần Thị B", size: "8,4 MB", major: "kinh-te", summary: "Mô hình, công cụ và chiến lược quản trị chuỗi cung ứng toàn cầu." },
  ]);

  const nav = [
    { id: "upload", label: "Tải lên tài liệu mới", icon: FilePlus2 },
    { id: "pending", label: "Danh sách chờ duyệt", icon: ClipboardCheck, count: pending.length },
    { id: "published", label: "Kho tài liệu đã xuất bản", icon: CircleCheck, count: docs.length },
  ];

  const handlePublish = (data) => {
    onPublish(data);
    setFreshDemo(false);
    setTab("published");
    notify(`Đã duyệt & xuất bản “${data.title}”. Tài liệu đã hiển thị trên trang Độc giả.`);
  };

  const approve = (p) => {
    onPublish({ title: p.title, author: p.author, summary: p.summary, major: p.major });
    setPending((prev) => prev.filter((x) => x.id !== p.id));
    notify(`Đã xuất bản “${p.title}”.`);
  };

  const reject = (p) => {
    setPending((prev) => prev.filter((x) => x.id !== p.id));
    notify(`Đã từ chối “${p.title}”.`, "error");
  };

  return (
    <div className="relative isolate flex h-[calc(100vh-2.5rem)] flex-col overflow-hidden">
      <img src="/library-hero.jpg" alt="" className="absolute inset-0 -z-20 h-full w-full scale-110 object-cover blur-md" />
      <div className="absolute inset-0 -z-10 bg-linear-to-br from-white/75 via-slate-100/70 to-blue-100/70" />

      {/* Thanh tiêu đề */}
      <div className="flex shrink-0 items-center justify-between border-b border-white/60 bg-white/50 px-5 py-2.5 backdrop-blur-xl">
        <div className="flex items-center gap-3">
          <span className="hidden gap-1.5 sm:flex"><i className="h-3 w-3 rounded-full bg-red-400" /><i className="h-3 w-3 rounded-full bg-amber-400" /><i className="h-3 w-3 rounded-full bg-emerald-400" /></span>
          <span className="text-sm font-bold text-slate-700">Thủ thư</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden text-sm font-medium text-slate-600 sm:block">{user.name}</span>
          <Avatar name={user.name} />
        </div>
      </div>

      <div className="flex min-h-0 flex-1 gap-5 p-5">
        {/* SIDEBAR */}
        <aside className="hidden w-72 shrink-0 flex-col rounded-3xl border border-white/70 bg-white/60 p-4 shadow-xl shadow-blue-950/5 backdrop-blur-xl md:flex">
          <h2 className="px-2 pb-3 pt-1 text-sm font-extrabold uppercase tracking-wide text-slate-700">Quản lý học liệu</h2>
          <nav className="space-y-2">
            {nav.map((n) => {
              const active = tab === n.id;
              return (
                <button
                  key={n.id}
                  id={`lib-nav-${n.id}`}
                  onClick={() => setTab(n.id)}
                  className={`flex w-full items-center gap-3 rounded-2xl px-4 py-3.5 text-left text-sm font-semibold transition duration-200 ${
                    active
                      ? "bg-linear-to-r from-blue-600 to-blue-500 text-white shadow-lg shadow-blue-600/30"
                      : "bg-white/80 text-slate-700 shadow-sm hover:-translate-y-0.5 hover:bg-white hover:shadow-md"
                  }`}
                >
                  <n.icon className="h-5 w-5 shrink-0" />
                  <span className="flex-1 leading-tight">{n.label}</span>
                  {n.count !== undefined && (
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${active ? "bg-white/25 text-white" : "bg-slate-100 text-slate-600"}`}>{n.count}</span>
                  )}
                </button>
              );
            })}
          </nav>
          <button onClick={logout} className="mt-auto flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-white hover:text-red-600">
            <LogOut className="h-5 w-5" /> Đăng xuất
          </button>
        </aside>

        {/* NỘI DUNG */}
        <main className="min-w-0 flex-1 overflow-y-auto pr-1">
          <div className="mb-4 flex gap-2 md:hidden">
            {nav.map((n) => (
              <button key={n.id} onClick={() => setTab(n.id)} className={`flex-1 rounded-xl px-2 py-2 text-xs font-semibold ${tab === n.id ? "bg-blue-600 text-white" : "bg-white/80 text-slate-700"}`}>
                {n.label}
              </button>
            ))}
          </div>

          {tab === "upload" && (
            <>
              <h2 className="mb-4 text-2xl font-extrabold text-slate-800">Tải lên</h2>
              <UploadWorkflow autoDemo={freshDemo} onPublish={handlePublish} notify={notify} />
            </>
          )}

          {tab === "pending" && (
            <>
              <h2 className="mb-4 text-2xl font-extrabold text-slate-800">Danh sách chờ duyệt</h2>
              {pending.length === 0 ? (
                <div className="grid place-items-center rounded-3xl border border-white/70 bg-white/80 py-20 text-center backdrop-blur-xl">
                  <CircleCheck className="h-12 w-12 text-emerald-500" />
                  <p className="mt-3 font-semibold text-slate-700">Không còn tài liệu nào chờ duyệt</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {pending.map((p) => (
                    <div key={p.id} className="flex flex-wrap items-center gap-4 rounded-2xl border border-white/70 bg-white/80 p-4 shadow-md backdrop-blur-xl animate-fade-up">
                      <span className="grid h-12 w-12 place-items-center rounded-xl bg-red-50 text-red-500"><FileText className="h-6 w-6" /></span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-slate-800">{p.title}</p>
                        <p className="text-xs text-slate-500">{p.author} • {p.size} • Tải lên bởi {p.uploader}</p>
                        <span className="mt-1 inline-block rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700">AI gợi ý: {CAT_NAME[p.major]}</span>
                      </div>
                      <div className="flex gap-2">
                        <button onClick={() => reject(p)} className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 py-2 text-sm font-semibold text-red-600 transition hover:bg-red-50">
                          <Trash2 className="h-4 w-4" /> Từ chối
                        </button>
                        <button onClick={() => approve(p)} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-sm font-semibold text-white shadow-md transition hover:bg-emerald-600">
                          <Check className="h-4 w-4" /> Duyệt nhanh
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {tab === "published" && (
            <>
              <h2 className="mb-4 text-2xl font-extrabold text-slate-800">Kho tài liệu đã xuất bản</h2>
              <div className="overflow-hidden rounded-3xl border border-white/70 bg-white/85 shadow-xl backdrop-blur-xl">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50/80 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Tài liệu</th>
                        <th className="px-4 py-3">Tác giả</th>
                        <th className="px-4 py-3">Chuyên ngành</th>
                        <th className="px-4 py-3">Năm</th>
                        <th className="px-4 py-3">Trạng thái</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {docs.map((d) => (
                        <tr key={d.id} className="transition hover:bg-blue-50/40">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <div className="h-12 w-9 shrink-0 overflow-hidden rounded ring-1 ring-black/5"><Cover doc={d} /></div>
                              <span className="font-semibold text-slate-800">{d.title}</span>
                              {d.isNew && <span className="rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-bold text-white">MỚI</span>}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-slate-600">{d.author}</td>
                          <td className="px-4 py-3 text-slate-600">{CAT_NAME[d.cat]}</td>
                          <td className="px-4 py-3 text-slate-600">{d.year}</td>
                          <td className="px-4 py-3"><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">Đã xuất bản</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}

/* ====================================================================
 *  MÀN HÌNH 3 - TRANG QUẢN TRỊ VIÊN
 * ==================================================================== */

function StatCard({ icon: Icon, title, sub, children, tone = "bg-blue-50 text-blue-700" }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition duration-300 hover:-translate-y-0.5 hover:shadow-lg">
      <div className="flex items-start gap-3">
        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${tone}`}>
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold leading-tight text-slate-800">{title}</p>
          <p className="text-xs text-slate-500">{sub}</p>
        </div>
      </div>
      <div className="mt-3">{children}</div>
    </div>
  );
}

function UserFormModal({ mode, target, users, onClose, onSubmit }) {
  const [f, setF] = useState({
    name: target?.name || "",
    email: target?.email || "",
    password: "",
    role: target?.role || "reader",
  });
  const [errors, setErrors] = useState({});
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));

  const titles = { add: "Thêm người dùng mới", edit: "Sửa thông tin người dùng", role: "Đổi phân quyền" };

  const submit = (e) => {
    e.preventDefault();
    const er = {};
    if (mode !== "role") {
      if (f.name.trim().length < 2) er.name = "Vui lòng nhập họ tên.";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) er.email = "Email không hợp lệ.";
      else if (users.some((u) => u.email.toLowerCase() === f.email.toLowerCase() && u.id !== target?.id)) er.email = "Email đã tồn tại.";
      if (mode === "add" && f.password.length < 6) er.password = "Mật khẩu tối thiểu 6 ký tự.";
    }
    setErrors(er);
    if (Object.keys(er).length) return;
    onSubmit(f);
  };

  return (
    <Modal title={titles[mode]} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {mode === "role" ? (
          <p className="rounded-xl bg-slate-50 px-3.5 py-3 text-sm text-slate-600">
            Người dùng: <b className="text-slate-800">{target.name}</b> ({target.email})
          </p>
        ) : (
          <>
            <Field label="Họ và tên" icon={User} error={errors.name}>
              <input value={f.name} onChange={set("name")} placeholder="Nguyễn Văn A" className={`${inputCls} pl-10`} />
            </Field>
            <Field label="Email" icon={Mail} error={errors.email}>
              <input value={f.email} onChange={set("email")} placeholder="ten@hanu.edu.vn" className={`${inputCls} pl-10`} />
            </Field>
            {mode === "add" && (
              <Field label="Mật khẩu" icon={Lock} error={errors.password}>
                <input type="text" value={f.password} onChange={set("password")} placeholder="Tối thiểu 6 ký tự" className={`${inputCls} pl-10`} />
              </Field>
            )}
          </>
        )}
        {mode !== "edit" && (
          <Field label="Vai trò">
            <select value={f.role} onChange={set("role")} className={inputCls}>
              {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
        )}
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50">Hủy</button>
          <button type="submit" className="rounded-xl bg-blue-800 px-5 py-2.5 text-sm font-semibold text-white shadow-md transition hover:bg-blue-900">
            {mode === "add" ? "Thêm người dùng" : "Lưu thay đổi"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function UsersPanel({ user, users, setUsers, search, setSearch, notify }) {
  const [roleF, setRoleF] = useState("all");
  const [statusF, setStatusF] = useState("all");
  const [sort, setSort] = useState({ key: "id", dir: "asc" });
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState(null); // { mode, target }
  const PAGE_SIZE = 5;

  const rows = useMemo(() => {
    const q = norm(search);
    let list = users.filter(
      (u) =>
        (roleF === "all" || u.role === roleF) &&
        (statusF === "all" || u.status === statusF) &&
        (!q || norm(`${u.id} ${u.name} ${u.email}`).includes(q)),
    );
    list = [...list].sort((a, b) => {
      const av = a[sort.key];
      const bv = b[sort.key];
      const r = typeof av === "number" ? av - bv : String(av).localeCompare(String(bv), "vi");
      return sort.dir === "asc" ? r : -r;
    });
    return list;
  }, [users, search, roleF, statusF, sort]);

  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const cur = Math.min(page, pages);
  const visible = rows.slice((cur - 1) * PAGE_SIZE, cur * PAGE_SIZE);

  const toggleSort = (key) => setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }));

  const toggleLock = (u) => {
    if (u.id === user.id) {
      notify("Bạn không thể khóa chính tài khoản đang đăng nhập.", "error");
      return;
    }
    const locking = u.status !== "locked";
    setUsers((prev) => prev.map((x) => (x.id === u.id ? { ...x, status: locking ? "locked" : "active" } : x)));
    notify(locking ? `Đã khóa tài khoản ${u.name}.` : `Đã mở khóa tài khoản ${u.name}.`);
  };

  const submitModal = (f) => {
    const { mode, target } = modal;
    if (mode === "add") {
      const id = Math.max(...users.map((u) => u.id)) + 1;
      setUsers((prev) => [...prev, { id, name: f.name.trim(), email: f.email.trim(), username: "", password: f.password, role: f.role, status: "active" }]);
      notify(`Đã thêm người dùng ${f.name.trim()}.`);
    } else if (mode === "edit") {
      setUsers((prev) => prev.map((u) => (u.id === target.id ? { ...u, name: f.name.trim(), email: f.email.trim() } : u)));
      notify("Đã cập nhật thông tin người dùng.");
    } else {
      setUsers((prev) => prev.map((u) => (u.id === target.id ? { ...u, role: f.role } : u)));
      notify(`Đã đổi vai trò của ${target.name} thành ${ROLE_LABEL[f.role]}.`);
    }
    setModal(null);
  };


  return (
    <section id="users" className="scroll-mt-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-slate-800">Quản lý người dùng</h2>
        <button
          id="btn-add-user"
          onClick={() => setModal({ mode: "add" })}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-800 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-800/25 transition hover:-translate-y-0.5 hover:bg-blue-900"
        >
          <Plus className="h-4 w-4" /> Thêm người dùng mới
        </button>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-3">
          <div className="relative w-full max-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search"
              className="h-9 w-full rounded-lg border border-slate-300 pl-9 pr-3 text-sm outline-none transition focus:border-blue-600 focus:ring-4 focus:ring-blue-100"
            />
          </div>
          <select value={roleF} onChange={(e) => { setRoleF(e.target.value); setPage(1); }} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm outline-none focus:border-blue-600">
            <option value="all">Filters: Mọi vai trò</option>
            {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select value={statusF} onChange={(e) => { setStatusF(e.target.value); setPage(1); }} className="ml-auto h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm outline-none focus:border-blue-600">
            <option value="all">All</option>
            <option value="active">Hoạt động</option>
            <option value="locked">Bị khóa</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
              <tr className="border-b border-slate-100">
                <SortHead k="id" sort={sort} onSort={toggleSort}>ID</SortHead>
                <SortHead k="name" sort={sort} onSort={toggleSort}>Họ tên</SortHead>
                <th className="px-4 py-3 font-semibold">Email</th>
                <SortHead k="role" sort={sort} onSort={toggleSort}>Vai trò</SortHead>
                <SortHead k="status" sort={sort} onSort={toggleSort}>Trạng thái</SortHead>
                <th className="px-4 py-3 font-semibold">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map((u) => (
                <tr key={u.id} className="transition hover:bg-blue-50/40">
                  <td className="px-4 py-3 font-medium text-slate-700">{u.id}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={u.name} size="h-8 w-8" />
                      <span className="font-medium text-slate-800">{u.name}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-600">{u.email}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${ROLE_STYLE[u.role]}`}>{ROLE_LABEL[u.role]}</span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${u.status === "active" ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-red-50 text-red-600 ring-red-200"}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${u.status === "active" ? "bg-emerald-500" : "bg-red-500"}`} />
                      {u.status === "active" ? "Hoạt động" : "Bị khóa"}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium">
                      <button onClick={() => setModal({ mode: "edit", target: u })} className="inline-flex items-center gap-1 text-blue-700 transition hover:underline">
                        <Pencil className="h-3.5 w-3.5" /> Sửa thông tin
                      </button>
                      <button onClick={() => setModal({ mode: "role", target: u })} className="inline-flex items-center gap-1 text-blue-700 transition hover:underline">
                        <ArrowLeftRight className="h-3.5 w-3.5" /> Đổi phân quyền
                      </button>
                      <button onClick={() => toggleLock(u)} className={`inline-flex items-center gap-1 transition hover:underline ${u.status === "locked" ? "text-emerald-600" : "text-red-600"}`}>
                        {u.status === "locked" ? <Unlock className="h-3.5 w-3.5" /> : <Ban className="h-3.5 w-3.5" />}
                        {u.status === "locked" ? "Mở khóa" : "Khóa tài khoản"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {visible.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">Không có người dùng phù hợp.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-4 py-3 text-xs text-slate-600">
          <span className="mr-2">Trang {cur} / {pages}</span>
          <button aria-label="Trang đầu" disabled={cur === 1} onClick={() => setPage(1)} className="grid h-7 w-7 place-items-center rounded-md border border-slate-200 transition hover:bg-slate-50 disabled:opacity-40"><ChevronsLeft className="h-4 w-4" /></button>
          <button aria-label="Trang trước" disabled={cur === 1} onClick={() => setPage(cur - 1)} className="grid h-7 w-7 place-items-center rounded-md border border-slate-200 transition hover:bg-slate-50 disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
          {Array.from({ length: pages }).map((_, i) => (
            <button key={i} onClick={() => setPage(i + 1)} className={`grid h-7 w-7 place-items-center rounded-md border text-xs font-semibold transition ${cur === i + 1 ? "border-blue-700 bg-blue-700 text-white" : "border-slate-200 hover:bg-slate-50"}`}>{i + 1}</button>
          ))}
          <button aria-label="Trang sau" disabled={cur === pages} onClick={() => setPage(cur + 1)} className="grid h-7 w-7 place-items-center rounded-md border border-slate-200 transition hover:bg-slate-50 disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
          <button aria-label="Trang cuối" disabled={cur === pages} onClick={() => setPage(pages)} className="grid h-7 w-7 place-items-center rounded-md border border-slate-200 transition hover:bg-slate-50 disabled:opacity-40"><ChevronsRight className="h-4 w-4" /></button>
        </div>
      </div>

      {modal && (
        <UserFormModal mode={modal.mode} target={modal.target} users={users} onClose={() => setModal(null)} onSubmit={submitModal} />
      )}
    </section>
  );
}

const curveAcc = (t) => 80 + 18 * Math.pow((t - 0.5) / 0.5, 0.8);
const curveManual = (t) => 22 * Math.pow((t - 0.5) / 0.5, 2.2);

function AiConfigPanel({ notify }) {
  const [host, setHost] = useState("localhost:8000");
  const [port, setPort] = useState("8000");
  const [index, setIndex] = useState("library_vectors");
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState(null);
  const [threshold, setThreshold] = useState(0.85);

  const testConnection = () => {
    setTesting(true);
    setResult(null);
    setTimeout(() => {
      const hostName = host.trim().split(":")[0].toLowerCase();
      const okHost = ["localhost", "127.0.0.1"].includes(hostName);
      if (!index.trim() || !port.trim() || !host.trim()) {
        setResult({ ok: false, text: "Vui lòng nhập đầy đủ Host, Port và Index Name." });
      } else if (okHost && port.trim() === "8000") {
        setResult({ ok: true, text: `Kết nối thành công - ${42 + Math.floor(Math.random() * 12)}ms - index “${index.trim()}” (154,320 vectors).` });
      } else {
        setResult({ ok: false, text: `Không thể kết nối tới ${hostName}:${port.trim()} (timeout).` });
      }
      setTesting(false);
    }, 1200);
  };

  const pts = (fn, scale) =>
    Array.from({ length: 11 })
      .map((_, i) => {
        const t = 0.5 + i * 0.05;
        return `${10 + i * 30},${82 - fn(t) * scale}`;
      })
      .join(" ");
  const accPts = pts(curveAcc, 0.82);
  const manPts = pts(curveManual, 0.82);
  const x = 10 + ((threshold - 0.5) / 0.5) * 300;
  const manual = Math.round(curveManual(threshold));
  const acc = curveAcc(threshold);

  return (
    <section id="ai-config" className="scroll-mt-4">
      <h2 className="mb-3 text-xl font-bold text-slate-800">Cấu hình AI</h2>
      <div className="grid gap-4 xl:grid-cols-[1fr_1.15fr]">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-800">
            <Database className="h-4 w-4 text-blue-700" /> Thông số kết nối Vector Database
          </h3>
          <div className="grid grid-cols-[1fr_110px] gap-3">
            <Field label="Host">
              <input id="vdb-host" value={host} onChange={(e) => setHost(e.target.value)} className={inputCls} />
            </Field>
            <Field label="Port">
              <input id="vdb-port" value={port} onChange={(e) => setPort(e.target.value.replace(/\D/g, ""))} className={inputCls} />
            </Field>
          </div>
          <div className="mt-3 flex items-end gap-3">
            <div className="flex-1">
              <Field label="Index Name">
                <input id="vdb-index" value={index} onChange={(e) => setIndex(e.target.value)} className={inputCls} />
              </Field>
            </div>
            <button
              id="btn-test-connection"
              onClick={testConnection}
              disabled={testing}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-blue-800 px-4 text-sm font-semibold text-white shadow-md transition hover:bg-blue-900 disabled:opacity-70"
            >
              {testing ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Wifi className="h-4 w-4" />} Test Connection
            </button>
          </div>
          <div className="mt-3 min-h-6 text-xs font-medium">
            {testing && <span className="inline-flex items-center gap-1.5 text-slate-500"><LoaderCircle className="h-3.5 w-3.5 animate-spin" /> Đang kiểm tra kết nối tới Vector DB...</span>}
            {result && (
              <span className={`inline-flex animate-pop items-center gap-1.5 ${result.ok ? "text-emerald-600" : "text-red-600"}`}>
                {result.ok ? <CircleCheck className="h-4 w-4" /> : <CircleX className="h-4 w-4" />} {result.text}
              </span>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-800">Ngưỡng độ chính xác (Confidence Threshold) của mô hình phân loại tài liệu</h3>
          <p className="mt-0.5 text-xs text-slate-500">Điểm tin cậy tối thiểu để AI tự động phân loại mà không cần thủ thư xác nhận.</p>
          <div className="mt-4 flex items-center gap-4">
            <input
              id="threshold-slider"
              type="range"
              min="0.5"
              max="1"
              step="0.01"
              value={threshold}
              onChange={(e) => setThreshold(parseFloat(e.target.value))}
              style={{ "--fill": `${((threshold - 0.5) / 0.5) * 100}%` }}
              className="range-blue w-full"
            />
            <span className="w-16 rounded-lg border border-slate-300 py-1.5 text-center text-sm font-bold text-slate-800">{threshold.toFixed(2)}</span>
          </div>

          <svg viewBox="0 0 320 90" className="mt-3 w-full">
            <polygon points={`10,82 ${accPts} 310,82`} fill="#dbeafe" opacity="0.55" />
            <polyline points={accPts} fill="none" stroke="#1d4ed8" strokeWidth="2" strokeLinejoin="round" />
            <polyline points={manPts} fill="none" stroke="#f59e0b" strokeWidth="2" strokeLinejoin="round" strokeDasharray="4 3" />
            <line x1={x} x2={x} y1="4" y2="82" stroke="#64748b" strokeDasharray="3 3" />
            <circle cx={x} cy={82 - acc * 0.82} r="4.5" fill="#1d4ed8" stroke="#fff" strokeWidth="2" />
            <circle cx={x} cy={82 - Math.max(manual, 0) * 0.82} r="4.5" fill="#f59e0b" stroke="#fff" strokeWidth="2" />
          </svg>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5"><i className="h-0.5 w-4 bg-blue-700" /> Độ chính xác dự kiến ~{acc.toFixed(1)}%</span>
            <span className="inline-flex items-center gap-1.5"><i className="h-0.5 w-4 border-t-2 border-dashed border-amber-500" /> Cần xác nhận thủ công</span>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-600">
              <TriangleAlert className="h-4 w-4" /> {Math.max(manual, 0)}% requires manual confirmation
            </p>
            <button
              id="btn-save-config"
              onClick={() => notify(`Đã lưu cấu hình: ngưỡng ${threshold.toFixed(2)}, index “${index}”.`)}
              className="rounded-xl bg-blue-800 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-800/25 transition hover:-translate-y-0.5 hover:bg-blue-900"
            >
              Save Configuration
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

function DocsPanel({ docs, search }) {
  const q = norm(search);
  const list = docs.filter((d) => !q || norm(`${d.title} ${d.author}`).includes(q));
  return (
    <section>
      <h2 className="mb-3 text-xl font-bold text-slate-800">Tài liệu <span className="text-sm font-medium text-slate-500">({list.length})</span></h2>
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
            <tr className="border-b border-slate-100">
              <th className="px-4 py-3 font-semibold">ID</th>
              <th className="px-4 py-3 font-semibold">Tiêu đề</th>
              <th className="px-4 py-3 font-semibold">Tác giả</th>
              <th className="px-4 py-3 font-semibold">Chuyên ngành</th>
              <th className="px-4 py-3 font-semibold">Năm</th>
              <th className="px-4 py-3 font-semibold">Đánh giá</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {list.map((d) => (
              <tr key={d.id} className="hover:bg-blue-50/40">
                <td className="px-4 py-3 text-slate-500">#{String(d.id).slice(-4)}</td>
                <td className="px-4 py-3 font-medium text-slate-800">{d.title}</td>
                <td className="px-4 py-3 text-slate-600">{d.author}</td>
                <td className="px-4 py-3 text-slate-600">{CAT_NAME[d.cat]}</td>
                <td className="px-4 py-3 text-slate-600">{d.year}</td>
                <td className="px-4 py-3"><Stars value={d.rating} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function ReportsPanel() {
  const days = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
  const semantic = [3200, 3650, 3900, 4200, 4560, 2100, 1800];
  const keyword = [2400, 2500, 2700, 2650, 2900, 1500, 1200];
  const max = 5000;
  return (
    <section>
      <h2 className="mb-3 text-xl font-bold text-slate-800">Báo cáo lượt tra cứu 7 ngày gần nhất</h2>
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex gap-4 text-xs font-medium text-slate-600">
          <span className="inline-flex items-center gap-1.5"><i className="h-3 w-3 rounded bg-blue-700" /> Tìm kiếm ngữ nghĩa</span>
          <span className="inline-flex items-center gap-1.5"><i className="h-3 w-3 rounded bg-sky-300" /> Tìm theo từ khóa</span>
        </div>
        <div className="flex h-64 items-end gap-4 border-b border-slate-200 px-2">
          {days.map((d, i) => (
            <div key={d} className="flex flex-1 flex-col items-center gap-2">
              <div className="flex h-56 w-full items-end justify-center gap-1.5">
                <div title={`${semantic[i]}`} className="w-1/3 rounded-t-md bg-linear-to-t from-blue-800 to-blue-500 transition-all hover:brightness-110" style={{ height: `${(semantic[i] / max) * 100}%` }} />
                <div title={`${keyword[i]}`} className="w-1/3 rounded-t-md bg-sky-300 transition-all hover:brightness-110" style={{ height: `${(keyword[i] / max) * 100}%` }} />
              </div>
              <span className="pb-1 text-xs font-medium text-slate-500">{d}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function AdminPage({ user, users, setUsers, docs, logout, notify }) {
  const [tab, setTab] = useState("overview");
  const [search, setSearch] = useState("");
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(t);
  }, []);

  const menu = [
    { id: "overview", label: "Tổng quan", icon: LayoutDashboard },
    { id: "docs", label: "Tài liệu", icon: Files },
    { id: "users", label: "Người dùng", icon: Users },
    { id: "ai", label: "Cấu hình AI", icon: Settings },
    { id: "reports", label: "Báo cáo", icon: ChartColumn },
  ];

  const dateText = now.toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

  return (
    <div className="flex h-[calc(100vh-2.5rem)] bg-slate-50">
      {/* SIDEBAR */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-200 bg-white md:flex">
        <div className="flex items-center gap-3 px-4 py-5">
          <span className="grid h-10 w-10 place-items-center rounded-lg bg-blue-800 text-sm font-extrabold text-white shadow-md shadow-blue-800/30">AI</span>
          <div className="leading-tight">
            <p className="text-sm font-bold text-slate-800">Hệ thống Thư viện số AI</p>
            <p className="text-xs text-slate-500">Admin Panel</p>
          </div>
        </div>
        <nav className="flex-1 space-y-1 px-3 py-2">
          {menu.map((m) => (
            <button
              key={m.id}
              id={`admin-nav-${m.id}`}
              onClick={() => setTab(m.id)}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                tab === m.id ? "bg-blue-50 text-blue-800" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <m.icon className="h-[18px] w-[18px]" /> {m.label}
            </button>
          ))}
        </nav>
        <div className="border-t border-slate-200 p-3">
          <button id="admin-logout" onClick={logout} className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-red-50 hover:text-red-600">
            <LogOut className="h-[18px] w-[18px]" /> Đăng xuất
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* HEADER */}
        <header className="flex shrink-0 items-center gap-4 border-b border-slate-200 bg-white px-5 py-3">
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search..."
              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm outline-none transition focus:border-blue-600 focus:bg-white focus:ring-4 focus:ring-blue-100"
            />
          </div>
          <div className="ml-auto flex items-center gap-4">
            <span className="hidden text-xs font-medium text-slate-500 lg:block">{dateText}</span>
            <button aria-label="Tin nhắn" className="relative rounded-lg p-2 text-slate-500 transition hover:bg-slate-100"><MessageSquare className="h-5 w-5" /></button>
            <button aria-label="Thông báo" onClick={() => notify("Bạn không có thông báo mới.")} className="relative rounded-lg p-2 text-slate-500 transition hover:bg-slate-100">
              <Bell className="h-5 w-5" />
              <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-white" />
            </button>
            <div className="flex items-center gap-2.5 rounded-full border border-slate-200 py-1 pl-1 pr-3">
              <Avatar name={user.name} />
              <span className="text-sm font-semibold text-slate-700">{user.name} - Admin</span>
              <ChevronDown className="h-4 w-4 text-slate-400" />
            </div>
          </div>
        </header>

        {/* Menu rút gọn trên mobile */}
        <div className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-white px-3 py-2 md:hidden">
          {menu.map((m) => (
            <button key={m.id} onClick={() => setTab(m.id)} className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold ${tab === m.id ? "bg-blue-50 text-blue-800" : "text-slate-600"}`}>{m.label}</button>
          ))}
          <button onClick={logout} className="whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold text-red-600">Đăng xuất</button>
        </div>

        <main className="flex-1 space-y-6 overflow-y-auto p-5">
          {tab === "overview" && (
            <>
              <h1 className="text-2xl font-extrabold text-slate-900">Tổng quan</h1>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard icon={FileText} title="Tổng số tài liệu trong kho" sub="Total Documents">
                  <p className="text-3xl font-extrabold tracking-tight text-slate-900">154,320</p>
                  <p className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-emerald-600"><ArrowUp className="h-3 w-3" /> 14,320 (+1.77%)</p>
                </StatCard>
                <StatCard icon={Users} title="Tổng số người dùng" sub="Total Users">
                  <p className="text-3xl font-extrabold tracking-tight text-slate-900">12,875</p>
                  <p className="mt-1 text-xs text-slate-500">{users.length} tài khoản trong bảng quản lý</p>
                </StatCard>
                <StatCard icon={Sparkles} title="Số lượt tra cứu ngữ nghĩa trong ngày" sub="Semantic Searches/Day" tone="bg-violet-50 text-violet-700">
                  <p className="text-3xl font-extrabold tracking-tight text-slate-900">4,560</p>
                  <p className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-emerald-600"><Zap className="h-3 w-3" /> Cao điểm 09:00 - 11:00</p>
                </StatCard>
                <StatCard icon={Cpu} title="Hiệu năng và trạng thái hoạt động của AI Pipeline" sub="AI Pipeline Performance & Status" tone="bg-emerald-50 text-emerald-700">
                  <p className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-600">
                    <span className="relative flex h-2.5 w-2.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" /><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" /></span>
                    Hoạt động
                  </p>
                  <div className="mt-1.5 flex gap-6">
                    <div><p className="text-xl font-extrabold text-slate-900">99.8%</p><p className="text-[11px] text-slate-500">Success Rate</p></div>
                    <div><p className="text-xl font-extrabold text-slate-900">120ms</p><p className="text-[11px] text-slate-500">Latency</p></div>
                  </div>
                </StatCard>
              </div>
              <UsersPanel user={user} users={users} setUsers={setUsers} search={search} setSearch={setSearch} notify={notify} />
              <AiConfigPanel notify={notify} />
            </>
          )}
          {tab === "users" && (
            <>
              <h1 className="text-2xl font-extrabold text-slate-900">Người dùng</h1>
              <UsersPanel user={user} users={users} setUsers={setUsers} search={search} setSearch={setSearch} notify={notify} />
            </>
          )}
          {tab === "ai" && (
            <>
              <h1 className="text-2xl font-extrabold text-slate-900">Cấu hình hệ thống AI</h1>
              <AiConfigPanel notify={notify} />
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-800"><Activity className="h-4 w-4 text-blue-700" /> Trạng thái các bước pipeline</h3>
                <div className="grid gap-3 sm:grid-cols-3">
                  {PROCESS_STEPS.map((s, i) => (
                    <div key={s.label} className="flex items-center gap-3 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
                      <s.icon className="h-5 w-5" />
                      <span className="flex-1 leading-tight">{["OCR", "Metadata", "Phân loại"][i]}</span>
                      <CircleCheck className="h-4 w-4 text-emerald-600" />
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
          {tab === "docs" && (
            <>
              <h1 className="text-2xl font-extrabold text-slate-900">Quản lý tài liệu</h1>
              <DocsPanel docs={docs} search={search} />
            </>
          )}
          {tab === "reports" && (
            <>
              <h1 className="text-2xl font-extrabold text-slate-900">Báo cáo</h1>
              <ReportsPanel />
            </>
          )}
        </main>
      </div>
    </div>
  );
}

/* ====================================================================
 *  ỨNG DỤNG GỐC - ĐIỀU HƯỚNG BẰNG STATE & XÁC THỰC
 * ==================================================================== */

export default function App() {
  const [page, setPage] = useState("home"); // home | login | register | librarian | admin
  const [users, setUsers] = useState(loadUsers);
  const [user, setUser] = useState(null); // { id, name, email, role }
  const [notice, setNotice] = useState(null);
  const [prefill, setPrefill] = useState("");
  const [toast, setToast] = useState(null);
  const [extraDocs, setExtraDocs] = useState([]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(users));
    } catch {
      /* bỏ qua */
    }
  }, [users]);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 3400);
    return () => clearTimeout(t);
  }, [toast]);

  const notify = useCallback((text, type = "success") => setToast({ text, type, id: Date.now() }), []);

  const allDocs = useMemo(() => [...extraDocs, ...DOCS], [extraDocs]);

  const canAccess = (p, u = user) => {
    if (p === "admin") return u?.role === "admin";
    if (p === "librarian") return u?.role === "librarian" || u?.role === "admin";
    return true;
  };

  const go = (p, n = null) => {
    if (!canAccess(p)) {
      setNotice({
        type: "warn",
        text: p === "admin"
          ? "Trang Quản trị chỉ dành cho tài khoản Quản trị viên. Vui lòng đăng nhập để tiếp tục."
          : "Trang Thủ thư chỉ dành cho Thủ thư hoặc Quản trị viên. Vui lòng đăng nhập để tiếp tục.",
      });
      setPage("login");
    } else {
      setNotice(n);
      setPage(p);
    }
    window.scrollTo({ top: 0 });
  };

  const login = (identifier, password) => {
    const id = identifier.trim().toLowerCase();
    const found = users.find((u) => u.email.toLowerCase() === id || (u.username && u.username.toLowerCase() === id));
    if (!found || found.password !== password) return { ok: false, error: "Email/tên đăng nhập hoặc mật khẩu không đúng." };
    if (found.status === "locked") return { ok: false, error: "Tài khoản đã bị khóa. Vui lòng liên hệ Quản trị viên." };
    setUser({ id: found.id, name: found.name, email: found.email, role: found.role });
    setNotice(null);
    setPrefill("");
    setPage(found.role === "admin" ? "admin" : found.role === "librarian" ? "librarian" : "home");
    window.scrollTo({ top: 0 });
    notify(`Đăng nhập thành công. Xin chào, ${found.name}!`);
    return { ok: true };
  };

  const logout = () => {
    setUser(null);
    setNotice(null);
    setPage("home");
    notify("Bạn đã đăng xuất.");
  };

  const register = ({ name, email, password }) => {
    if (users.some((u) => u.email.toLowerCase() === email.toLowerCase())) return { ok: false, error: "Email này đã được đăng ký." };
    const id = Math.max(...users.map((u) => u.id)) + 1;
    setUsers((prev) => [...prev, { id, name, email, username: "", password, role: "reader", status: "active" }]);
    setPrefill(email);
    setNotice({ type: "success", text: "Đăng ký thành công! Hãy đăng nhập để tiếp tục." });
    setPage("login");
    return { ok: true };
  };

  const publishDoc = ({ title, author, summary, major }) => {
    const words = norm(title).split(/\s+/).filter((w) => w.length > 2);
    setExtraDocs((prev) => [
      {
        id: Date.now(),
        title,
        short: title.split(/\s+/).slice(0, 3).join(" ").toUpperCase(),
        author,
        year: new Date().getFullYear(),
        rating: 0,
        reviews: 0,
        cat: major,
        kind: "pdf",
        cover: "",
        tags: [...words, (CAT_NAME[major] || "").toLowerCase()],
        summary: summary || "Tài liệu mới được xuất bản.",
        isNew: true,
      },
      ...prev,
    ]);
  };

  const effective = canAccess(page) ? page : "login";

  const tabs = [
    { id: "reader", label: "Trang Độc giả", target: "home", active: ["home", "login", "register"].includes(effective), icon: GraduationCap },
    { id: "librarian", label: "Trang Thủ thư", target: "librarian", active: effective === "librarian", icon: BookOpen, locked: !canAccess("librarian") },
    { id: "admin", label: "Trang Quản trị viên", target: "admin", active: effective === "admin", icon: ShieldCheck, locked: !canAccess("admin") },
  ];

  return (
    <div className="min-h-screen font-sans text-slate-900">
      {/* NAVIGATION / SWITCHER */}
      <div className="sticky top-0 z-50 flex h-10 items-center justify-between gap-3 bg-slate-900 px-3 text-xs text-slate-300 shadow-lg">
        <span className="hidden items-center gap-1.5 font-semibold sm:flex">
          <Sparkles className="h-3.5 w-3.5 text-sky-400" /> Thư viện số AI
        </span>
        <div className="mx-auto flex items-center gap-1 rounded-full bg-slate-800 p-0.5 sm:mx-0">
          {tabs.map((t) => (
            <button
              key={t.id}
              id={`switch-${t.id}`}
              onClick={() => go(t.target)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold transition ${
                t.active ? "bg-blue-600 text-white shadow" : "text-slate-300 hover:bg-slate-700 hover:text-white"
              }`}
            >
              <t.icon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t.label}</span>
              <span className="sm:hidden">{t.label.replace("Trang ", "")}</span>
              {t.locked && <Lock className="h-3 w-3 opacity-70" />}
            </button>
          ))}
        </div>
        <div className="hidden items-center gap-2 sm:flex">
          {user ? (
            <>
              <span className="text-slate-400">Đang đăng nhập:</span>
              <b className="font-semibold text-white">{user.name}</b>
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ${ROLE_STYLE[user.role]}`}>{ROLE_LABEL[user.role]}</span>
              <button onClick={logout} className="ml-1 inline-flex items-center gap-1 rounded-full bg-slate-800 px-2.5 py-1 font-semibold text-slate-200 transition hover:bg-red-600 hover:text-white">
                <LogOut className="h-3 w-3" /> Đăng xuất
              </button>
            </>
          ) : (
            <span className="text-slate-400">Chưa đăng nhập</span>
          )}
        </div>
      </div>

      {effective === "home" && <HomePage user={user} docs={allDocs} go={go} logout={logout} notify={notify} />}
      {effective === "login" && <LoginPage key={prefill} go={go} onLogin={login} notice={notice} prefill={prefill} />}
      {effective === "register" && <RegisterPage go={go} onRegister={register} />}
      {effective === "librarian" && <LibrarianPage user={user} docs={allDocs} onPublish={publishDoc} logout={logout} notify={notify} />}
      {effective === "admin" && <AdminPage user={user} users={users} setUsers={setUsers} docs={allDocs} logout={logout} notify={notify} />}

      <Toast toast={toast} />
    </div>
  );
}