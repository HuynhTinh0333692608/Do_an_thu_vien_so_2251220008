/* ====================================================================
 *  DỮ LIỆU MẪU (Mock) – mô phỏng tầng Dữ liệu (MySQL / ChromaDB)
 *  Các bảng: users, categories, books, book_copies, reservations,
 *  borrow_records, penalties, search_history
 *  Khi ghép Backend thật, chỉ cần thay createSeed() bằng các lệnh gọi REST API.
 * ==================================================================== */

export const HOUR = 3600000;
export const DAY = 86400000;

export const CATEGORIES = [
  { id: "cntt", name: "Công nghệ thông tin", tone: "bg-sky-50 text-sky-700 ring-sky-200" },
  { id: "kinh-te", name: "Kinh tế", tone: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  { id: "ngoai-ngu", name: "Ngoại ngữ", tone: "bg-amber-50 text-amber-700 ring-amber-200" },
  { id: "khxh", name: "Khoa học xã hội", tone: "bg-rose-50 text-rose-700 ring-rose-200" },
  { id: "khtn", name: "Khoa học tự nhiên", tone: "bg-violet-50 text-violet-700 ring-violet-200" },
];

export const DEFAULT_CONFIG = {
  studentLimit: 2,
  studentDays: 10,
  lecturerLimit: 3,
  lecturerDays: 15,
  lateFeePerDay: 2000,
  lostMultiplier: 2,
  lostReplaceFee: 20000,
  damagedPercent: 50,
  reservationHours: 24,
  vectorHost: "localhost:8000",
  vectorCollection: "library_documents",
  embeddingModel: "paraphrase-multilingual-MiniLM-L12-v2",
  confidenceThreshold: 0.7,
};

const SEED_USERS = [
  { id: 1, name: "Lê Văn B", email: "admin@hanu.edu.vn", code: "AD0001", role: "admin", type: "staff", status: "active" },
  { id: 2, name: "Nguyễn Thu Hà", email: "thuthu@hanu.edu.vn", code: "TT0007", role: "librarian", type: "staff", status: "active" },
  { id: 3, name: "Trần Minh Đức", email: "docgia@hanu.edu.vn", code: "2110001", role: "reader", type: "student", status: "active" },
  { id: 4, name: "Phạm Thị Lan", email: "lan.pham@hanu.edu.vn", code: "GV0123", role: "reader", type: "lecturer", status: "active" },
  { id: 5, name: "Hoàng Văn E", email: "e.hoang@hanu.edu.vn", code: "2110045", role: "reader", type: "student", status: "locked" },
  { id: 6, name: "Nguyễn Văn A", email: "a.nguyen@hanu.edu.vn", code: "2110078", role: "reader", type: "student", status: "active" },
];

const SEED_SHELVES = [
  { id: 1, code: "KT-01", floor: 1, categoryId: "kinh-te", capacity: 100 },
  { id: 2, code: "KT-02", floor: 1, categoryId: "kinh-te", capacity: 100 },
  { id: 3, code: "XH-02", floor: 1, categoryId: "khxh", capacity: 120 },
  { id: 4, code: "CNTT-02", floor: 2, categoryId: "cntt", capacity: 120 },
  { id: 5, code: "CNTT-03", floor: 2, categoryId: "cntt", capacity: 120 },
  { id: 6, code: "CNTT-04", floor: 2, categoryId: "cntt", capacity: 120 },
  { id: 7, code: "TN-03", floor: 2, categoryId: "khtn", capacity: 100 },
  { id: 8, code: "NN-01", floor: 3, categoryId: "ngoai-ngu", capacity: 150 },
];

const RAW_BOOKS = [
  {
    id: "b1", code: "TV-001", copies: 3, hue: 222,
    title: "Trí tuệ nhân tạo: Một tiếp cận hiện đại", author: "Stuart Russell, Peter Norvig", year: 2021,
    categoryId: "cntt", shelfCode: "CNTT-04", price: 320000, access: "internal",
    summary: "Giáo trình kinh điển về trí tuệ nhân tạo: tìm kiếm, biểu diễn tri thức, suy diễn xác suất, học máy, mạng nơ-ron và học sâu, kèm các ứng dụng thực tế.",
    tags: ["ai", "tri tue nhan tao", "machine learning", "hoc may", "mang no ron", "hoc sau"],
  },
  {
    id: "b2", code: "TV-002", copies: 2, hue: 200,
    title: "Cấu trúc dữ liệu và giải thuật", author: "Nguyễn Đức Nghĩa", year: 2019,
    categoryId: "cntt", shelfCode: "CNTT-02", price: 150000, access: "public",
    summary: "Trình bày các cấu trúc dữ liệu cơ bản (danh sách, ngăn xếp, hàng đợi, cây, đồ thị) và các giải thuật sắp xếp, tìm kiếm, quy hoạch động, đánh giá độ phức tạp thuật toán.",
    tags: ["cau truc du lieu", "giai thuat", "thuat toan", "do thi"],
  },
  {
    id: "b3", code: "TV-003", copies: 2, hue: 262,
    title: "Học máy cơ bản", author: "Vũ Hữu Tiệp", year: 2018,
    categoryId: "cntt", shelfCode: "CNTT-04", price: 120000, access: "public",
    summary: "Giới thiệu các mô hình học máy từ dữ liệu: hồi quy tuyến tính, phân loại, phân cụm K-means, mạng nơ-ron và kỹ thuật dự đoán từ dữ liệu huấn luyện.",
    tags: ["hoc may", "machine learning", "du doan", "hoi quy", "phan cum"],
  },
  {
    id: "b4", code: "TV-004", copies: 1, hue: 180,
    title: "Cơ sở dữ liệu quan hệ và SQL", author: "Phạm Thị Hạnh", year: 2020,
    categoryId: "cntt", shelfCode: "CNTT-03", price: 140000, access: "internal",
    summary: "Mô hình quan hệ, chuẩn hóa dữ liệu, ngôn ngữ truy vấn SQL, giao dịch (transaction), khóa dữ liệu và thiết kế cơ sở dữ liệu MySQL cho hệ thống thông tin.",
    tags: ["co so du lieu", "sql", "mysql", "database", "truy van"],
  },
  {
    id: "b5", code: "TV-005", copies: 3, hue: 152,
    title: "Kinh tế học vi mô", author: "N. Gregory Mankiw", year: 2020,
    categoryId: "kinh-te", shelfCode: "KT-01", price: 210000, access: null,
    summary: "Các nguyên lý của kinh tế vi mô: cung cầu, thị trường cạnh tranh, độc quyền, chi phí sản xuất, hành vi người tiêu dùng và vai trò của chính phủ.",
    tags: ["kinh te", "vi mo", "cung cau", "thi truong", "gia ca"],
  },
  {
    id: "b6", code: "TV-006", copies: 2, hue: 168,
    title: "Nguyên lý Marketing", author: "Philip Kotler", year: 2019,
    categoryId: "kinh-te", shelfCode: "KT-02", price: 260000, access: "internal",
    summary: "Các nguyên lý tiếp thị hiện đại: nghiên cứu khách hàng, định vị thương hiệu, chiến lược sản phẩm, giá, phân phối, quảng cáo và marketing số.",
    tags: ["marketing", "khach hang", "thuong hieu", "quang cao", "ban hang"],
  },
  {
    id: "b7", code: "TV-007", copies: 2, hue: 32,
    title: "IELTS Academic: Từ vựng và Kỹ năng", author: "Cambridge University Press", year: 2021,
    categoryId: "ngoai-ngu", shelfCode: "NN-01", price: 180000, access: "public",
    summary: "Giáo trình luyện thi chứng chỉ tiếng Anh IELTS Academic: từ vựng học thuật, chiến lược làm bài nghe, nói, đọc, viết và đề thi mẫu.",
    tags: ["tieng anh", "ielts", "ngoai ngu", "english", "hoc thuat"],
  },
  {
    id: "b8", code: "TV-008", copies: 2, hue: 350,
    title: "Lịch sử văn minh thế giới", author: "Vũ Dương Ninh", year: 2015,
    categoryId: "khxh", shelfCode: "XH-02", price: 95000, access: null,
    summary: "Khái quát tiến trình phát triển của các nền văn minh cổ đại, trung đại và hiện đại; văn hóa, chiến tranh và giao lưu giữa các dân tộc trên thế giới.",
    tags: ["lich su", "van minh", "van hoa", "the gioi", "chien tranh"],
  },
  {
    id: "b9", code: "TV-009", copies: 2, hue: 280,
    title: "Xác suất thống kê ứng dụng", author: "Đặng Hùng Thắng", year: 2017,
    categoryId: "khtn", shelfCode: "TN-03", price: 110000, access: "public",
    summary: "Biến ngẫu nhiên, phân phối xác suất, kỳ vọng, phương sai, ước lượng, kiểm định giả thuyết và ứng dụng thống kê trong phân tích dữ liệu.",
    tags: ["xac suat", "thong ke", "toan", "phan phoi", "ky vong"],
  },
  {
    id: "b10", code: "TV-010", copies: 0, hue: 240,
    title: "Deep Learning với Python", author: "François Chollet", year: 2022,
    categoryId: "cntt", shelfCode: null, price: 0, access: "internal",
    summary: "Học sâu thực hành bằng Python và Keras: mạng nơ-ron tích chập, xử lý ngôn ngữ tự nhiên, mô hình sinh và các kỹ thuật huấn luyện hiện đại. Tài liệu số lưu hành nội bộ.",
    tags: ["hoc sau", "deep learning", "python", "mang no ron", "ai"],
  },
  {
    id: "b11", code: "TV-011", copies: 1, hue: 0,
    title: "An toàn và bảo mật thông tin mạng", author: "Trần Văn Hòa", year: 2021,
    categoryId: "cntt", shelfCode: "CNTT-03", price: 175000, access: null,
    summary: "Các mối đe dọa và tấn công mạng, mã hóa, xác thực, tường lửa, phát hiện xâm nhập và biện pháp bảo vệ hệ thống khỏi hacker. (Chỉ còn 1 bản giấy.)",
    tags: ["an toan", "bao mat", "ma hoa", "hacker", "an ninh mang"],
  },
];

const makeCopies = (code, n) =>
  Array.from({ length: n }, (_, i) => ({
    barcode: `${code}-${String(i + 1).padStart(2, "0")}`,
    status: "AVAILABLE",
  }));

/** Tạo dữ liệu khởi tạo, các mốc thời gian tính tương đối theo `now`. */
export function createSeed(now) {
  const books = RAW_BOOKS.map(({ copies, ...rest }) => ({
    ...rest,
    hasDigital: rest.access !== null,
    coverUrl: null,
    fileName: rest.access ? `${rest.code.toLowerCase()}.pdf` : null,
    copies: makeCopies(rest.code, copies),
  }));
  const setStatus = (bookId, idx, status) => {
    books.find((b) => b.id === bookId).copies[idx].status = status;
  };

  setStatus("b1", 0, "BORROWED");
  setStatus("b1", 1, "RESERVED");
  setStatus("b3", 0, "RESERVED");
  setStatus("b5", 0, "BORROWED");
  setStatus("b9", 0, "BORROWED");

  const reservations = [
    { code: "GC-0001", bookId: "b1", barcode: "TV-001-02", userId: 3, createdAt: now - 19 * HOUR, expiresAt: now + 5 * HOUR, status: "ACTIVE" },
    // Giữ chỗ đã quá 24h -> Scheduler sẽ tự giải phóng về AVAILABLE
    { code: "GC-0002", bookId: "b3", barcode: "TV-003-01", userId: 6, createdAt: now - 26 * HOUR, expiresAt: now - 2 * HOUR, status: "ACTIVE" },
  ];

  const borrows = [
    { id: "PM-0000", bookId: "b8", barcode: "TV-008-01", userId: 5, borrowedAt: now - 17 * DAY, dueAt: now - 7 * DAY, returnedAt: now - 1 * DAY, status: "RETURNED", condition: "ok", source: "WALKIN" },
    // Quá hạn 3 ngày nhưng chưa được đánh dấu -> Scheduler quét thành OVERDUE
    { id: "PM-0001", bookId: "b1", barcode: "TV-001-01", userId: 6, borrowedAt: now - 13 * DAY, dueAt: now - 3 * DAY, returnedAt: null, status: "BORROWED", condition: null, source: "WALKIN" },
    { id: "PM-0002", bookId: "b5", barcode: "TV-005-01", userId: 4, borrowedAt: now - 9 * DAY, dueAt: now + 6 * DAY, returnedAt: null, status: "BORROWED", condition: null, source: "RESERVATION" },
    { id: "PM-0003", bookId: "b9", barcode: "TV-009-01", userId: 3, borrowedAt: now - 2 * DAY, dueAt: now + 8 * DAY, returnedAt: null, status: "BORROWED", condition: null, source: "WALKIN" },
  ];

  const penalties = [
    { id: "PT-0001", borrowId: "PM-0000", userId: 5, bookId: "b8", reason: "Trả trễ 7 ngày × 2.000đ", amount: 14000, paid: false, createdAt: now - 1 * DAY, paidAt: null },
  ];

  return {
    currentUserId: 3,
    users: SEED_USERS,
    shelves: SEED_SHELVES,
    books,
    reservations,
    borrows,
    penalties,
    favorites: { 3: ["b1", "b3"] },
    searchHistory: [
      { id: 1, userId: 3, query: "học máy cho người mới bắt đầu", mode: "semantic", results: 4, at: now - 2 * DAY },
      { id: 2, userId: 3, query: "xác suất", mode: "keyword", results: 1, at: now - 5 * DAY },
    ],
    config: { ...DEFAULT_CONFIG },
    counters: { res: 2, borrow: 3, penalty: 1, user: 6, book: 11, search: 2, shelf: 8 },
  };
}

/* ---------- Mẫu kết quả AI cho màn hình Biên mục (mô phỏng OCR + trích xuất) ---------- */
export const AI_SAMPLES = [
  {
    title: "Nhập môn Khoa học dữ liệu với Python",
    author: "Nguyễn Hoàng Nam",
    year: 2023,
    categoryId: "cntt",
    shelfCode: "CNTT-04",
    summary: "Giới thiệu quy trình khoa học dữ liệu: thu thập, làm sạch, trực quan hóa và mô hình hóa dữ liệu bằng Python, Pandas và Scikit-learn.",
    raw: "NHẬP MÔN KHOA HỌC DỮ LIỆU VỚI PYTHON\nTác giả: Nguyễn Hoàng Nam\nNhà xuất bản Đại học Quốc gia Hà Nội – 2023\nMục lục: Chương 1. Tổng quan • Chương 2. Pandas • Chương 3. Trực quan hóa • Chương 4. Học máy...",
    confidence: { title: 0.98, author: 0.94, year: 0.91, summary: 0.83, category: 0.92 },
  },
  {
    title: "Quản trị học căn bản",
    author: "Trần Thị Mai Hương",
    year: 2022,
    categoryId: "kinh-te",
    shelfCode: "KT-02",
    summary: "Các chức năng quản trị: hoạch định, tổ chức, lãnh đạo và kiểm soát; ra quyết định và quản trị nhân sự trong doanh nghiệp hiện đại.",
    raw: "QUẢN TRỊ HỌC CĂN BẢN\nTrần Thị Mai Hương\nNXB Kinh tế Quốc dân – 2022\nMục lục: 1. Nhà quản trị • 2. Hoạch định • 3. Tổ chức • 4. Lãnh đạo • 5. Kiểm soát...",
    confidence: { title: 0.97, author: 0.9, year: 0.64, summary: 0.8, category: 0.88 },
  },
  {
    title: "English Grammar in Use",
    author: "Raymond Murphy",
    year: 2019,
    categoryId: "ngoai-ngu",
    shelfCode: "NN-01",
    summary: "Sách ngữ pháp tiếng Anh trình độ trung cấp với giải thích ngắn gọn, ví dụ và bài tập thực hành kèm đáp án.",
    raw: "ENGLISH GRAMMAR IN USE\nRaymond Murphy\nCambridge University Press – 2019\nUnit 1: Present continuous • Unit 2: Present simple • Unit 3: Past simple...",
    confidence: { title: 0.99, author: 0.96, year: 0.93, summary: 0.78, category: 0.95 },
  },
  {
    title: "Giải tích 1: Hàm một biến",
    author: "Lê Quang Trung",
    year: 2020,
    categoryId: "khtn",
    shelfCode: "TN-03",
    summary: "Giới hạn, liên tục, đạo hàm, tích phân và chuỗi số của hàm một biến, kèm bài tập ứng dụng cho sinh viên khối kỹ thuật.",
    raw: "GIẢI TÍCH 1 – HÀM MỘT BIẾN\nLê Quang Trung\nNXB Giáo dục – 2020\nChương 1. Giới hạn • Chương 2. Đạo hàm • Chương 3. Tích phân • Chương 4. Chuỗi...",
    confidence: { title: 0.96, author: 0.62, year: 0.9, summary: 0.76, category: 0.84 },
  },
];
