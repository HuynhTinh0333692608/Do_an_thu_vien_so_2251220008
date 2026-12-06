import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowLeftRight, Cpu, LoaderCircle, Search, Sparkles, TriangleAlert, X } from "lucide-react";
import BookCard from "../../components/BookCard";
import { EmptyState } from "../../components/ui";
import { useLibrary } from "../../context/libraryContext";
import { categoryTone } from "../../utils/styles";

const AI_EXAMPLES = ["sách về trí tuệ nhân tạo và học máy", "cấu trúc dữ liệu và giải thuật", "kinh tế vi mô và thị trường", "luyện thi chứng chỉ tiếng Anh"];

/** Trang chủ + thanh tìm kiếm (Từ khóa ↔ Ngữ nghĩa AI) + Snippet + Gợi ý cá nhân hóa. */
export default function HomePage({ onOpenCatalog, onRead }) {
  const { books, categories, recommendations, config, currentUser, actions, run } = useLibrary();
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState("semantic");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const doSearch = async (q = query, m = mode) => {
    if (!q.trim()) return;
    setLoading(true);
    const res = await run(actions.search(q.trim(), m));
    if (!alive.current) return;
    if (res.ok) setResult({ q: q.trim(), mode: m, items: res.data.items, ms: res.data.ms });
    setLoading(false);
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
  const shown = result ? result.items.map((it) => ({ ...it, book: books.find((b) => b.id === it.bookId) })).filter((it) => it.book) : [];
  const recBooks = recommendations.map((r) => ({ ...r, book: books.find((b) => b.id === r.bookId) })).filter((r) => r.book);

  return (
    <div>
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: "url(/library-hero.jpg)" }} />
        <div className="absolute inset-0 bg-gradient-to-br from-slate-950/92 via-red-950/86 to-rose-900/80" />
        <div className="relative mx-auto max-w-4xl px-4 py-10 text-center text-white sm:py-16">
          <p className="animate-fade-up mx-auto mb-3 inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-[11px] font-semibold ring-1 ring-white/20 sm:mb-4 sm:px-4 sm:text-xs">
            <Sparkles size={14} className="text-amber-300" /> Thư viện số & truyền thống tích hợp AI
          </p>
          <h1 className="animate-fade-up text-2xl font-extrabold tracking-tight sm:text-4xl">
            Xin chào, {currentUser.name.trim().split(" ").slice(-1)[0]}! Bạn muốn tìm tri thức gì hôm nay?
          </h1>

          <form onSubmit={submit} className="mx-auto mt-6 max-w-2xl sm:mt-8">
            <div className="mb-3 inline-flex rounded-full bg-white/10 p-1 ring-1 ring-white/20">
              <button
                type="button"
                onClick={() => setMode("keyword")}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition sm:gap-2 sm:px-4 sm:text-sm ${mode === "keyword" ? "bg-white text-red-800 shadow-sm" : "text-white/80 hover:text-white"}`}
              >
                <Search size={14} /> Từ khóa
              </button>
              <span className="flex items-center px-1 text-white/50">
                <ArrowLeftRight size={14} />
              </span>
              <button
                type="button"
                onClick={() => setMode("semantic")}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition sm:gap-2 sm:px-4 sm:text-sm ${mode === "semantic" ? "bg-gradient-to-r from-red-600 to-rose-500 text-white shadow-sm" : "text-white/80 hover:text-white"}`}
              >
                <Sparkles size={14} /> Ngữ nghĩa AI
              </button>
            </div>
            <div className="flex overflow-hidden rounded-2xl bg-white shadow-2xl ring-4 ring-white/10">
              <input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (!e.target.value.trim()) setResult(null);
                }}
                placeholder={mode === "semantic" ? "Mô tả nội dung cần tìm…" : "Nhập nhan đề, tác giả, năm…"}
                className="min-w-0 flex-1 px-3.5 py-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 sm:px-5 sm:py-4 sm:text-base"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setResult(null);
                  }}
                  title="Xóa tìm kiếm"
                  className="shrink-0 px-2.5 text-slate-400 transition hover:text-red-700 sm:px-3"
                >
                  <X size={18} />
                </button>
              )}
              <button
                type="submit"
                className="flex shrink-0 items-center gap-1.5 bg-gradient-to-r from-red-700 to-rose-600 px-4 text-sm font-semibold text-white transition hover:from-red-800 hover:to-rose-700 sm:gap-2 sm:px-6 sm:text-base"
              >
                {loading ? <LoaderCircle size={18} className="animate-spin" /> : <Search size={18} />}
                <span className="hidden sm:inline">Tìm kiếm</span>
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
          <div className="mb-8 rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">
            <p className="flex items-center gap-2 font-semibold">
              <Cpu size={16} /> Đang tìm kiếm…
            </p>
          </div>
        )}

        {result && !loading ? (
          <section className="mb-12">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setResult(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 py-2 text-xs font-bold text-red-700 shadow-sm transition hover:bg-red-50"
                >
                  <ArrowLeft size={14} /> Quay về trang chủ
                </button>
                <h2 className="text-xl font-extrabold tracking-tight text-slate-900">
                  {shown.length} kết quả cho “{result.q}”
                </h2>
              </div>
              <p className="flex items-center gap-2 text-xs text-slate-500">
                {result.mode === "semantic" ? (
                  <>
                    <Sparkles size={13} className="text-red-600" /> Tìm kiếm ngữ nghĩa · Cosine ≥ {config.semanticMinScore} ·{" "}
                  </>
                ) : (
                  <>
                    <Search size={13} /> Tìm từ khóa ·{" "}
                  </>
                )}
                {result.ms} ms
              </p>
            </div>
            {shown.length ? (
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {shown.map((it) => (
                  <BookCard key={it.bookId} book={it.book} score={it.score} snippet={it.snippet} onRead={onRead} />
                ))}
              </div>
            ) : (
              <EmptyState
                icon={TriangleAlert}
                title="Không tìm thấy tài liệu phù hợp"
                hint={result.mode === "keyword" ? "Thử chuyển sang chế độ Ngữ nghĩa AI để mở rộng tìm kiếm." : "Thử mô tả theo cách khác với các từ khóa chính của nội dung."}
              />
            )}
          </section>
        ) : (
          !loading && (
            <>
              {recBooks.length > 0 && (
                <section className="mb-12">
                  <div className="mb-5 flex items-center gap-2">
                    <Sparkles size={18} className="text-red-600" />
                    <h2 className="text-xl font-extrabold tracking-tight text-slate-900">Gợi ý học liệu dành cho bạn</h2>
                  </div>
                  <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {recBooks.map((r) => (
                      <BookCard key={r.bookId} book={r.book} reason={r.reason} onRead={onRead} />
                    ))}
                  </div>
                </section>
              )}

              {categories.length > 0 && onOpenCatalog && (
                <section className="mb-12">
                  <h2 className="mb-5 text-xl font-extrabold tracking-tight text-slate-900">Khám phá theo chuyên ngành</h2>
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
                    {categories.map((c) => (
                      <button
                        key={c.id}
                        onClick={() => onOpenCatalog(c.id)}
                        className="group rounded-2xl border border-red-100/80 bg-white p-4 text-left shadow-sm transition hover:-translate-y-1 hover:border-red-300 hover:shadow-md"
                      >
                        <span className={`inline-block rounded-lg px-2.5 py-1 text-xs font-bold ring-1 ring-inset ${categoryTone(c.id)}`}>
                          {books.filter((b) => b.categoryId === c.id).length} tài liệu
                        </span>
                        <p className="mt-3 text-sm font-extrabold text-slate-900 group-hover:text-red-700">{c.name}</p>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              <section>
                <div className="mb-5 flex items-center justify-between">
                  <h2 className="text-xl font-extrabold tracking-tight text-slate-900">Mới cập nhật</h2>
                  {onOpenCatalog && (
                    <button onClick={() => onOpenCatalog(null)} className="text-sm font-bold text-red-700 hover:text-red-800 hover:underline">
                      Xem tất cả →
                    </button>
                  )}
                </div>
                {featured.length ? (
                  <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {featured.map((b) => (
                      <BookCard key={b.id} book={b} onRead={onRead} />
                    ))}
                  </div>
                ) : (
                  <EmptyState icon={Search} title="Thư viện chưa có tài liệu nào" hint="Thủ thư sẽ biên mục và xuất bản tài liệu trong phân hệ Biên mục AI." />
                )}
              </section>
            </>
          )
        )}
      </div>
    </div>
  );
}
