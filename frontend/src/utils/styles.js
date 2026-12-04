export const inputCls =
  "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-red-500 focus:ring-4 focus:ring-red-100 disabled:bg-slate-50 disabled:text-slate-400";

export const labelCls = "mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-500";

export const btnPrimary =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-red-700 to-rose-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-red-700/20 transition hover:from-red-800 hover:to-rose-700 hover:shadow-lg hover:shadow-red-700/25 active:scale-[0.98] disabled:cursor-not-allowed disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none";

export const btnSecondary =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-red-200 hover:bg-red-50/50 hover:text-red-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:text-slate-400";

export const btnDanger =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-rose-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-rose-800 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-300";

export const ROLE_LABEL = { reader: "Độc giả", librarian: "Thủ thư", admin: "Admin" };
export const ROLE_STYLE = {
  reader: "bg-slate-100 text-slate-700 ring-slate-200",
  librarian: "bg-red-50 text-red-700 ring-red-200",
  admin: "bg-rose-100 text-rose-800 ring-rose-300",
};
export const TYPE_LABEL = { student: "Sinh viên", lecturer: "Giảng viên", staff: "Cán bộ" };

const CATEGORY_TONES = [
  "bg-red-50 text-red-700 ring-red-200",
  "bg-emerald-50 text-emerald-700 ring-emerald-200",
  "bg-amber-50 text-amber-700 ring-amber-200",
  "bg-rose-50 text-rose-700 ring-rose-200",
  "bg-orange-50 text-orange-700 ring-orange-200",
  "bg-teal-50 text-teal-700 ring-teal-200",
  "bg-sky-50 text-sky-700 ring-sky-200",
  "bg-slate-100 text-slate-700 ring-slate-200",
];
export const categoryTone = (id) => CATEGORY_TONES[(Number(id) || 0) % CATEGORY_TONES.length];

export const COPY_STATUS_STYLE = {
  AVAILABLE: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  RESERVED: "bg-amber-50 text-amber-700 ring-amber-200",
  BORROWED: "bg-red-50 text-red-700 ring-red-200",
  DAMAGED: "bg-orange-50 text-orange-700 ring-orange-200",
  LOST: "bg-rose-100 text-rose-800 ring-rose-300",
  MAINTENANCE: "bg-slate-100 text-slate-700 ring-slate-200",
  WEEDED: "bg-slate-200 text-slate-600 ring-slate-300",
};
