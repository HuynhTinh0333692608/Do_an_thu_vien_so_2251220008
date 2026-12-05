"""Kiểm thử toàn bộ luồng nghiệp vụ bằng SQLite tạm (không đụng tới MySQL thật).

Chạy:  .venv\\Scripts\\python.exe tests\\smoke_test.py
"""
import os
import sys
import tempfile
from datetime import timedelta
from pathlib import Path

tmp = tempfile.mkdtemp()
os.environ["DATABASE_URL"] = f"sqlite:///{Path(tmp, 'test.db').as_posix()}"
os.environ["STORAGE_DIR"] = str(Path(tmp, "storage"))
os.environ["SCHEDULER_INTERVAL_SECONDS"] = "3600"
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pymupdf as fitz  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.database import SessionLocal  # noqa: E402
from app.main import app  # noqa: E402
from app.models import BorrowRecord, Reservation, utcnow  # noqa: E402


def check(cond, label):
    print(("PASS " if cond else "FAIL ") + label)
    if not cond:
        raise SystemExit(1)


def make_pdf(path, pages=12):
    doc = fitz.open()
    for i in range(pages):
        page = doc.new_page()
        if i == 0:
            page.insert_text((72, 100), "Giao trinh Tri tue nhan tao", fontsize=26)
            page.insert_text((72, 140), "Tac gia: Nguyen Van An", fontsize=12)
            page.insert_text((72, 170), "Nam xuat ban 2022", fontsize=12)
            page.insert_text(
                (72, 220),
                "Cuon sach trinh bay thuat toan hoc may, mang no ron va ung dung cua tri tue nhan tao trong thuc te hien nay.",
                fontsize=11,
            )
        else:
            page.insert_text((72, 100), f"Noi dung trang {i + 1}", fontsize=14)
    doc.save(path)
    doc.close()


