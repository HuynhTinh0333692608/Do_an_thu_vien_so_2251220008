import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Cpu, FileText, FileUp, Image as ImageIcon, LoaderCircle, RotateCcw, ScanText, Sparkles, Tags, TriangleAlert } from "lucide-react";
import { PageHeader } from "../../components/ui";
import { AI_SAMPLES, CATEGORIES } from "../../data/mockData";
import { useLibrary } from "../../context/libraryContext";
import { btnPrimary, btnSecondary, inputCls, labelCls } from "../../utils/styles";

const STEPS = [
  { label: "OCR & đọc tệp", icon: ScanText },
  { label: "Trích xuất Metadata", icon: Cpu },
  { label: "Phân loại chuyên ngành", icon: Tags },
];

const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/** Biên mục AI: upload PDF/Ảnh → tiến trình 3 bước → duyệt 2 cột → Duyệt & Xuất bản. */
export default function AiCatalogPage() {
  const { shelves, config, actions, run } = useLibrary();
  const [stage, setStage] = useState("idle"); // idle | processing | review
  const [progress, setProgress] = useState(0);
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [drag, setDrag] = useState(false);
  const [ai, setAi] = useState(null);
  const [form, setForm] = useState(null);
  const inputRef = useRef(null);

  const isImage = file?.type.startsWith("image/");
  const isDocument = !!file && !isImage;

  useEffect(() => {
    if (stage !== "processing") return undefined;
    const id = setInterval(() => {
      setProgress((p) => {
        if (p >= 100) return p;
        return Math.min(100, p + 2.5);
      });
    }, 100);
    return () => clearInterval(id);
  }, [stage]);

  useEffect(() => {
    if (stage === "processing" && progress >= 100) {
      const t = setTimeout(() => setStage("review"), 300);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [stage, progress]);

  const start = (f) => {
    if (!f) return;
    const sample = AI_SAMPLES[hash(f.name) % AI_SAMPLES.length];
    setFile(f);
    setPreviewUrl(URL.createObjectURL(f));
    setAi(sample);
    setForm({
      title: sample.title,
      author: sample.author,
      year: String(sample.year),
      summary: sample.summary,
      categoryId: sample.categoryId,
      shelfCode: sample.shelfCode,
      hasPhysical: true,
      barcode: "",
      copies: 1,
      price: "",
      access: "internal",
    });
    setProgress(0);
    setStage("processing");
  };

  const reset = (revoke = true) => {
    if (revoke && previewUrl) URL.revokeObjectURL(previewUrl);
    setStage("idle");
    setFile(null);
    setPreviewUrl(null);
    setAi(null);
    setForm(null);
    setProgress(0);
  };

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const lowConf = (key) => ai && ai.confidence[key] < config.confidenceThreshold;
  const confBadge = (key) =>
    ai && (
      <span className={`ml-2 normal-case ${lowConf(key) ? "text-amber-600" : "text-emerald-600"}`}>
        {lowConf(key) ? "⚠ cần kiểm tra · " : "✓ "}
        {Math.round(ai.confidence[key] * 100)}%
      </span>
    );
  const ring = (key) => (lowConf(key) ? "!border-amber-400 !bg-amber-50/50" : "");

  const barcodes =
    form?.hasPhysical && form.barcode.trim()
      ? Array.from({ length: Math.max(1, Number(form.copies) || 1) }, (_, i) =>
          Number(form.copies) > 1 ? `${form.barcode.trim()}-${String(i + 1).padStart(2, "0")}` : form.barcode.trim(),
        )
      : [];

  const publish = () => {
    if (!form.title.trim() || !form.author.trim()) return run({ ok: false, message: "Vui lòng nhập Nhan đề và Tác giả." });
    if (form.hasPhysical && (!form.barcode.trim() || !(Number(form.price) > 0)))
      return run({ ok: false, message: "Bản giấy cần Mã cá biệt (Barcode) và Giá bìa hợp lệ." });
    if (!form.hasPhysical && !isDocument) return run({ ok: false, message: "Ảnh bìa chỉ dùng để biên mục sách giấy — hãy bật “Có bản giấy”." });
    const res = run(
      actions.addBook({
        title: form.title.trim(),
        author: form.author.trim(),
        year: Number(form.year) || new Date().getFullYear(),
        summary: form.summary.trim(),
        categoryId: form.categoryId,
        shelfCode: form.shelfCode,
        price: Number(form.price) || 0,
        access: form.access,
        hasDigital: isDocument,
        fileName: isDocument ? file.name : null,
        coverUrl: isImage ? previewUrl : null,
        barcodes,
      }),
    );
    if (res.ok) {
      // Giữ nguyên blob URL cho ảnh bìa/tệp vừa xuất bản (không revoke)
      reset(false);
    }
    return res;
  };

  const suggestedShelves = shelves.filter((s) => s.categoryId === form?.categoryId);
  const step = Math.min(3, Math.floor(progress / (100 / 3)));

  return (
    <div className="p-8">
      <PageHeader title="Biên mục AI" subtitle="Tải PDF/Word hoặc ảnh bìa — AI tự điền metadata, thủ thư chỉ cần đối chiếu và xuất bản." />

      {stage === "idle" && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            start(e.dataTransfer.files?.[0]);
          }}
          onClick={() => inputRef.current?.click()}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-3xl border-2 border-dashed px-6 py-24 text-center transition ${drag ? "border-blue-500 bg-blue-50" : "border-slate-300 bg-white hover:border-blue-400 hover:bg-blue-50/40"}`}
        >
          <input ref={inputRef} type="file" hidden accept=".pdf,.doc,.docx,image/*" onChange={(e) => start(e.target.files?.[0])} />
          <span className="mb-4 rounded-2xl bg-blue-50 p-4 text-blue-700">
            <FileUp size={36} />
          </span>
          <p className="text-lg font-bold text-slate-900">Kéo thả tệp vào đây hoặc bấm để chọn</p>
          <p className="mt-1 text-sm text-slate-500">Hỗ trợ PDF, Word (.doc/.docx) và ảnh bìa/mục lục (JPG, PNG)</p>
          <div className="mt-6 flex gap-2 text-xs text-slate-500">
            <span className="rounded-full bg-slate-100 px-3 py-1">PyMuPDF / Tesseract OCR</span>
            <span className="rounded-full bg-slate-100 px-3 py-1">Metadata Extraction</span>
            <span className="rounded-full bg-slate-100 px-3 py-1">Phân loại chuyên ngành</span>
          </div>
        </div>
      )}

      {stage === "processing" && (
        <div className="mx-auto max-w-2xl rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
          <div className="mb-6 flex items-center gap-3">
            <LoaderCircle className="animate-spin text-blue-700" />
            <div>
              <p className="font-bold text-slate-900">AI Pipeline đang xử lý</p>
              <p className="text-xs text-slate-500">{file.name}</p>
            </div>
          </div>
          <div className="mb-8 h-2.5 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-gradient-to-r from-blue-600 to-violet-600 transition-all" style={{ width: `${progress}%` }} />
          </div>
          <ol className="space-y-3">
            {STEPS.map((s, i) => {
              const done = step > i;
              const active = step === i;
              return (
                <li
                  key={s.label}
                  className={`flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold ${done ? "bg-emerald-50 text-emerald-700" : active ? "bg-blue-50 text-blue-700" : "bg-slate-50 text-slate-400"}`}
                >
                  {done ? <CheckCircle2 size={18} /> : active ? <LoaderCircle size={18} className="animate-spin" /> : <s.icon size={18} />}
                  <span className="flex-1">
                    {i + 1}. {s.label}
                  </span>
                  <span className="text-xs">{done ? "Hoàn tất" : active ? "Đang chạy…" : "Chờ"}</span>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {stage === "review" && form && (
        <div className="grid gap-6 xl:grid-cols-2">
          {/* Cột trái: tệp gốc */}
          <div className="space-y-4">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3 text-sm font-bold text-slate-800">
                {isImage ? <ImageIcon size={16} /> : <FileText size={16} />} Tệp gốc: <span className="font-medium text-slate-500">{file.name}</span>
              </div>
              <div className="flex min-h-96 items-center justify-center bg-slate-100">
                {isImage ? (
                  <img src={previewUrl} alt="Ảnh bìa" className="max-h-[28rem] object-contain" />
                ) : file.type === "application/pdf" ? (
                  <iframe title="PDF gốc" src={previewUrl} className="h-[28rem] w-full" />
                ) : (
                  <div className="text-center text-slate-500">
                    <FileText size={56} className="mx-auto mb-3 text-blue-400" />
                    <p className="text-sm font-semibold">Tài liệu Word</p>
                    <p className="text-xs">Không xem trước được trên trình duyệt</p>
                  </div>
                )}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-slate-900 p-5 text-xs text-emerald-300 shadow-sm">
              <p className="mb-2 flex items-center gap-2 font-bold uppercase tracking-wide text-slate-400">
                <ScanText size={14} /> Văn bản thô (OCR)
              </p>
              <pre className="whitespace-pre-wrap font-mono leading-relaxed">{ai.raw}</pre>
            </div>
          </div>

          {/* Cột phải: form AI điền sẵn */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <p className="mb-5 flex items-center gap-2 text-sm font-bold text-violet-700">
              <Sparkles size={16} /> Metadata do AI điền sẵn — ngưỡng tin cậy {Math.round(config.confidenceThreshold * 100)}%
            </p>
            <div className="space-y-4">
              <div>
                <label className={labelCls}>Nhan đề {confBadge("title")}</label>
                <input value={form.title} onChange={(e) => set("title", e.target.value)} className={`${inputCls} ${ring("title")}`} />
              </div>
              <div className="grid grid-cols-3 gap-4">
                <div className="col-span-2">
                  <label className={labelCls}>Tác giả {confBadge("author")}</label>
                  <input value={form.author} onChange={(e) => set("author", e.target.value)} className={`${inputCls} ${ring("author")}`} />
                </div>
                <div>
                  <label className={labelCls}>Năm {confBadge("year")}</label>
                  <input type="number" value={form.year} onChange={(e) => set("year", e.target.value)} className={`${inputCls} ${ring("year")}`} />
                </div>
              </div>
              <div>
                <label className={labelCls}>Tóm tắt {confBadge("summary")}</label>
                <textarea rows={3} value={form.summary} onChange={(e) => set("summary", e.target.value)} className={`${inputCls} ${ring("summary")}`} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>Chuyên ngành gợi ý {confBadge("category")}</label>
                  <select
                    value={form.categoryId}
                    onChange={(e) => {
                      const cid = e.target.value;
                      const first = shelves.find((s) => s.categoryId === cid);
                      setForm((f) => ({ ...f, categoryId: cid, shelfCode: first?.code || f.shelfCode }));
                    }}
                    className={`${inputCls} ${ring("category")}`}
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Vị trí kệ gợi ý</label>
                  <select value={form.shelfCode || ""} onChange={(e) => set("shelfCode", e.target.value)} className={inputCls}>
                    {(suggestedShelves.length ? suggestedShelves : shelves).map((s) => (
                      <option key={s.id} value={s.code}>
                        Tầng {s.floor} - Kệ {s.code}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="rounded-2xl bg-slate-50 p-4">
                <label className="mb-3 flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-800">
                  <input type="checkbox" checked={form.hasPhysical} onChange={(e) => set("hasPhysical", e.target.checked)} className="h-4 w-4 accent-blue-700" />
                  Có bản giấy (nhập kho)
                </label>
                {form.hasPhysical && (
                  <div className="grid grid-cols-3 gap-4">
                    <div>
                      <label className={labelCls}>Mã cá biệt (Barcode)</label>
                      <input value={form.barcode} onChange={(e) => set("barcode", e.target.value)} placeholder="VD: TV-100" className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Số bản</label>
                      <input type="number" min={1} value={form.copies} onChange={(e) => set("copies", e.target.value)} className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Giá bìa (đ)</label>
                      <input type="number" min={0} value={form.price} onChange={(e) => set("price", e.target.value)} placeholder="150000" className={inputCls} />
                    </div>
                    {barcodes.length > 0 && (
                      <p className="col-span-3 text-xs text-slate-500">
                        Sẽ tạo {barcodes.length} bản: <span className="font-mono">{barcodes.join(", ")}</span>
                      </p>
                    )}
                  </div>
                )}
              </div>

              {isDocument ? (
                <div>
                  <label className={labelCls}>Cấp độ truy cập tài liệu số</label>
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      { id: "public", t: "Public", d: "Cho phép đọc & tải xuống" },
                      { id: "internal", t: "Internal", d: "Chỉ xem trực tuyến (watermark)" },
                    ].map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => set("access", o.id)}
                        className={`rounded-xl border-2 p-3 text-left transition ${form.access === o.id ? "border-blue-600 bg-blue-50" : "border-slate-200 hover:border-slate-300"}`}
                      >
                        <p className="text-sm font-bold text-slate-900">{o.t}</p>
                        <p className="text-xs text-slate-500">{o.d}</p>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  <TriangleAlert size={14} /> Ảnh bìa chỉ tạo bản ghi sách giấy (không có tài liệu số).
                </p>
              )}
            </div>

            <div className="mt-6 flex justify-end gap-3 border-t border-slate-100 pt-5">
              <button onClick={() => reset()} className={btnSecondary}>
                <RotateCcw size={16} /> Làm lại
              </button>
              <button onClick={publish} className={btnPrimary}>
                <CheckCircle2 size={16} /> Duyệt & Xuất bản
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
