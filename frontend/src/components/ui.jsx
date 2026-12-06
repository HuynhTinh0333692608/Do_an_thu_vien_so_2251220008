import { useEffect } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

export function Modal({ title, onClose, children, footer, wide = false }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-6">
      <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm" onClick={onClose} />
      <div
        className={`animate-pop relative flex max-h-[92vh] w-full flex-col overflow-hidden rounded-2xl border border-red-100/80 bg-white shadow-2xl sm:rounded-3xl ${wide ? "max-w-3xl" : "max-w-xl"}`}
      >
        <div className="h-1.5 w-full bg-gradient-to-r from-red-800 via-red-600 to-rose-500" />
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3.5 sm:px-6 sm:py-4">
          <h3 className="pr-3 text-sm font-extrabold tracking-tight text-slate-900 sm:text-base">{title}</h3>
          <button
            onClick={onClose}
            className="shrink-0 rounded-xl p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-700"
            aria-label="Đóng"
          >
            <X size={18} />
          </button>
        </div>
        <div className="overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 bg-slate-50/80 px-4 py-3 sm:px-6 sm:py-3.5">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

const TONES = {
  blue: "bg-red-50 text-red-700 ring-1 ring-red-100",
  red: "bg-red-50 text-red-700 ring-1 ring-red-100",
  emerald: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100",
  amber: "bg-amber-50 text-amber-700 ring-1 ring-amber-100",
  rose: "bg-rose-50 text-rose-700 ring-1 ring-rose-100",
  violet: "bg-red-50 text-red-700 ring-1 ring-red-100",
};

export function StatCard({ icon: Icon, label, value, hint, tone = "red" }) {
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition hover:border-red-200 hover:shadow-md">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{label}</p>
          <p className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900">{value}</p>
          {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
        </div>
        <span className={`rounded-2xl p-3 ${TONES[tone] || TONES.red}`}>
          <Icon size={22} />
        </span>
      </div>
    </div>
  );
}

export function Pill({ children, className = "" }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${className}`}>
      {children}
    </span>
  );
}

export function EmptyState({ icon: Icon, title, hint }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-red-200/80 bg-white/80 px-6 py-14 text-center">
      <span className="mb-3 rounded-2xl bg-red-50 p-3.5 text-red-600">
        <Icon size={26} />
      </span>
      <p className="font-bold text-slate-800">{title}</p>
      {hint && <p className="mt-1 text-sm text-slate-500">{hint}</p>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="mb-5 flex flex-col gap-3 border-b border-red-100/80 pb-4 sm:mb-6 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-1 text-xs text-slate-500 sm:text-sm">{subtitle}</p>}
      </div>
      {actions && <div className="w-full sm:w-auto">{actions}</div>}
    </div>
  );
}

export function Tabs({ tabs, active, onChange }) {
  return (
    <div className="mb-5 flex flex-nowrap gap-1.5 overflow-x-auto rounded-2xl border border-slate-200/70 bg-slate-100/80 p-1.5 sm:flex-wrap">
      {tabs.map((t) => (
        <button
          key={t.id}
          onClick={() => onChange(t.id)}
          className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold transition sm:gap-2 sm:px-4 sm:text-sm ${
            active === t.id
              ? "bg-white text-red-700 shadow-sm ring-1 ring-red-100"
              : "text-slate-600 hover:bg-white/60 hover:text-slate-900"
          }`}
        >
          {t.icon && <t.icon size={15} className="sm:h-4 sm:w-4" />}
          {t.label}
          {t.badge > 0 && (
            <span className="rounded-full bg-red-100 px-1.5 py-0.5 text-[11px] font-bold text-red-700 sm:px-2 sm:text-xs">{t.badge}</span>
          )}
        </button>
      ))}
    </div>
  );
}
