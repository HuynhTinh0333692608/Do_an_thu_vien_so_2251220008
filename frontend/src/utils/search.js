import { CATEGORIES } from "../data/mockData";
import { norm } from "./helpers";

/* ====================================================================
 *  TÌM KIẾM – mô phỏng tầng AI (Semantic Search Engine)
 *  - keywordSearch : khớp từ khóa trên MySQL (LIKE)
 *  - semanticSearch: mô phỏng Text Embedding + Cosine Similarity trên ChromaDB.
 *    Mỗi văn bản được "mã hóa" thành vector khái niệm (concept vector); độ tương
 *    đồng là Cosine giữa vector truy vấn và vector tài liệu.
 *  Khi có Backend thật, thay bằng: GET /api/search?q=...&mode=semantic
 * ==================================================================== */

const clean = (s) => norm(s).replace(/[^a-z0-9]+/g, " ").trim();

const CONCEPTS = [
  ["ai", "tri tue nhan tao", "may hoc", "hoc may", "machine learning", "hoc sau", "deep learning", "mang no ron", "neural", "du doan", "hoc tu du lieu", "may tinh hoc", "robot", "thong minh"],
  ["data", "du lieu", "co so du lieu", "sql", "mysql", "database", "truy van", "cau truc du lieu", "giai thuat", "thuat toan", "luu tru"],
  ["security", "an toan", "bao mat", "tan cong", "ma hoa", "mat khau", "hacker", "an ninh mang", "xam nhap", "bao ve he thong"],
  ["economics", "kinh te", "thi truong", "cung cau", "gia ca", "chi phi", "vi mo", "doanh nghiep", "nguoi tieu dung"],
  ["marketing", "marketing", "thuong hieu", "khach hang", "quang cao", "ban hang", "tiep thi"],
  ["english", "tieng anh", "ielts", "ngoai ngu", "english", "toefl", "hoc thuat", "chung chi", "luyen thi", "ngu phap"],
  ["history", "lich su", "van minh", "co dai", "chien tranh", "van hoa", "the gioi"],
  ["math", "xac suat", "thong ke", "toan", "phan phoi", "ky vong", "phuong sai", "uoc luong"],
  ["code", "lap trinh", "python", "keras", "phan mem"],
];

function countOccurrences(text, phrase) {
  const t = ` ${text} `;
  const p = ` ${phrase} `;
  let count = 0;
  let idx = t.indexOf(p);
  while (idx !== -1) {
    count += 1;
    idx = t.indexOf(p, idx + p.length - 1);
  }
  return count;
}

function embed(text) {
  const t = clean(text);
  return CONCEPTS.map(([, ...words]) => words.reduce((sum, w) => sum + countOccurrences(t, w), 0));
}

function cosine(a, b) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

const catName = (id) => CATEGORIES.find((c) => c.id === id)?.name || "";

export function keywordSearch(books, query) {
  const tokens = clean(query).split(" ").filter(Boolean);
  if (!tokens.length) return books.map((book) => ({ book, score: null }));
  return books
    .filter((b) => {
      const hay = clean(`${b.title} ${b.author} ${b.year} ${catName(b.categoryId)} ${b.copies.map((c) => c.barcode).join(" ")}`);
      return tokens.every((t) => hay.includes(t));
    })
    .map((book) => ({ book, score: null }));
}

export function semanticSearch(books, query, threshold = 0.7) {
  const q = clean(query);
  if (!q) return [];
  const qVec = embed(q);
  const qTokens = q.split(" ").filter((t) => t.length > 2);
  return books
    .map((book) => {
      const docText = `${book.title} ${book.summary} ${book.tags.join(" ")} ${catName(book.categoryId)}`;
      const cos = cosine(qVec, embed(docText));
      const docClean = clean(docText);
      const overlap = qTokens.length ? qTokens.filter((t) => docClean.includes(t)).length / qTokens.length : 0;
      const raw = cos > 0 ? 0.5 + 0.5 * cos + 0.1 * overlap : 0.35 * overlap;
      return { book, score: Math.min(0.99, raw) };
    })
    .filter((r) => r.score >= threshold)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);
}