with TestClient(app) as c:
    h = lambda t: {"Authorization": f"Bearer {t}"}  # noqa: E731
    check(c.get("/api/health").json()["status"] == "ok", "health")

    # --- Chặn tự đăng ký & đăng nhập bằng Mã số (đổi mật khẩu lần đầu) ---
    r_reg = c.post("/api/auth/register", json={"name": "Test", "email": "t@x.vn", "code": "X1", "userType": "student", "password": "123456"})
    check(r_reg.status_code == 403, "public register disabled")
    tok_admin = c.post("/api/auth/login", json={"identifier": "ADMIN", "password": "Admin@123"}).json()["accessToken"]
    r_sv = c.post(
        "/api/admin/users",
        headers=h(tok_admin),
        json={"name": "Sinh Vien A", "code": "2251220001", "role": "reader", "type": "student", "className": "22CT1", "mustChangePassword": True, "password": "dau@123"},
    )
    check(r_sv.status_code == 201 and r_sv.json()["className"] == "22CT1", "create student 2251220001")
    r_gv = c.post(
        "/api/admin/users",
        headers=h(tok_admin),
        json={"name": "Giang Vien B", "code": "GV001", "role": "reader", "type": "lecturer", "subject": "Trí tuệ nhân tạo", "mustChangePassword": True, "password": "GV@123"},
    )
    check(r_gv.status_code == 201 and r_gv.json()["subject"] == "Trí tuệ nhân tạo", "create lecturer GV001")

    login_a = c.post("/api/auth/login", json={"identifier": "2251220001", "password": "dau@123"}).json()
    check(login_a["user"]["mustChangePassword"] is True, "student first login requires password change")
    tok_a = login_a["accessToken"]
    cp = c.post("/api/auth/change-password", headers=h(tok_a), json={"currentPassword": "dau@123", "newPassword": "SvNew@123"}).json()
    check(cp["user"]["mustChangePassword"] is False, "first login password changed ok")

    tok_b = c.post("/api/auth/login", json={"identifier": "GV001", "password": "GV@123"}).json()["accessToken"]
    check(c.get("/api/admin/users", headers=h(tok_a)).status_code == 403, "reader cannot access admin")

    # --- Admin tạo thủ thư, danh mục con, kệ có Dãy, ngày nghỉ lễ ---
    r = c.post("/api/admin/users", headers=h(tok_admin), json={"name": "Thu Thu", "email": "tt@x.vn", "code": "TT01", "role": "librarian", "type": "staff", "password": "123456"})
    check(r.status_code == 201, "admin creates librarian")
    tok_lib = c.post("/api/auth/login", json={"identifier": "tt@x.vn", "password": "123456"}).json()["accessToken"]
    meta = c.get("/api/meta", headers=h(tok_lib)).json()
    cat_id = meta["categories"][0]["id"]
    r = c.post("/api/admin/categories", headers=h(tok_admin), json={"name": "Học máy & AI", "parentId": cat_id})
    check(r.status_code == 201, "create sub-category (tree)")
    r = c.post("/api/admin/shelves", headers=h(tok_admin), json={"code": "cntt-04", "floor": 2, "aisle": "A", "categoryId": cat_id, "capacity": 100})
    check(r.status_code == 201, "create shelf with aisle")
    shelf_id = r.json()["id"]

    # --- AI biên mục + xuất bản (2 bản giấy + bản số Hạn chế 10 trang) ---
    pdf_path = Path(tmp, "sach.pdf")
    make_pdf(pdf_path, pages=12)
    with open(pdf_path, "rb") as f:
        r = c.post("/api/ai/analyze", headers=h(tok_lib), files={"file": ("sach.pdf", f, "application/pdf")})
    check(r.status_code == 200 and r.json()["year"] == 2022, "ai analyze ok")

    with open(pdf_path, "rb") as f:
        r = c.post(
            "/api/books", headers=h(tok_lib),
            data={"title": "Giao trinh Tri tue nhan tao", "author": "Nguyen Van An", "year": "2022", "summary": "Hoc may va mang no ron", "category_id": str(cat_id), "shelf_id": str(shelf_id), "price": "200000", "access_level": "restricted", "barcodes": "TV-001,TV-002"},
            files={"file": ("sach.pdf", f, "application/pdf")},
        )
    check(r.status_code == 201, "publish book with 2 copies + restricted pdf")
    book = r.json()
    check("Dãy A" in book["shelfLabel"], f"shelf label includes aisle: {book['shelfLabel']}")

    # --- Mức Hạn chế: chỉ xuất 10 trang đầu có Watermark & chặn tải ---
    r = c.get(f"/api/digital/{book['id']}/stream", headers=h(tok_a))
    doc = fitz.open(stream=r.content, filetype="pdf")
    check(len(doc) == 10 and "2251220001" in doc[0].get_text(), f"restricted pdf trimmed to 10 pages + watermark (got {len(doc)})")
    check(c.get(f"/api/digital/{book['id']}/download", headers=h(tok_a)).status_code == 403, "restricted download forbidden")

    # --- Tìm kiếm ngữ nghĩa có Snippet + gợi ý cá nhân hóa ---
    r = c.get("/api/search", params={"q": "thuật toán học máy", "mode": "semantic"}, headers=h(tok_a))
    items = r.json()["items"]
    check(len(items) == 1 and bool(items[0]["snippet"]), "semantic search returns snippet")
    recs = c.get("/api/me/recommendations", headers=h(tok_a)).json()
    check(len(recs) >= 1, "personalized recommendations returned")

    # --- Giữ chỗ -> Mượn -> Gia hạn trực tuyến (+5 ngày SV) -> Không gia hạn lần 2 ---
    res_code = c.post("/api/reservations", headers=h(tok_a), json={"bookId": book["id"]}).json()["code"]
    check(c.post("/api/circulation/borrow/reservation", headers=h(tok_lib), json={"code": res_code}).status_code == 200, "borrow by reservation")
    bid = c.get("/api/borrows", headers=h(tok_a)).json()[0]["id"]
    old_due = c.get("/api/borrows", headers=h(tok_a)).json()[0]["dueAt"]
    r = c.post(f"/api/borrows/{bid}/renew", headers=h(tok_a))
    check(r.status_code == 200 and r.json()["dueAt"] > old_due, "online renew +5 days ok")
    r = c.post(f"/api/borrows/{bid}/renew", headers=h(tok_a))
    check(r.status_code == 400 and "tối đa" in r.json()["detail"], "cannot renew twice")

    # --- Walk-in: chặn mượn trùng nhan đề ---
    uid_a = c.get("/api/auth/me", headers=h(tok_a)).json()["id"]
    r = c.post("/api/circulation/borrow/walk-in", headers=h(tok_lib), json={"userId": uid_a, "barcode": "TV-002"})
    check(r.status_code == 400 and "trùng nhan đề" in r.json()["detail"], "walk-in blocks duplicate title")

    # --- Trả trễ có trừ ngày Lễ/Tết ---
    due_dt = utcnow() - timedelta(days=3, hours=1)
    holiday_day = (due_dt + timedelta(days=1)).date().isoformat()
    check(c.post("/api/admin/holidays", headers=h(tok_admin), json={"date": holiday_day, "name": "Ngày nghỉ test"}).status_code == 201, "add holiday")
    with SessionLocal() as db:
        rec = db.query(BorrowRecord).filter_by(code=bid).one()
        rec.due_at = due_dt
        db.commit()
    r = c.post("/api/circulation/return", headers=h(tok_lib), json={"borrowId": bid, "condition": "ok"})
    check(r.status_code == 200 and r.json()["excludedHolidays"] == 1 and r.json()["total"] == 6000, f"holiday excluded: total={r.json().get('total')}")
    check(len(c.get("/api/me/borrow-history", headers=h(tok_a)).json()) == 1, "borrow history recorded")

    # --- Giảng viên trả trễ: ghi nhận vi phạm định kỳ, không phạt tiền mặt ---
    uid_b = c.get("/api/auth/me", headers=h(tok_b)).json()["id"]
    check(c.post("/api/circulation/borrow/walk-in", headers=h(tok_lib), json={"userId": uid_b, "barcode": "TV-002"}).status_code == 200, "lecturer walk-in")
    bid_b = c.get("/api/borrows", headers=h(tok_b)).json()[0]["id"]
    with SessionLocal() as db:
        rec = db.query(BorrowRecord).filter_by(code=bid_b).one()
        rec.due_at = utcnow() - timedelta(days=2, hours=1)
        db.commit()
    r = c.post("/api/circulation/return", headers=h(tok_lib), json={"borrowId": bid_b, "condition": "ok"})
    check(r.status_code == 200 and r.json()["total"] == 0 and "Giảng viên" in r.json()["message"], "lecturer overdue recorded without cash fine")

    # --- Ẩn/hiện sách ---
    check(c.post(f"/api/books/{book['id']}/toggle-visibility", headers=h(tok_lib)).json()["isVisible"] is False, "hide book")
    check(len(c.get("/api/books", headers=h(tok_a)).json()) == 0, "hidden book not visible to reader")
    check(len(c.get("/api/books", headers=h(tok_lib)).json()) == 1, "hidden book still visible to librarian")

    # --- Khóa tài khoản 2 tuần -> Đăng nhập báo 403 kèm lý do ---
    c.put(f"/api/admin/users/{uid_a}", headers=h(tok_admin), json={"status": "locked", "lockWeeks": 2, "lockReason": "Quá hạn nhiều lần"})
    r = c.post("/api/auth/login", json={"identifier": "2251220001", "password": "SvNew@123"})
    check(r.status_code == 403 and "Quá hạn nhiều lần" in r.json()["detail"], "locked login returns 403 + reason")

    # --- System Logs & AI Pipeline Stats ---
    logs = c.get("/api/admin/logs", headers=h(tok_admin)).json()
    check(len(logs) >= 5, f"system logs recorded ({len(logs)})")
    st = c.get("/api/admin/stats", headers=h(tok_admin)).json()
    check("ai" in st and "overdueList" in st, "stats includes AI metrics & overdueList")

    # --- Tính năng mở rộng: Chat PDF (RAG), Tóm tắt 3 ý, Waitlist, Thông báo, Tiến độ đọc, Đánh giá, Xuất PDF/Excel ---
    c.post(f"/api/books/{book['id']}/toggle-visibility", headers=h(tok_lib))  # hiện lại sách
    r = c.post(f"/api/digital/{book['id']}/chat", headers=h(tok_b), json={"question": "thuat toan hoc may"})
    check(r.status_code == 200 and len(r.json()["citations"]) >= 1, "chat with PDF (RAG) returns citations")
    r = c.get(f"/api/digital/{book['id']}/summary", headers=h(tok_b))
    check(r.status_code == 200 and len(r.json()["bullets"]) >= 1, "quick summary 3 bullets ok")
    r = c.put(f"/api/books/{book['id']}/progress", headers=h(tok_b), json={"page": 4})
    check(r.status_code == 200 and c.get(f"/api/books/{book['id']}/progress", headers=h(tok_b)).json()["page"] == 4, "reading progress saved")
    r = c.post(f"/api/books/{book['id']}/reviews", headers=h(tok_b), json={"rating": 5, "comment": "Giáo trình rất dễ hiểu"})
    check(r.status_code == 200 and c.get(f"/api/books/{book['id']}/reviews", headers=h(tok_b)).json()["avg"] == 5.0, "book review & rating ok")
    r = c.post(f"/api/books/{book['id']}/waitlist", headers=h(tok_b))
    check(r.status_code == 200 and r.json()["waiting"] is True, "waitlist registered")
    check(c.get("/api/admin/export/overdue", headers=h(tok_admin)).status_code == 200, "export overdue csv ok")
    check(c.get("/api/admin/export/penalties", headers=h(tok_admin)).status_code == 200, "export penalties csv ok")
    check(c.get(f"/api/circulation/receipt/borrow/{bid}", headers=h(tok_lib)).content[:4] == b"%PDF", "borrow receipt PDF ok")
    pens = c.get("/api/penalties", headers=h(tok_lib)).json()
    check(c.get(f"/api/circulation/receipt/penalty/{pens[0]['id']}", headers=h(tok_lib)).content[:4] == b"%PDF", "penalty receipt PDF ok")
    notifs = c.get("/api/me/notifications", headers=h(tok_a)).json()
    check(len(notifs) >= 1, f"notifications generated ({len(notifs)})")

    # --- 4 quy trình thư viện mở rộng ---
    # 1. Đề xuất bổ sung sách
    r = c.post("/api/operations/requests", headers=h(tok_b), json={"title": "Kien truc ben vung", "author": "Le Minh", "year": 2024, "reason": "Phuc vu do an"})
    check(r.status_code == 201, "create book request")
    req_id = r.json()["id"]
    check(c.put(f"/api/operations/requests/{req_id}", headers=h(tok_lib), json={"status": "APPROVED", "staffNote": "Du kien mua thang sau"}).status_code == 200, "approve book request")

    # 2. Kiểm kê kho (Stocktaking)
    r = c.post("/api/operations/inventory/audit", headers=h(tok_lib), json={"shelfId": shelf_id, "barcodes": ["TV-001", "STRANGE-99"], "note": "Kiem ke HK1"})
    check(r.status_code == 201 and "TV-002" in r.json()["missing"] and "STRANGE-99" in r.json()["misplaced"], "inventory audit detects missing & misplaced")

    # 3. Xác nhận ra trường (Library Clearance)
    clr_b = c.get(f"/api/operations/clearance/{uid_b}", headers=h(tok_lib)).json()
    check(clr_b["eligible"] is True, "clearance eligible for clean reader")
    check(c.get(f"/api/operations/clearance/{uid_b}/pdf", headers=h(tok_lib)).content[:4] == b"%PDF", "clearance certificate PDF ok")
    clr_a = c.get(f"/api/operations/clearance/{uid_a}", headers=h(tok_lib)).json()
    check(clr_a["eligible"] is False, "clearance blocked for reader with unpaid fine")

    # 4. Phòng máy tính: Giảng viên không giới hạn; Sinh viên tối đa 1 máy/loại & tổng 2 vị trí
    spaces = c.get("/api/operations/spaces", headers=h(tok_b)).json()
    pcs = [s for s in spaces if s["kind"] == "PC"]
    check(len(pcs) >= 4, "default PCs seeded")
    # Giảng viên đặt nhiều máy không giới hạn
    r = c.post(f"/api/operations/spaces/{pcs[0]['id']}/book", headers=h(tok_b), json={"minutes": 90})
    check(r.status_code == 201, "lecturer book 1st PC")
    bk_id = r.json()["id"]
    r2 = c.post(f"/api/operations/spaces/{pcs[1]['id']}/book", headers=h(tok_b), json={"minutes": 90})
    check(r2.status_code == 201, "lecturer unlimited 2nd PC")
    check(c.post(f"/api/operations/spaces/bookings/{bk_id}/checkout", headers=h(tok_b)).status_code == 200, "checkout PC ok")
    # Sinh viên bị giới hạn tối đa 01 máy tính cùng lúc
    check(c.put(f"/api/admin/users/{uid_a}", headers=h(tok_admin), json={"status": "active"}).status_code == 200, "unlock student for space test")
    r_sv1 = c.post(f"/api/operations/spaces/{pcs[2]['id']}/book", headers=h(tok_a), json={"minutes": 90})
    check(r_sv1.status_code == 201, "student book 1st PC")
    r_sv2 = c.post(f"/api/operations/spaces/{pcs[3]['id']}/book", headers=h(tok_a), json={"minutes": 90})
    check(r_sv2.status_code == 400 and "01 máy tính" in r_sv2.json()["detail"], "student blocked booking 2nd PC")

print("\nTẤT CẢ KIỂM THỬ MỞ RỘNG ĐỀU ĐẠT")
