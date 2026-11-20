import { useState } from "react";
import { BookCopy, ChartColumn, ClipboardCheck, ScanText, Settings, Users } from "lucide-react";
import Header from "./components/Header";
import PdfViewerModal from "./components/PdfViewerModal";
import RoleSwitcherBar from "./components/RoleSwitcherBar";
import Sidebar from "./components/Sidebar";
import Toasts from "./components/Toasts";
import LibraryProvider from "./context/LibraryProvider";
import { useLibrary } from "./context/libraryContext";
import AdminDashboard from "./pages/admin/AdminDashboard";
import AiCatalogPage from "./pages/librarian/AiCatalogPage";
import CirculationPage from "./pages/librarian/CirculationPage";
import CatalogPage from "./pages/reader/CatalogPage";
import HomePage from "./pages/reader/HomePage";
import MyLibraryPage from "./pages/reader/MyLibraryPage";

function ReaderPortal() {
  const [page, setPage] = useState("home");
  const [category, setCategory] = useState(null);
  const [reading, setReading] = useState(null);

  const openCatalog = (cat) => {
    setCategory(cat);
    setPage("catalog");
  };

  return (
    <>
      <Header page={page} onNavigate={(p) => (p === "catalog" ? openCatalog(null) : setPage(p))} />
      <main>
        {page === "home" && <HomePage onOpenCatalog={openCatalog} onRead={setReading} />}
        {/* key buộc CatalogPage khởi tạo lại bộ lọc khi chọn chuyên ngành mới */}
        {page === "catalog" && <CatalogPage key={category || "all"} initialCategory={category} onRead={setReading} />}
        {page === "my" && <MyLibraryPage onRead={setReading} />}
      </main>
      {reading && <PdfViewerModal book={reading} onClose={() => setReading(null)} />}
    </>
  );
}

function LibrarianWorkspace() {
  const { borrows, reservations } = useLibrary();
  const [page, setPage] = useState("catalog");
  const items = [
    { id: "catalog", label: "Biên mục AI", icon: ScanText },
    {
      id: "circulation",
      label: "Mượn – Trả & Thu phạt",
      icon: ClipboardCheck,
      badge: borrows.filter((b) => b.status === "OVERDUE").length + reservations.filter((r) => r.status === "ACTIVE").length,
    },
  ];
  return (
    <div className="flex">
      <Sidebar title="Phân hệ Thủ thư" items={items} active={page} onSelect={setPage} />
      <main className="min-w-0 flex-1">
        {page === "catalog" && <AiCatalogPage />}
        {page === "circulation" && <CirculationPage />}
      </main>
    </div>
  );
}

function AdminWorkspace() {
  const { borrows } = useLibrary();
  const [section, setSection] = useState("overview");
  const items = [
    { id: "overview", label: "Tổng quan", icon: ChartColumn, badge: borrows.filter((b) => b.status === "OVERDUE").length },
    { id: "users", label: "Người dùng (RBAC)", icon: Users },
    { id: "shelves", label: "Kệ sách", icon: BookCopy },
    { id: "config", label: "Cấu hình tham số", icon: Settings },
  ];
  return (
    <div className="flex">
      <Sidebar title="Trang Quản trị" items={items} active={section} onSelect={setSection} />
      <main className="min-w-0 flex-1">
        <AdminDashboard section={section} />
      </main>
    </div>
  );
}

function Shell() {
  const { currentUser } = useLibrary();
  return (
    <div className="min-h-screen bg-slate-50">
      <RoleSwitcherBar />
      {/* key theo người dùng: đổi tài khoản sẽ đặt lại trạng thái điều hướng */}
      {currentUser.role === "reader" && <ReaderPortal key={currentUser.id} />}
      {currentUser.role === "librarian" && <LibrarianWorkspace key={currentUser.id} />}
      {currentUser.role === "admin" && <AdminWorkspace key={currentUser.id} />}
      <Toasts />
    </div>
  );
}

export default function App() {
  return (
    <LibraryProvider>
      <Shell />
    </LibraryProvider>
  );
}
