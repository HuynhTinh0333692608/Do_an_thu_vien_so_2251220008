import { useMemo, useState } from "react";
import { CheckCircle2, Lock, Search, UserCheck, X } from "lucide-react";
import { inputCls, labelCls, TYPE_LABEL } from "../utils/styles";

/**
 * Ô nhập MSSV / Mã GV thông minh:
 * - Gõ từng ký tự sẽ tự đề xuất tối đa 8 mã số gần đúng nhất.
 * - Gõ khớp chính xác mã số hoặc bấm chọn đề xuất sẽ hiện ngay thẻ thông tin độc giả.
 */
export default function ReaderCodePicker({
  readers = [],
  value,
  onChange,
  label = "",
  placeholder = "Nhập MSSV / Mã GV (VD: 2251220008 hoặc GV001)…",
  compact = false,
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);

  const selected = useMemo(() => readers.find((u) => u.id === Number(value)) || null, [readers, value]);

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return readers.slice(0, 8);
    const starts = [];
    const contains = [];
    const byName = [];
    for (const u of readers) {
      const code = (u.code || "").toLowerCase();
      const name = (u.name || "").toLowerCase();
      if (code.startsWith(q)) starts.push(u);
      else if (code.includes(q)) contains.push(u);
      else if (name.includes(q)) byName.push(u);
    }
    return [...starts, ...contains, ...byName].slice(0, 8);
  }, [readers, query]);

  const pick = (u) => {
    onChange(u.id);
    setQuery(u.code);
    setOpen(false);
  };

  const handleInput = (val) => {
    setQuery(val);
    setOpen(true);
    const q = val.trim().toLowerCase();
    if (!q) {
      onChange("");
      return;
    }
    const exact = readers.find((u) => (u.code || "").toLowerCase() === q);
    if (exact) {
      onChange(exact.id);
    } else if (selected && !(selected.code || "").toLowerCase().includes(q)) {
      onChange("");
    }
  };

  const clear = () => {
    setQuery("");
    onChange("");
    setOpen(true);
  };

  return (
    <div className="relative w-full">
      {label && <label className={labelCls}>{label}</label>}
      <div className="relative">
        <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          value={query}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 160)}
          onChange={(e) => handleInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && open && suggestions.length > 0 && !selected) {
              e.preventDefault();
              pick(suggestions[0]);
            }
          }}
          placeholder={placeholder}
          className={`${inputCls} !pl-10 !pr-9 font-mono text-sm`}
        />
        {(query || selected) && (
          <button
            type="button"
            onClick={clear}
            title="Xóa để nhập mã khác"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 transition hover:bg-red-50 hover:text-red-700"
          >
            <X size={15} />
          </button>
        )}
      </div>

      {/* Danh sách đề xuất mã gần đúng */}
      {open && (
        <div className="absolute left-0 right-0 top-full z-40 mt-1.5 max-h-64 overflow-y-auto rounded-2xl border border-red-100 bg-white p-1.5 shadow-xl">
          {suggestions.length ? (
            suggestions.map((u) => (
              <button
                key={u.id}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(u);
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition hover:bg-red-50 ${
                  selected?.id === u.id ? "bg-red-50/80 ring-1 ring-red-200" : ""
                }`}
              >
                <div className="min-w-0">
                  <span className="font-mono font-extrabold text-red-700">{u.code}</span>
                  <span className="mx-1.5 text-slate-300">·</span>
                  <span className="font-bold text-slate-800">{u.name}</span>
                  {(u.className || u.subject) && (
                    <span className="ml-1.5 text-slate-500">({u.className || u.subject})</span>
                  )}
                </div>
                <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                  {TYPE_LABEL[u.type]}
                  {u.status === "locked" ? " 🔒" : ""}
                </span>
              </button>
            ))
          ) : (
            <p className="px-3 py-3 text-center text-xs text-slate-400">Không tìm thấy mã số phù hợp với “{query}”</p>
          )}
        </div>
      )}

      {/* Thẻ hiển thị thông tin độc giả ngay sau khi chọn */}
      {selected && !compact && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-100 bg-red-50/50 px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2.5">
            <span className="rounded-lg bg-red-700 p-1.5 text-white">
              <UserCheck size={15} />
            </span>
            <div>
              <p className="font-extrabold text-slate-900">
                {selected.name}{" "}
                <span className="font-mono text-red-700">({selected.code})</span>
              </p>
              <p className="text-slate-600">
                {TYPE_LABEL[selected.type]}
                {selected.className ? ` · Lớp ${selected.className}` : ""}
                {selected.subject ? ` · Môn: ${selected.subject}` : ""}
              </p>
            </div>
          </div>
          {selected.status === "locked" ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 font-bold text-rose-700">
              <Lock size={12} /> Đang đình chỉ
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 font-bold text-emerald-700">
              <CheckCircle2 size={12} /> Hợp lệ
            </span>
          )}
        </div>
      )}
    </div>
  );
}
