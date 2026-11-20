import { useEffect, useRef, useState } from "react";
import { ArrowLeftRight, Cpu, LoaderCircle, Search, Sparkles, TriangleAlert } from "lucide-react";
import BookCard from "../../components/BookCard";
import { EmptyState } from "../../components/ui";
import { CATEGORIES } from "../../data/mockData";
import { useLibrary } from "../../context/libraryContext";
import { keywordSearch, semanticSearch } from "../../utils/search";

const AI_EXAMPLES = [
  "sách giúp máy tính học từ dữ liệu",
  "cách bảo vệ hệ thống khỏi hacker",
  "nền tảng về cung cầu và thị trường",
  "luyện thi chứng chỉ tiếng Anh",
];

/** Trang chủ + thanh tìm kiếm (toggle: Từ khóa ↔ Ngữ nghĩa AI). */
export default function HomePage({ onOpenCatalog, onRead }) {
  const { books, config, currentUser, actions } = useLibrary();
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState("semantic");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null); // { q, mode, items:[{bookId,score}], ms }
  const timer = useRef(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  const doSearch = (q = query, m = mode) => {
    if (!q.trim()) return;
    clearTimeout(timer.current);
    setLoading(true);
    // Mô phỏng độ trễ: Embedding truy vấn -> Cosine trên ChromaDB
    timer.current = setTimeout(() => {
      const found = m === "semantic" ? semanticSearch(books, q, config.confidenceThreshold) : keywordSearch(books, q);
      setResult({
        q,
        mode: m,
        items: found.map((f) => ({ bookId: f.book.id, score: f.score })),
        ms: m === "semantic" ? 40 + Math.floor(Math.random() * 60) : 5 + Math.floor(Math.random() * 15),
      });
      actions.logSearch(q, m, found.length);
      setLoading(false);
    }, m === "semantic" ? 800 : 250);
  };

  const submit = (e) => {
    e.preventDefault();
    doSearch();
  };

  const pickExample = (ex) => {
    setMode("semantic");
    setQuery(ex);
    doSearch(ex, "semantic");
  };

  const featured = books.slice(0, 4);

  return (
    <div>
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: "url(/library-hero.jpg)" }} />
        <div className="absolute inset-0 bg-gradient-to-br from-slate-900/90 via-blue-950/85 to-indigo-900/80" />
        <div className="relative mx-auto max-w-4xl px-4 py-16 text-center text-white">
          <p className="animate-fade-up mx-auto mb-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-1.5 text-xs font-semibold ring-1 ring-white/20">
            <Sparkles size={14} className="text-amber-300" /> Thư viện số & truyền thống tích hợp AI
          </p>
          <h1 className="animate-fade-up text-3xl font-extrabold tracking-tight sm:text-4xl">
            Xin chào, {currentUser.name.split(" ").slice(-1)[0]}! Bạn muốn tìm tri thức gì hôm nay?
          </h1>

          <form onSubmit={submit} className="mx-auto mt-8 max-w-2xl">
            <div className="mb-3 inline-flex rounded-full bg-white/10 p-1 ring-1 ring-white/20">
              <button
                type="button"
                onClick={() => setMode("keyword")}
                className={`flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-semibold transition ${mode === "keyword" ? "bg-white text-blue-800" : "text-white/80"}`}
              >
                <Search size={14} /> Từ khóa
              </button>
              <span className="flex items-center px-1 text-white/50">
                <ArrowLeftRight size={14} />
              </span>
              <button
                type="button"
                onClick={() => setMode("semantic")}
                className={`flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-semibold transition ${mode === "semantic" ? "bg-violet-500 text-white" : "text-white/80"}`}
              >
                <Sparkles size={14} /> Ngữ nghĩa AI
              </button>
            </div>
            <div className="flex overflow-hidden rounded-2xl bg-white shadow-2xl ring-4 ring-white/10">
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={mode === "semantic" ? "Mô tả điều bạn cần, ví dụ: sách giúp máy tính học từ dữ liệu…" : "Nhập nhan đề, tác giả, năm xuất bản…"}
                className="flex-1 px-5 py-4 text-base text-slate-900 outline-none placeholder:text-slate-400"
              />
              <button
                type="submit"
                className={`flex items-center gap-2 px-6 font-semibold text-white transition ${mode === "semantic" ? "bg-violet-600 hover:bg-violet-700" : "bg-blue-700 hover:bg-blue-800"}`}
              >
                {loading ? <LoaderCircle size={18} className="animate-spin" /> : <Search size={18} />}
                Tìm kiếm
              </button>
            </div>
            {mode === "semantic" && (
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {AI_EXAMPLES.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    onClick={() => pickExample(ex)}
                    className="rounded-full bg-white/10 px-3 py-1.5 text-xs text-white/90 ring-1 ring-white/20 transition hover:bg-white/20"
                  >
                    {ex}
                  </button>
                ))}
              </div>
            )}
          </form>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 py-10">
        {loading && (
          <div className="mb-8 rounded-2xl border border-violet-200 bg-violet-50 p-5 text-sm text-violet-800">
            <p className="flex items-center gap-2 font-semibold">
              <Cpu size={16} /> AI Pipeline đang xử lý…
            </p>
            <p className="mt-1 text-xs">Mã hóa câu truy vấn thành vector (Text Embedding) → tính Cosine Similarity trên ChromaDB.</p>
          </div>
        )}

        {result && !loading ? (
          <section className="mb-12">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-slate-900">
                {result.items.length} kết quả cho “{result.q}”
              </h2>
              <p className="flex items-center gap-2 text-xs text-slate-500">
                {result.mode === "semantic" ? (
                  <>
                    <Sparkles size={13} className="text-violet-600" /> Tìm kiếm ngữ nghĩa · Cosine ≥ {config.confidenceThreshold} ·{" "}
                  </>
                ) : (
                  <>
                    <Search size={13} /> Tìm từ khóa ·{" "}
                  </>
                )}
                {result.ms} ms
              </p>
            </div>
            {result.items.length ? (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {result.items.map((it) => (
                  <BookCard key={it.bookId} book={books.find((b) => b.id === it.bookId)} score={it.score} onRead={onRead} />
                ))}
              </div>
            ) : (
              <EmptyState
                icon={TriangleAlert}
                title="Không tìm thấy tài liệu phù hợp"
                hint={result.mode === "keyword" ? "Thử chuyển sang chế độ Ngữ nghĩa AI để mở rộng tìm kiếm." : "Thử mô tả theo cách khác hoặc giảm ngưỡng Confidence trong cấu hình Admin."}
              />
            )}
          </section>
        ) : (
          !loading && (
            <>
              <section className="mb-12">
                <h2 className="mb-4 text-lg font-bold text-slate-900">Khám phá theo chuyên ngành</h2>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                  {CATEGORIES.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => onOpenCatalog(c.id)}
                      className={`rounded-2xl p-4 text-left text-sm font-bold ring-1 ring-inset transition hover:-translate-y-0.5 hover:shadow-md ${c.tone}`}
                    >
                      {c.name}
                      <span className="mt-1 block text-xs font-medium opacity-70">
                        {books.filter((b) => b.categoryId === c.id).length} tài liệu
                      </span>
                    </button>
                  ))}
                </div>
              </section>
              <section>
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-lg font-bold text-slate-900">Sách nổi bật</h2>
                  <button onClick={() => onOpenCatalog(null)} className="text-sm font-semibold text-blue-700 hover:underline">
                    Xem tất cả →
                  </button>
                </div>
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {featured.map((b) => (
                    <BookCard key={b.id} book={b} onRead={onRead} />
                  ))}
                </div>
              </section>
            </>
          )
        )}
      </div>
    </div>
  );
}
