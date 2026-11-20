import { CircleCheck, CircleX, Info, X } from "lucide-react";
import { useLibrary } from "../context/libraryContext";

const STYLES = {
  success: { cls: "border-emerald-200 bg-emerald-50 text-emerald-800", icon: CircleCheck },
  error: { cls: "border-rose-200 bg-rose-50 text-rose-800", icon: CircleX },
  info: { cls: "border-blue-200 bg-blue-50 text-blue-800", icon: Info },
};

export default function Toasts() {
  const { toasts, dismissToast } = useLibrary();
  return (
    <div className="pointer-events-none fixed right-4 top-14 z-[60] flex w-full max-w-sm flex-col gap-2">
      {toasts.map((t) => {
        const s = STYLES[t.type] || STYLES.info;
        return (
          <div
            key={t.id}
            className={`animate-toast-in pointer-events-auto flex items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-lg ${s.cls}`}
          >
            <s.icon size={18} className="mt-0.5 shrink-0" />
            <p className="flex-1 font-medium">{t.message}</p>
            <button onClick={() => dismissToast(t.id)} className="opacity-60 hover:opacity-100">
              <X size={16} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
