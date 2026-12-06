import { useMemo, useState } from "react";
import { BookOpen, FileText, LibraryBig, Search, SearchX } from "lucide-react";
import BookCard from "../../components/BookCard";
import { EmptyState, PageHeader } from "../../components/ui";
import { useLibrary } from "../../context/libraryContext";
import { norm } from "../../utils/helpers";
import { inputCls } from "../../utils/styles";

const TYPES = [
  { id: "all", label: "Tất cả", icon: LibraryBig },
  { id: "physical", label: "Sách giấy", icon: BookOpen },
  { id: "digital", label: "Tài liệu số", icon: FileText },
];

/** Danh sách khám phá sách + bộ lọc (Sách giấy / Tài liệu số). */
export default function CatalogPage({ initialCategory, onRead }) {
  const { books, categories } = useLibrary();
  const [type, setType] = useState("all");
  const [category, setCategory] = useState(initialCategory || "all");
  const [q, setQ] = useState("");
  const [onlyAvailable, setOnlyAvailable] = useState(false);

  const list = useMemo(() => {
    const tokens = norm(q).split(/\s+/).filter(Boolean);
    const catName = (id) => categories.find((c) => c.id === id)?.name || "";
    return books.filter((b) => {
      if (category !== "all" && b.categoryId !== category) return false;
      if (type === "physical" && b.counts.total === 0) return false;
      if (type === "digital" && !b.hasDigital) return false;
      if (onlyAvailable && b.counts.available === 0) return false;
      if (tokens.length) {
        const hay = norm(`${b.title} ${b.author} ${b.year || ""} ${catName(b.categoryId)}`);
        if (!tokens.every((t) => hay.includes(t))) return false;
      }
      return true;
    });
  }, [books, categories, q, category, type, onlyAvailable]);

  return (
    <div className="mx-auto max-w-7xl px-3.5 py-5 sm:px-4 sm:py-8">
      <PageHeader title="Khám phá sách" subtitle={`${list.length} tài liệu phù hợp bộ lọc`} />

      <div className="mb-6 space-y-3.5 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm sm:space-y-4 sm:p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative min-w-0 flex-1 sm:min-w-60">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Lọc theo nhan đề, tác giả, năm…" className={`${inputCls} !pl-10`} />
          </div>
          <div className="grid grid-cols-3 rounded-xl bg-slate-100 p-1 sm:flex">
            {TYPES.map((t) => (
              <button
                key={t.id}
                onClick={() => setType(t.id)}
                className={`flex items-center justify-center gap-1 rounded-lg px-2 py-2 text-xs font-semibold transition sm:gap-1.5 sm:px-3.5 sm:text-sm ${type === t.id ? "bg-white text-red-700 shadow-sm" : "text-slate-500"}`}
              >
                <t.icon size={14} className="shrink-0 sm:h-[15px] sm:w-[15px]" /> <span className="truncate">{t.label}</span>
              </button>
            ))}
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600 sm:text-sm">
            <input type="checkbox" checked={onlyAvailable} onChange={(e) => setOnlyAvailable(e.target.checked)} className="h-4 w-4 accent-red-700" />
            Còn bản có sẵn
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          {[{ id: "all", name: "Tất cả chuyên ngành" }, ...categories].map((c) => (
            <button
              key={c.id}
              onClick={() => setCategory(c.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ring-1 ring-inset transition ${
                category === c.id ? "bg-blue-700 text-white ring-blue-700" : "bg-white text-slate-600 ring-slate-200 hover:bg-slate-50"
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>
      </div>

      {list.length ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {list.map((b) => (
            <BookCard key={b.id} book={b} onRead={onRead} />
          ))}
        </div>
      ) : (
        <EmptyState icon={SearchX} title="Không có tài liệu nào" hint={books.length ? "Thử thay đổi bộ lọc hoặc từ khóa." : "Thư viện chưa có tài liệu nào."} />
      )}
    </div>
  );
}
