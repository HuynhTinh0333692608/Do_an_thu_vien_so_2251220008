# Hệ thống Quản lý Thư viện Số & Truyền thống tích hợp AI

Ứng dụng quản lý thư viện đầy đủ gồm **Backend (FastAPI + SQLAlchemy + MySQL)** và **Frontend (React + Vite + Tailwind CSS)**, sử dụng cơ sở dữ liệu MySQL `thuvienso`.

## Kiến trúc 4 tầng
1. **Tầng Giao diện (`frontend/`)**: ReactJS + Vite + Tailwind CSS — Đăng nhập / Đăng ký (JWT), 3 không gian theo vai trò: Cổng Độc giả, Phân hệ Thủ thư, Trang Quản trị Admin.
2. **Tầng Nghiệp vụ (`backend/app/routers/`, `backend/app/services/`)**: Auth & RBAC (bcrypt + JWT), Lưu thông & Giữ chỗ (Database Transaction Lock `SELECT ... FOR UPDATE`), Thư viện số (cấp phát luồng PDF kèm Dynamic Watermark), Scheduler nền tự động giải phóng giữ chỗ quá hạn & đánh dấu Overdue.
3. **Tầng AI Pipeline (`backend/app/services/ai_extract.py`, `search.py`)**: Trích xuất văn bản PDF/Word/Ảnh (PyMuPDF, python-docx, Tesseract OCR), gợi ý metadata & chuyên ngành, tìm kiếm ngữ nghĩa (TF-IDF + Cosine Similarity).
4. **Tầng Dữ liệu**: MySQL (schema `thuvienso`) và lưu trữ tệp tại `backend/storage/`.

## Cài đặt & chạy hệ thống

### 1. Cấu hình MySQL
Đảm bảo MySQL Server đang chạy và đã có schema `thuvienso` trong MySQL Workbench.
Sao chép `backend/.env.example` thành `backend/.env` và điền thông tin kết nối MySQL (đặc biệt là `DB_PASSWORD`).

### 2. Chạy Backend (FastAPI)
```powershell
cd backend
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```
Khi khởi động lần đầu, hệ thống tự động tạo toàn bộ bảng trong schema `thuvienso` và tạo tài khoản Admin mặc định theo cấu hình trong `backend/.env` (mặc định: `admin@thuvien.local` / `Admin@123`).

### 3. Chạy Frontend (React + Vite)
Mở terminal thứ hai:
```powershell
cd frontend
npm install
npm run dev
```
Truy cập `http://localhost:5173`.
