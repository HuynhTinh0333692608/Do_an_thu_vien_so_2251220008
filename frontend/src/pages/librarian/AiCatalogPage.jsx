import { useRef, useState } from "react";
import { Barcode, BookPlus, Camera, CheckCircle2, Cpu, ExternalLink, FileText, FileUp, Globe, Image as ImageIcon, LoaderCircle, RefreshCw, RotateCcw, ScanLine, ScanText, Search, Sparkles, Tags, TriangleAlert } from "lucide-react";
import BarcodeScannerModal from "../../components/BarcodeScannerModal";
import { PageHeader } from "../../components/ui";
import { useLibrary } from "../../context/libraryContext";
import { api } from "../../services/api";
import { btnPrimary, btnSecondary, inputCls, labelCls } from "../../utils/styles";

const STEPS = [
  { label: "OCR & đọc tệp", icon: ScanText },
  { label: "Trích xuất Metadata", icon: Cpu },
  { label: "Phân loại chuyên ngành", icon: Tags },
];

/** Biên mục AI: tải PDF/Word/Ảnh lên /api/ai/analyze → đối chiếu 2 cột → Duyệt & Xuất bản. */
export default function AiCatalogPage() {
  const { categories, shelves, config, actions, run } = useLibrary();
  const [stage, setStage] = useState("idle"); // idle | processing | review
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [drag, setDrag] = useState(false);
  const [ai, setAi] = useState(null);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [manualCover, setManualCover] = useState(null);
  const [manualCoverUrl, setManualCoverUrl] = useState(null);
  const [isbnInput, setIsbnInput] = useState("");
  const [isbnScanOpen, setIsbnScanOpen] = useState(false);
  const [manualIsbnScanOpen, setManualIsbnScanOpen] = useState(false);
  const [refLinks, setRefLinks] = useState([]);
  const [loadingRefs, setLoadingRefs] = useState(false);
  const [verifiedSource, setVerifiedSource] = useState(false);
  const inputRef = useRef(null);
  const manualCoverRef = useRef(null);

  const pickManualCover = (f) => {
    if (!f) return;
    if (manualCoverUrl) URL.revokeObjectURL(manualCoverUrl);
    setManualCover(f);
    setManualCoverUrl(URL.createObjectURL(f));
  };

  const isImage = !!file?.type?.startsWith("image/");
  const isDocument = !!file && !isImage;

  const startManual = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl(null);
    setAi(null);
    setRefLinks([]);
    setVerifiedSource(false);
    setForm({
      title: "",
      author: "",
      isbn: "",
      callNumber: "",
      year: "",
      summary: "",
      categoryId: categories[0]?.id || "",
      shelfId: shelves[0]?.id || "",
      hasPhysical: true,
      barcode: "",
      copies: 1,
      price: "",
      access: "internal",
    });
    setStage("review");
  };

  const startIsbnLookup = async (rawCode) => {
    const clean = String(rawCode ?? isbnInput).trim();
    if (!clean) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl(null);
    setStatusMsg(`Đang tra cứu mã vạch ISBN ${clean} qua Open Library / Google Books & Groq AI...`);
    setStage("processing");
    try {
      const d = await api.post("/ai/lookup-isbn", { isbn: clean });
      setAi(d);
      setRefLinks(d.referenceLinks || []);
      setVerifiedSource(false);
      const firstShelf = d.shelfId || shelves.find((s) => s.categoryId === d.categoryId)?.id || shelves[0]?.id || "";
      setForm({
        title: d.title || "",
        author: d.author || "",
        isbn: d.isbn || clean,
        callNumber: d.callNumber || "",
        year: d.year ? String(d.year) : "",
        summary: d.summary || "",
        categoryId: d.categoryId || categories[0]?.id || "",
        shelfId: firstShelf,
        hasPhysical: true,
        barcode: d.suggestedBarcode || "",
        copies: 1,
        price: "",
        access: "internal",
      });
      setIsbnInput("");
      setStage("review");
    } catch (err) {
      run({ ok: false, message: err.message || "Không tra cứu được mã ISBN." });
      setStage("idle");
    }
  };

  const start = async (f) => {
    if (!f) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const url = URL.createObjectURL(f);
    setFile(f);
    setPreviewUrl(url);
    setStatusMsg("Đang gửi tệp tới AI Pipeline...");
    setStage("processing");

    let res = await run(actions.analyze(f));
    if (!res.ok) {
      URL.revokeObjectURL(url);
      setPreviewUrl(null);
      setFile(null);
      setStage("idle");
      return;
    }

    // Nếu là ảnh bìa và máy chủ đám mây chưa cài Tesseract binary → chạy Tesseract.js OCR ngay trên trình duyệt
    if (f.type.startsWith("image/") && (!res.data.textLength || res.data.textLength === 0)) {
      try {
        setStatusMsg("Đang nhận dạng chữ Tiếng Việt + Tiếng Anh trên ảnh bìa bằng Tesseract.js OCR...");
        const { createWorker } = await import("tesseract.js");
        const worker = await createWorker("vie+eng", 1, {
          logger: (m) => {
            if (m.status === "recognizing text") {
              setStatusMsg(`Đang đọc chữ trên ảnh bìa (${Math.round((m.progress || 0) * 100)}%)...`);
            }
          },
        });
        const { data: ocr } = await worker.recognize(f);
        await worker.terminate();
        const extracted = (ocr?.text || "").trim();
        if (extracted) {
          setStatusMsg("Đang trích xuất Nhan đề, Tác giả & phân loại chuyên ngành...");
          const res2 = await run(actions.analyze(f, extracted));
          if (res2.ok) res = res2;
        }
      } catch {
        /* giữ nguyên kết quả fallback nhập tay */
      }
    }

    const d = res.data;
    setAi(d);
    setRefLinks(d.referenceLinks || []);
    setVerifiedSource(false);
    const firstShelf = d.shelfId || shelves.find((s) => s.categoryId === d.categoryId)?.id || shelves[0]?.id || "";
    setForm({
      title: d.title || "",
      author: d.author || "",
      isbn: d.isbn || "",
      callNumber: d.callNumber || "",
      year: d.year ? String(d.year) : "",
      summary: d.summary || "",
      categoryId: d.categoryId || categories[0]?.id || "",
      shelfId: firstShelf,
      hasPhysical: f.type.startsWith("image/"),
      barcode: d.suggestedBarcode || "",
      copies: 1,
      price: "",
      access: "internal",
    });
    setStage("review");
  };

  const reset = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (manualCoverUrl) URL.revokeObjectURL(manualCoverUrl);
    setStage("idle");
    setFile(null);
    setPreviewUrl(null);
    setManualCover(null);
    setManualCoverUrl(null);
    setAi(null);
    setRefLinks([]);
    setVerifiedSource(false);
    setForm(null);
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

  const refreshRefLinks = async () => {
    if (!form) return;
    const qTitle = (form.title || "").trim();
    const qIsbn = (form.isbn || "").trim();
    if (!qTitle && !qIsbn) return;
    setLoadingRefs(true);
    try {
      const r = await api.post("/ai/reference-links", {
        title: qTitle,
        author: (form.author || "").trim(),
        isbn: qIsbn,
      });
      setRefLinks(r.referenceLinks || []);
    } catch {
      /* giữ nguyên link cũ */
    } finally {
      setLoadingRefs(false);
    }
  };

  const buildFallbackLinks = () => {
    const t = (form?.title || "").trim();
    const a = (form?.author || "").trim();
    const i = (form?.isbn || "").trim();
    const q = [t, a].filter(Boolean).join(" ") || i;
    if (!q) return [];
    const enc = encodeURIComponent(q);
    return [
      {
        label: `Google: "${t || i}" (giới thiệu & tóm tắt)`,
        url: `https://www.google.com/search?q=${encodeURIComponent(`${q} giới thiệu tóm tắt sách`)}`,
        badge: "Google Search",
        desc: "Tìm bài viết, mục lục và review sách trên Google",
      },
      {
        label: "Google Books (Xem thông tin & trích đoạn)",
        url: `https://www.google.com/search?tbm=bks&q=${enc}`,
        badge: "Google Books",
        desc: "Đối chiếu NXB, tác giả, năm xuất bản và mô tả sách",
      },
      {
        label: "Nhà sách Fahasa (Sách tiếng Việt & giá bìa)",
        url: `https://www.fahasa.com/searchengine?q=${encodeURIComponent(t || i)}`,
        badge: "Fahasa VN",
        desc: "Kiểm tra tóm tắt tiếng Việt và giá bìa tại Việt Nam",
      },
    ];
  };

  const displayRefLinks = refLinks.length ? refLinks : buildFallbackLinks();

  const generateStandardCodes = async () => {
    if (!form) return;
    try {
      const qs = new URLSearchParams();
      if (form.categoryId) qs.set("category_id", String(form.categoryId));
      if (form.shelfId) qs.set("shelf_id", String(form.shelfId));
      qs.set("copies", "1");
      if (form.author) qs.set("author", form.author);
      if (form.year) qs.set("year", String(form.year));
      if (form.title) qs.set("title", form.title);
      const r = await api.get(`/books/next-barcode?${qs.toString()}`);
      setForm((f) => ({
        ...f,
        barcode: r.barcodes?.[0] || f.barcode,
        callNumber: r.callNumber || f.callNumber,
      }));
    } catch {
      /* bỏ qua */
    }
  };

  const barcodes = (() => {
    if (!form?.hasPhysical || !form.barcode.trim()) return [];
    const base = form.barcode.trim();
    const n = Math.max(1, Number(form.copies) || 1);
    if (n === 1) return [base];
    const m = base.match(/^(.*?)(\d+)$/);
    if (m) {
      const prefix = m[1];
      const start = parseInt(m[2], 10);
      const width = m[2].length;
      return Array.from({ length: n }, (_, i) => `${prefix}${String(start + i).padStart(width, "0")}`);
    }
    return Array.from({ length: n }, (_, i) => `${base}-${String(i + 1).padStart(2, "0")}`);
  })();

  const publish = async () => {
    if (!form.title.trim()) return run({ ok: false, message: "Vui lòng nhập Nhan đề." });
    if (form.hasPhysical && (!form.barcode.trim() || !(Number(form.price) > 0) || !form.shelfId))
      return run({ ok: false, message: "Bản giấy cần vị trí kệ, Mã cá biệt (Barcode) và Giá bìa hợp lệ." });
    if (!form.hasPhysical && !isDocument) return run({ ok: false, message: "Ảnh bìa chỉ dùng để biên mục sách giấy — hãy bật “Có bản giấy”." });

    const fd = new FormData();
    fd.append("title", form.title.trim());
    fd.append("author", form.author.trim());
    if (form.isbn?.trim()) fd.append("isbn", form.isbn.trim());
    if (form.callNumber?.trim()) fd.append("call_number", form.callNumber.trim());
    if (form.year) fd.append("year", form.year);
    fd.append("summary", form.summary.trim());
    if (form.categoryId) fd.append("category_id", String(form.categoryId));
    if (form.hasPhysical) {
      fd.append("shelf_id", String(form.shelfId));
      fd.append("price", String(Number(form.price) || 0));
      fd.append("barcodes", barcodes.join(","));
    }
    if (isDocument) {
      fd.append("access_level", form.access);
      if (form.access === "restricted") fd.append("digital_price", String(Number(form.digitalPrice) || 20000));
      fd.append("file", file);
    } else if (isImage) {
      fd.append("cover", file);
    } else if (manualCover) {
      fd.append("cover", manualCover);
    }

    setSaving(true);
    const res = await run(actions.publishBook(fd));
    setSaving(false);
    if (res.ok) {
      run({ ok: true, message: `Đã duyệt & xuất bản "${form.title.trim()}".` });
      reset();
    }
  };

  const suggestedShelves = shelves.filter((s) => s.categoryId === Number(form?.categoryId));

  return (
    <div className="p-4 sm:p-8">
      <PageHeader title="Biên mục AI" subtitle="Tải PDF, Word (.docx) hoặc ảnh bìa/mục lục — hệ thống tự trích xuất metadata để đối chiếu và xuất bản." />

      {stage === "idle" && (
        <div className="space-y-6">
          {/* Thanh quy trình 3 bước hiện đại */}
          <div className="grid gap-3 rounded-2xl border border-red-100 bg-gradient-to-r from-red-50/80 via-white to-amber-50/60 p-4 shadow-xs sm:grid-cols-3">
            {[
              { n: "01", t: "Chọn 1 trong 3 cách nhập", d: "Tải tệp/Ảnh bìa · Quét mã vạch ISBN · Nhập tay" },
              { n: "02", t: "AI trích xuất & đối chiếu", d: "Groq Vision/LLM + Open Library + Google Books" },
              { n: "03", t: "Sinh 3 lớp mã & Xuất bản", d: "Tự sinh ISBN, DDC xếp giá & Mã cá biệt DAU" },
            ].map((s) => (
              <div key={s.n} className="flex items-start gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-red-700 font-mono text-xs font-extrabold text-white shadow-xs">
                  {s.n}
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-slate-900">{s.t}</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">{s.d}</p>
                </div>
              </div>
            ))}
          </div>

          {/* 3 phương thức biên mục cân đối, đẹp mắt */}
          <div className="grid gap-5 lg:grid-cols-3">
            {/* Cách 1: Kéo thả PDF / Word / Ảnh bìa */}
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
              className={`group flex cursor-pointer flex-col justify-between rounded-3xl border-2 border-dashed p-6 transition ${
                drag
                  ? "border-red-600 bg-red-50/80 shadow-md"
                  : "border-red-200 bg-white hover:border-red-400 hover:bg-red-50/30 hover:shadow-md"
              }`}
            >
              <input ref={inputRef} type="file" hidden accept=".pdf,.doc,.docx,image/*" onChange={(e) => start(e.target.files?.[0])} />
              <div>
                <div className="mb-4 flex items-center justify-between">
                  <span className="rounded-2xl bg-gradient-to-br from-red-700 to-rose-600 p-3 text-white shadow-md shadow-red-700/20">
                    <FileUp size={24} />
                  </span>
                  <span className="rounded-full bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-700 ring-1 ring-red-200">
                    Cách 1 · Phổ biến
                  </span>
                </div>
                <h3 className="text-base font-extrabold text-slate-900">Tải PDF, Word hoặc Ảnh bìa</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                  Kéo thả tệp vào đây hoặc bấm chọn. <b>Groq Vision AI</b> tự đọc bìa sách giấy (JPG/PNG) hoặc phân tích nội dung tệp số (PDF, .docx).
                </p>
              </div>
              <div className="mt-5 space-y-3">
                <div className="flex flex-wrap gap-1.5 text-[11px] text-slate-600">
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium">PDF / Word</span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium">Ảnh bìa OCR</span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium">Groq Vision</span>
                </div>
                <div className="flex items-center justify-center gap-2 rounded-xl bg-red-700 py-2.5 text-xs font-bold text-white transition group-hover:bg-red-800">
                  <FileUp size={15} /> Chọn tệp hoặc kéo thả vào đây
                </div>
              </div>
            </div>

            {/* Cách 2 (MỚI): Quét mã vạch ngang ISBN / QR → AI tự tra cứu dữ liệu */}
            <div className="flex flex-col justify-between rounded-3xl border border-indigo-200/90 bg-gradient-to-b from-indigo-50/50 via-white to-white p-6 shadow-sm transition hover:border-indigo-300 hover:shadow-md">
              <div>
                <div className="mb-4 flex items-center justify-between">
                  <span className="rounded-2xl bg-gradient-to-br from-indigo-600 to-blue-600 p-3 text-white shadow-md shadow-indigo-600/20">
                    <Barcode size={24} />
                  </span>
                  <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 ring-1 ring-indigo-200">
                    Cách 2 · Mới · Siêu nhanh
                  </span>
                </div>
                <h3 className="text-base font-extrabold text-slate-900">Quét mã vạch ngang (ISBN / QR)</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                  Dùng camera điện thoại/webcam quét mã vạch ngang sau bìa sách (<b>ISBN-13 / EAN-13</b>) hoặc nhập số ISBN — AI tự tra cứu tên sách, tác giả, tóm tắt & xếp kệ.
                </p>
              </div>
              <div className="mt-5 space-y-2.5">
                <button
                  type="button"
                  onClick={() => setIsbnScanOpen(true)}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-700"
                >
                  <Camera size={15} /> Mở Camera quét mã vạch ngang
                </button>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    startIsbnLookup();
                  }}
                  className="flex gap-1.5"
                >
                  <div className="relative flex-1">
                    <ScanLine size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      value={isbnInput}
                      onChange={(e) => setIsbnInput(e.target.value)}
                      placeholder="Hoặc gõ ISBN: 9780132350884"
                      className={`${inputCls} !py-2 !pl-8 !text-xs font-mono`}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={!isbnInput.trim()}
                    className={`${btnSecondary} !px-3 !py-2 !text-xs shrink-0`}
                  >
                    <Search size={14} /> Tìm
                  </button>
                </form>
              </div>
            </div>

            {/* Cách 3: Nhập thủ công sách giấy truyền thống */}
            <div className="flex flex-col justify-between rounded-3xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-slate-300 hover:shadow-md">
              <div>
                <div className="mb-4 flex items-center justify-between">
                  <span className="rounded-2xl bg-slate-900 p-3 text-white shadow-md shadow-slate-900/15">
                    <BookPlus size={24} />
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600">
                    Cách 3 · Sách nội bộ
                  </span>
                </div>
                <h3 className="text-base font-extrabold text-slate-900">Nhập thủ công sách giấy</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                  Dành cho giáo trình lưu hành nội bộ trường, đồ án hoặc sách cũ không có tệp số hay mã vạch ISBN. Vẫn hỗ trợ tải ảnh bìa và tự sinh 3 lớp mã sách chuẩn DAU.
                </p>
              </div>
              <div className="mt-5 space-y-3">
                <div className="flex flex-wrap gap-1.5 text-[11px] text-slate-500">
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium">Giáo trình nội bộ</span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium">Tự sinh mã DDC/ĐKCB</span>
                </div>
                <button
                  type="button"
                  onClick={startManual}
                  className={`${btnSecondary} w-full !py-2.5 !text-xs font-bold`}
                >
                  <BookPlus size={15} /> Mở biểu mẫu nhập thủ công
                </button>
              </div>
            </div>
          </div>

          {isbnScanOpen && (
            <BarcodeScannerModal
              title="Quét mã vạch ngang (ISBN / EAN-13) sau bìa sách"
              wideBox
              onScan={(code) => {
                setIsbnInput(code);
                startIsbnLookup(code);
              }}
              onClose={() => setIsbnScanOpen(false)}
            />
          )}
        </div>
      )}

      {stage === "processing" && (
        <div className="mx-auto max-w-2xl rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
          <div className="mb-6 flex items-center gap-3">
            <LoaderCircle className="animate-spin text-blue-700" />
            <div>
              <p className="font-bold text-slate-900">AI Pipeline đang phân tích tệp</p>
              <p className="text-xs text-slate-500">{statusMsg || file?.name}</p>
            </div>
          </div>
          <ol className="space-y-3">
            {STEPS.map((s, i) => (
              <li key={s.label} className="flex items-center gap-3 rounded-xl bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-700">
                <s.icon size={18} />
                <span>
                  {i + 1}. {s.label}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {stage === "review" && form && (
        <div className="grid gap-6 xl:grid-cols-2">
          <div className="space-y-4">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3 text-sm font-bold text-slate-800">
                {isImage ? <ImageIcon size={16} /> : <FileText size={16} />} {file ? "Tệp gốc:" : "Chế độ:"}{" "}
                <span className="font-medium text-slate-500">{file ? file.name : "Biên mục thủ công sách giấy (không có tệp đính kèm)"}</span>
              </div>
              <div className="flex min-h-96 items-center justify-center bg-slate-100">
                {!file ? (
                  <div className="flex w-full flex-col items-center justify-center p-8 text-center">
                    <input
                      ref={manualCoverRef}
                      type="file"
                      hidden
                      accept="image/*"
                      onChange={(e) => pickManualCover(e.target.files?.[0])}
                    />
                    {manualCoverUrl ? (
                      <div className="space-y-4">
                        <img src={manualCoverUrl} alt="Ảnh bìa thủ công" className="mx-auto max-h-80 rounded-xl object-contain shadow-md" />
                        <div className="flex justify-center gap-2">
                          <button type="button" onClick={() => manualCoverRef.current?.click()} className={`${btnSecondary} !py-1.5 !text-xs`}>
                            <ImageIcon size={14} /> Đổi ảnh bìa
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              URL.revokeObjectURL(manualCoverUrl);
                              setManualCover(null);
                              setManualCoverUrl(null);
                            }}
                            className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                          >
                            Xóa ảnh
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div
                        onClick={() => manualCoverRef.current?.click()}
                        className="flex w-full max-w-sm cursor-pointer flex-col items-center rounded-2xl border-2 border-dashed border-red-200 bg-white p-8 transition hover:border-red-400 hover:bg-red-50/40"
                      >
                        <span className="mb-3 rounded-2xl bg-red-50 p-3.5 text-red-700">
                          <ImageIcon size={28} />
                        </span>
                        <p className="text-sm font-bold text-slate-800">Tải ảnh bìa cuốn sách (tùy chọn)</p>
                        <p className="mt-1 text-xs text-slate-500">Bấm để chọn ảnh bìa JPG/PNG giúp độc giả dễ nhận diện sách giấy trên kệ</p>
                      </div>
                    )}
                  </div>
                ) : isImage ? (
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
            {ai && (
              <div className="rounded-2xl border border-slate-200 bg-slate-900 p-5 text-xs text-emerald-300 shadow-sm">
                <p className="mb-2 flex items-center gap-2 font-bold uppercase tracking-wide text-slate-400">
                  <ScanText size={14} /> Văn bản thô trích xuất ({ai.textLength || 0} ký tự)
                </p>
                <pre className="max-h-60 overflow-auto whitespace-pre-wrap font-mono leading-relaxed">
                  {ai.rawText || "(Không trích xuất được văn bản)"}
                </pre>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <p className="mb-4 flex items-center gap-2 text-sm font-bold text-red-700">
              <Sparkles size={16} />{" "}
              {ai
                ? `Metadata AI điền sẵn — ngưỡng tin cậy ${Math.round(config.confidenceThreshold * 100)}%`
                : "Nhập thông tin sách giấy truyền thống (Thủ công)"}
            </p>
            {ai?.notes?.length > 0 && (
              <div className="mb-4 space-y-1 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                {ai.notes.map((n, i) => (
                  <p key={i} className="flex items-start gap-2">
                    <TriangleAlert size={14} className="mt-0.5 shrink-0" /> {n}
                  </p>
                ))}
              </div>
            )}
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
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className={`${labelCls} !mb-0`}>Mã ISBN (10 / 13 số)</label>
                    <button
                      type="button"
                      onClick={() => setManualIsbnScanOpen(true)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-700 hover:underline"
                      title="Quét mã vạch chỉ để điền số ISBN, không tự suy diễn các ô khác"
                    >
                      <Camera size={12} /> Quét lấy số ISBN
                    </button>
                  </div>
                  <input value={form.isbn || ""} onChange={(e) => set("isbn", e.target.value)} placeholder="VD: 9786043123456" className={`${inputCls} font-mono`} />
                </div>
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className={`${labelCls} !mb-0`}>Ký hiệu xếp giá (DDC)</label>
                    <button type="button" onClick={generateStandardCodes} className="text-[11px] font-bold text-red-700 hover:underline">
                      Tự sinh mã chuẩn
                    </button>
                  </div>
                  <input value={form.callNumber || ""} onChange={(e) => set("callNumber", e.target.value)} placeholder="VD: 006.3 NGU 2024" className={`${inputCls} font-mono font-bold`} />
                </div>
              </div>
              {manualIsbnScanOpen && (
                <BarcodeScannerModal
                  title="Quét mã vạch lấy số ISBN (chỉ điền số, không suy diễn)"
                  wideBox
                  onScan={(code) => {
                    const onlyIsbn = String(code || "").replace(/[^0-9Xx]/g, "").toUpperCase();
                    set("isbn", onlyIsbn || code);
                  }}
                  onClose={() => setManualIsbnScanOpen(false)}
                />
              )}
              <div>
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <label className={`${labelCls} !mb-0`}>Tóm tắt {confBadge("summary")}</label>
                  {ai?.summarySourceLabel && (
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        ai.summarySource === "google_books" || ai.summarySource === "open_library"
                          ? "bg-emerald-100 text-emerald-800"
                          : ai.summarySource === "ai_inferred"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-indigo-100 text-indigo-800"
                      }`}
                    >
                      Nguồn: {ai.summarySourceLabel}
                    </span>
                  )}
                </div>
                <textarea rows={6} value={form.summary} onChange={(e) => set("summary", e.target.value)} className={`${inputCls} leading-relaxed ${ring("summary")}`} />
              </div>

              {/* Ô nguồn web đối chiếu gọn gàng: link trang sách trực tiếp (1 dòng mảnh) + hàng chip tra cứu nhanh */}
              {(() => {
                const searchBadges = new Set(["Google Search", "Google Books", "Fahasa VN", "Goodreads", "Google"]);
                const directLinks = displayRefLinks.filter((lk) => !searchBadges.has(lk.badge));
                const searchLinks = displayRefLinks.filter((lk) => searchBadges.has(lk.badge));
                return (
                  <div className="rounded-xl border border-sky-200/80 bg-sky-50/50 p-3">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-sky-900">
                        <Globe size={13} className="text-sky-700" />
                        Nguồn đối chiếu nội dung
                      </div>
                      <button
                        type="button"
                        disabled={loadingRefs || (!form.title?.trim() && !form.isbn?.trim())}
                        onClick={refreshRefLinks}
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-sky-700 transition hover:bg-sky-100 disabled:opacity-50"
                      >
                        <RefreshCw size={11} className={loadingRefs ? "animate-spin" : ""} />
                        {loadingRefs ? "Đang tìm…" : "Tìm lại"}
                      </button>
                    </div>

                    {directLinks.length > 0 && (
                      <div className="mb-2 space-y-1">
                        {directLinks.map((lk, idx) => (
                          <a
                            key={idx}
                            href={lk.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="group flex items-center justify-between gap-2 rounded-lg border border-sky-100 bg-white px-2.5 py-1.5 text-xs transition hover:border-sky-300 hover:bg-sky-50/70"
                            title={lk.desc || lk.label}
                          >
                            <div className="flex min-w-0 flex-1 items-center gap-1.5">
                              <span className="shrink-0 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200/70">
                                {lk.badge}
                              </span>
                              <span className="truncate font-medium text-slate-800 group-hover:text-sky-800">{lk.label}</span>
                            </div>
                            <ExternalLink size={12} className="shrink-0 text-sky-600" />
                          </a>
                        ))}
                      </div>
                    )}

                    {searchLinks.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-medium text-slate-500">Tra thêm:</span>
                        {searchLinks.map((lk, idx) => (
                          <a
                            key={idx}
                            href={lk.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-sky-800 transition hover:border-sky-400 hover:bg-sky-100"
                            title={lk.desc || lk.label}
                          >
                            {lk.badge}
                            <ExternalLink size={10} />
                          </a>
                        ))}
                      </div>
                    ) : (
                      !directLinks.length && (
                        <p className="text-[11px] text-slate-500">Nhập Nhan đề hoặc Mã ISBN để tự sinh link đối chiếu nội dung.</p>
                      )
                    )}

                    <label className="mt-2 flex cursor-pointer items-center gap-1.5 border-t border-sky-100 pt-2 text-[11px] font-semibold text-sky-900">
                      <input
                        type="checkbox"
                        checked={verifiedSource}
                        onChange={(e) => setVerifiedSource(e.target.checked)}
                        className="h-3.5 w-3.5 accent-emerald-600"
                      />
                      <span>Đã đối chiếu tóm tắt AI khớp với nội dung sách</span>
                    </label>
                  </div>
                );
              })()}
              <div className={`grid gap-4 ${isDocument ? "grid-cols-1" : "grid-cols-2"}`}>
                <div>
                  <label className={labelCls}>Chuyên ngành gợi ý {confBadge("category")}</label>
                  <select
                    value={form.categoryId}
                    onChange={(e) => {
                      const cid = Number(e.target.value);
                      const first = shelves.find((s) => s.categoryId === cid);
                      setForm((f) => ({ ...f, categoryId: cid, shelfId: first?.id || f.shelfId }));
                    }}
                    className={`${inputCls} ${ring("category")}`}
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                {!isDocument && (
                  <div>
                    <label className={labelCls}>Vị trí kệ gợi ý</label>
                    <select value={form.shelfId} onChange={(e) => set("shelfId", Number(e.target.value))} className={inputCls}>
                      {!shelves.length && <option value="">Chưa có kệ (tạo ở Admin)</option>}
                      {(suggestedShelves.length ? suggestedShelves : shelves).map((s) => (
                        <option key={s.id} value={s.id}>
                          Tầng {s.floor} - Kệ {s.code}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {!isDocument ? (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-bold text-emerald-900">
                      Sách giấy truyền thống (có đặt lịch mượn bản giấy — không có bản đọc số)
                    </p>
                    <button type="button" onClick={generateStandardCodes} className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-emerald-700">
                      Tự sinh mã ĐKCB chuẩn
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-4">
                    <div>
                      <label className={labelCls}>Mã cá biệt (ĐKCB)</label>
                      <input value={form.barcode} onChange={(e) => set("barcode", e.target.value)} placeholder="DAU-CNTT-K01-0001" className={`${inputCls} font-mono text-xs`} />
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
                      <p className="col-span-3 text-xs text-slate-600">
                        Sẽ tạo {barcodes.length} bản: <span className="font-mono">{barcodes.join(", ")}</span>
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-3 rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4">
                  <p className="text-xs font-semibold text-indigo-900">
                    Tài liệu số (PDF / Word): Không cần nhập số lượng bản giấy và không mở đặt mượn sách giấy — độc giả đọc trực tuyến theo cấp bản quyền bên dưới.
                  </p>
                  <label className={labelCls}>Cấp độ phân quyền tài liệu số (3 mức)</label>
                  <div className="grid gap-3 sm:grid-cols-3">
                    {[
                      { id: "public", t: "Công khai nội bộ", d: "Đọc toàn văn có Watermark & cho tải" },
                      { id: "restricted", t: "Hạn chế (10 trang đầu)", d: "Sinh viên xem 10 trang đầu, có thể mua hoặc dùng lượt thưởng; GV/Thủ thư xem đủ" },
                      { id: "internal", t: "Lưu hành nội bộ", d: "Đọc toàn văn trực tuyến có Watermark, chặn tải" },
                    ].map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => set("access", o.id)}
                        className={`rounded-xl border-2 bg-white p-3 text-left transition ${form.access === o.id ? "border-blue-600 bg-blue-50" : "border-slate-200 hover:border-slate-300"}`}
                      >
                        <p className="text-sm font-bold text-slate-900">{o.t}</p>
                        <p className="text-xs text-slate-500">{o.d}</p>
                      </button>
                    ))}
                  </div>
                  {form.access === "restricted" && (
                    <div className="pt-2">
                      <label className={labelCls}>Giá mở khóa đọc toàn văn cho sinh viên (VNĐ)</label>
                      <input
                        type="number"
                        min={0}
                        step={5000}
                        value={form.digitalPrice ?? 20000}
                        onChange={(e) => set("digitalPrice", e.target.value)}
                        placeholder="20000"
                        className={inputCls}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="mt-6 flex justify-end gap-3 border-t border-slate-100 pt-5">
              <button onClick={reset} disabled={saving} className={btnSecondary}>
                <RotateCcw size={16} /> Làm lại
              </button>
              <button onClick={publish} disabled={saving} className={btnPrimary}>
                {saving ? <LoaderCircle size={16} className="animate-spin" /> : <CheckCircle2 size={16} />} Duyệt & Xuất bản
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
