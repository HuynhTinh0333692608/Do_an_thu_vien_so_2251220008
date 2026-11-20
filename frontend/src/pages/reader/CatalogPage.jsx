import { useMemo, useState } from "react";
import { BookOpen, FileText, LibraryBig, Search, SearchX } from "lucide-react";
import BookCard from "../../components/BookCard";
import { EmptyState, PageHeader } from "../../components/ui";
import { CATEGORIES } from "../../data/mockData";
import { useLibrary } from "../../context/libraryContext";
import { keywordSearch } from "../../utils/search";
import { inputCls } from "../../utils/styles";

const TYPES = [
  { id: "all", label: "Tất cả", icon: LibraryBig },
  { id: "physical", label: "Sách giấy", icon: BookOpen },
  { id: "digital", label: "Tài liệu số", icon: FileText },
];

/** Danh sách khám phá sách + bộ lọc (Sách giấy / Tài liệu số). */
export default function CatalogPage({ initialCategory, onRead }) {
  const { books } = useLibrary();
  const [type, setType] = useState("all");
  const [category, setCategory] = useState(initialCategory || "all");
  const [q, setQ] = useState("");
  const [onlyAvailable, setOnlyAvailable] = useState(false);

  const list = useMemo(() => {
    let items = keywordSearch(books, q).map((r) => r.book);
    if (category !== "all") items = items.filter((b) => b.categoryId === category);
    if (type === "physical") items = items.filter((b) => b.copies.length > 0);
    if (type === "digital") items = items.filter((b) => b.hasDigital);
    if (onlyAvailable) items = items.filter((b) => b.copies.some((c) => c.status === "AVAILABLE"));
    return items;
  }, [books, q, category, type, onlyAvailable]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <PageHeader title="Khám phá sách" subtitle={`${list.length} tài liệu phù hợp bộ lọc`} />

      <div className="mb-6 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-60 flex-1">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Lọc theo nhan đề, tác giả, năm…" className={`${inputCls} !pl-10`} />
          </div>
          <div className="flex rounded-xl bg-slate-100 p-1">
            {TYPES.map((t) => (
              <button
                key={t.id}
                onClick={() => setType(t.id)}
                className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold transition ${type === t.id ? "bg-white text-blue-700 shadow-sm" : "text-slate-500"}`}
              >
                <t.icon size={15} /> {t.label}
              </button>
            ))}
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-600">
            <input type="checkbox" checked={onlyAvailable} onChange={(e) => setOnlyAvailable(e.target.checked)} className="h-4 w-4 accent-blue-700" />
            Còn bản có sẵn
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          {[{ id: "all", name: "Tất cả chuyên ngành" }, ...CATEGORIES].map((c) => (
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
        <EmptyState icon={SearchX} title="Không có tài liệu nào" hint="Thử thay đổi bộ lọc hoặc từ khóa." />
      )}
    </div>
  );
}
