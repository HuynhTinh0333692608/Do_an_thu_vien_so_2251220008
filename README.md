# Do_an_thu_vien_so_2251220008

Bản demo **Hệ thống Quản lý Thư viện Số & Truyền thống tích hợp AI** (Hanoi University).

## Kiến trúc (4 tầng)
1. **Giao diện** – ReactJS + Vite + Tailwind CSS (3 không gian: Độc giả, Thủ thư, Admin)
2. **Nghiệp vụ** – Python backend (Auth/RBAC, Lưu thông & Giữ chỗ, Thư viện số, Scheduler)
3. **AI Pipeline** – OCR, trích xuất metadata, tìm kiếm ngữ nghĩa (Embedding + Cosine)
4. **Dữ liệu** – MySQL, ChromaDB, File Storage

> Hiện tại repo chứa **bản demo Frontend** (dữ liệu giả lập trong trình duyệt, chưa nối Backend).

## Chạy demo
```bash
cd frontend
npm install
npm run dev
```
Mở http://localhost:5173 — dùng thanh trên cùng để chuyển nhanh giữa 3 vai trò (Độc giả / Thủ thư / Admin).

## Cấu trúc `frontend/src/`
```
components/  RoleSwitcherBar, Header, Sidebar, BookCard, PdfViewerModal, Toasts, ui
context/     LibraryProvider (nghiệp vụ giả lập: giữ chỗ, mượn/trả, phạt, scheduler)
data/        mockData.js
pages/       reader/ · librarian/ · admin/
utils/       helpers, search, styles
```
