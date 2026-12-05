import { useEffect, useState } from "react";
import { BookCopy, BookMarked, BriefcaseBusiness, ChartColumn, CheckCircle2, ClipboardCheck, QrCode, ScanText, ScrollText, Search, Settings, TriangleAlert, Users } from "lucide-react";
import Header from "./components/Header";
import PdfViewerModal from "./components/PdfViewerModal";
import Sidebar from "./components/Sidebar";
import Toasts from "./components/Toasts";
import { Modal } from "./components/ui";
import AuthProvider from "./context/AuthProvider";
import { useAuth } from "./context/authContext";
import LibraryProvider from "./context/LibraryProvider";
import { useLibrary } from "./context/libraryContext";
import AuthPage from "./pages/AuthPage";
import FirstLoginPasswordPage from "./components/FirstLoginPasswordPage";
import AdminDashboard from "./pages/admin/AdminDashboard";
import AiCatalogPage from "./pages/librarian/AiCatalogPage";
import BooksManagePage from "./pages/librarian/BooksManagePage";
import CirculationPage from "./pages/librarian/CirculationPage";
import OperationsPage from "./pages/librarian/OperationsPage";
import CatalogPage from "./pages/reader/CatalogPage";
import HomePage from "./pages/reader/HomePage";
import MyLibraryPage from "./pages/reader/MyLibraryPage";
import { api, warmupServer } from "./services/api";

function ReaderPortal() {
  const [page, setPage] = useState("home");
  const [homeKey, setHomeKey] = useState(0);
  const [category, setCategory] = useState(null);
  const [reading, setReading] = useState(null);

  const openCatalog = (cat) => {
    setCategory(cat);
    setPage("catalog");
  };

  const navigate = (p) => {
    if (p === "home") {
      setPage("home");
      setHomeKey((k) => k + 1);
    } else if (p === "catalog") {
      openCatalog(null);
    } else {
      setPage(p);
    }
  };

  return (
    <>
      <Header page={page} onNavigate={navigate} />
      <main>
        {page === "home" && <HomePage key={homeKey} onOpenCatalog={openCatalog} onRead={setReading} />}
        {page === "catalog" && <CatalogPage key={category || "all"} initialCategory={category} onRead={setReading} />}
        {page === "my" && <MyLibraryPage onRead={setReading} />}
      </main>
      {reading && <PdfViewerModal book={reading} onClose={() => setReading(null)} />}
    </>
  );
}

function LibrarianWorkspace() {
  const { borrows, reservations } = useLibrary();
  const [page, setPage] = useState("circulation");
  const [reading, setReading] = useState(null);
  const items = [
    {
      id: "circulation",
      label: "Mượn – Trả & Thu phạt",
      icon: ClipboardCheck,
      badge: borrows.filter((b) => b.status === "OVERDUE").length + reservations.length,
    },
    { id: "catalog", label: "Biên mục AI", icon: ScanText },
    { id: "books", label: "Quản lý sách", icon: BookMarked },
    { id: "operations", label: "Kho, Kiểm kê & Ra trường", icon: BriefcaseBusiness },
    { id: "search", label: "Tra cứu ngữ nghĩa AI", icon: Search },
  ];
  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      <Sidebar title="Phân hệ Thủ thư" items={items} active={page} onSelect={setPage} />
      <main className="min-w-0 flex-1">
        {page === "circulation" && <CirculationPage />}
        {page === "catalog" && <AiCatalogPage />}
        {page === "books" && <BooksManagePage onRead={setReading} />}
        {page === "operations" && <OperationsPage />}
        {page === "search" && <HomePage onRead={setReading} />}
      </main>
      {reading && <PdfViewerModal book={reading} onClose={() => setReading(null)} />}
    </div>
  );
}

