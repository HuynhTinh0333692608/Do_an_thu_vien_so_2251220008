export const inputCls =
  "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100 disabled:bg-slate-50 disabled:text-slate-400";

export const labelCls = "mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500";

export const btnPrimary =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none";

export const btnSecondary =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 active:scale-[0.98] disabled:cursor-not-allowed disabled:text-slate-400";

export const btnDanger =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-rose-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-300";

export const ROLE_LABEL = { reader: "Độc giả", librarian: "Thủ thư", admin: "Admin" };
export const ROLE_STYLE = {
  reader: "bg-slate-100 text-slate-700 ring-slate-200",
  librarian: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  admin: "bg-violet-50 text-violet-700 ring-violet-200",
};
export const TYPE_LABEL = { student: "Sinh viên", lecturer: "Giảng viên", staff: "Cán bộ" };

const CATEGORY_TONES = [
  "bg-sky-50 text-sky-700 ring-sky-200",
  "bg-emerald-50 text-emerald-700 ring-emerald-200",
  "bg-amber-50 text-amber-700 ring-amber-200",
  "bg-rose-50 text-rose-700 ring-rose-200",
  "bg-violet-50 text-violet-700 ring-violet-200",
  "bg-teal-50 text-teal-700 ring-teal-200",
  "bg-orange-50 text-orange-700 ring-orange-200",
  "bg-indigo-50 text-indigo-700 ring-indigo-200",
];
export const categoryTone = (id) => CATEGORY_TONES[(Number(id) || 0) % CATEGORY_TONES.length];

export const COPY_STATUS_STYLE = {
  AVAILABLE: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  RESERVED: "bg-amber-50 text-amber-700 ring-amber-200",
  BORROWED: "bg-blue-50 text-blue-700 ring-blue-200",
  DAMAGED: "bg-orange-50 text-orange-700 ring-orange-200",
  LOST: "bg-rose-50 text-rose-700 ring-rose-200",
  MAINTENANCE: "bg-violet-50 text-violet-700 ring-violet-200",
  WEEDED: "bg-slate-200 text-slate-600 ring-slate-300",
};