function AdminWorkspace() {
  const { borrows } = useLibrary();
  const [section, setSection] = useState("overview");
  const [reading, setReading] = useState(null);
  const items = [
    { id: "overview", label: "Tổng quan", icon: ChartColumn, badge: borrows.filter((b) => b.status === "OVERDUE").length },
    { id: "users", label: "Người dùng (RBAC)", icon: Users },
    { id: "shelves", label: "Danh mục & Kệ sách", icon: BookCopy },
    { id: "operations", label: "Kho, Kiểm kê & Ra trường", icon: BriefcaseBusiness },
    { id: "config", label: "Cấu hình & Lễ/Tết", icon: Settings },
    { id: "logs", label: "Nhật ký hệ thống", icon: ScrollText },
    { id: "search", label: "Tra cứu ngữ nghĩa AI", icon: Search },
  ];
  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      <Sidebar title="Trang Quản trị" items={items} active={section} onSelect={setSection} />
      <main className="min-w-0 flex-1">
        {section === "search" ? <HomePage onRead={setReading} /> : section === "operations" ? <OperationsPage /> : <AdminDashboard section={section} />}
      </main>
      {reading && <PdfViewerModal book={reading} onClose={() => setReading(null)} />}
    </div>
  );
}

function Workspace() {
  const { currentUser, actions } = useLibrary();
  const [qrResult, setQrResult] = useState(null);

  useEffect(() => {
    const code = sessionStorage.getItem("pending_qr_space");
    if (!code) return;
    sessionStorage.removeItem("pending_qr_space");
    api
      .post("/operations/spaces/qr-checkin", { spaceCode: code, minutes: 90 })
      .then((res) => {
        setQrResult({ ok: true, code, message: res.message, mustReturnEarly: res.mustReturnEarly });
        actions.refresh();
      })
      .catch((err) => {
        setQrResult({ ok: false, code, message: err.message || "Không thể Check-in mã QR này." });
      });
  }, [actions]);

  return (
    <div className="min-h-screen bg-[#faf7f7]">
      {currentUser.role === "reader" && <ReaderPortal />}
      {currentUser.role === "librarian" && <LibrarianWorkspace />}
      {currentUser.role === "admin" && <AdminWorkspace />}
      {qrResult && (
        <Modal title={`Check-in mã QR tại chỗ — ${qrResult.code}`} onClose={() => setQrResult(null)}>
          <div className="space-y-4">
            <div className={`flex items-start gap-3 rounded-xl p-4 text-sm ${qrResult.ok ? (qrResult.mustReturnEarly ? "bg-amber-50 text-amber-900 ring-1 ring-amber-200" : "bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200") : "bg-rose-50 text-rose-900 ring-1 ring-rose-200"}`}>
              {qrResult.ok ? <CheckCircle2 size={22} className="mt-0.5 shrink-0" /> : <TriangleAlert size={22} className="mt-0.5 shrink-0" />}
              <div>
                <p className="font-bold">{qrResult.ok ? "Check-in vị trí thành công!" : "Không thể Check-in vị trí này"}</p>
                <p className="mt-1 leading-relaxed">{qrResult.message}</p>
              </div>
            </div>
            <button onClick={() => setQrResult(null)} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-red-700 py-2.5 text-sm font-semibold text-white hover:bg-red-800">
              <QrCode size={16} /> Đóng thông báo
            </button>
          </div>
        </Modal>
      )}
      <Toasts />
    </div>
  );
}

function Gate() {
  const { user, loading } = useAuth();
  if (loading) {
    return <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm font-medium text-slate-500">Đang kiểm tra phiên đăng nhập…</div>;
  }
  if (!user) return <AuthPage />;
  if (user.mustChangePassword) return <FirstLoginPasswordPage />;
  return (
    <LibraryProvider key={user.id}>
      <Workspace />
    </LibraryProvider>
  );
}

export default function App() {
  // Giữ kết nối ấm với Render Free khi người dùng đang mở trang (ping mỗi 9 phút) + bắt mã QR ?qr_space=PC-01
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const qr = params.get("qr_space");
    if (qr) {
      sessionStorage.setItem("pending_qr_space", qr.trim().toUpperCase());
      params.delete("qr_space");
      const cleanUrl = window.location.pathname + (params.toString() ? `?${params.toString()}` : "");
      window.history.replaceState({}, "", cleanUrl);
    }
    warmupServer();
    const id = setInterval(warmupServer, 9 * 60 * 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <AuthProvider>
      <Gate />
    </AuthProvider>
  );
}
