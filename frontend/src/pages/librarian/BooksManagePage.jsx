import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowUpDown, BookMarked, BookOpen, CheckCircle2, Eye, EyeOff, FileCheck2, FileText, MapPin, Pencil, Plus, QrCode, Save, Search, Trash2, XCircle } from "lucide-react";
import { QrLabelsModal } from "../../components/BookExtraModals";
import { EmptyState, Modal, PageHeader, Pill, Tabs } from "../../components/ui";
import { useLibrary } from "../../context/libraryContext";
import { api, assetUrl } from "../../services/api";
import { ACCESS_META, formatVND } from "../../utils/helpers";
import { btnPrimary, btnSecondary, COPY_STATUS_STYLE, inputCls, labelCls } from "../../utils/styles";

/** Quản lý kho sách: Sách giấy truyền thống, Sách bản số và Duyệt tài liệu số do độc giả đóng góp. */
export default function BooksManagePage({ onRead }) {
  const { books, categories, shelves, actions, run, notify } = useLibrary();
  const [tab, setTab] = useState("physical"); // physical | digital | submissions
  const [q, setQ] = useState("");
  const [catFilter, setCatFilter] = useState("all");
  const [shelfFilter, setShelfFilter] = useState("all");
  const [sortBy, setSortBy] = useState("shelf"); // shelf | title | newest | available
  const [editing, setEditing] = useState(null);
  const [copiesBook, setCopiesBook] = useState(null);
  const [submissions, setSubmissions] = useState([]);
  const [reviewingId, setReviewingId] = useState(null);
  const [subPrices, setSubPrices] = useState({});

  const loadSubmissions = useCallback(async () => {
    try {
      const rows = await api.get("/books/submissions/pending");
      setSubmissions(rows || []);
    } catch {
      /* bỏ qua */
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    api
      .get("/books/submissions/pending")
      .then((rows) => !cancelled && setSubmissions(rows || []))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const pendingCount = useMemo(() => submissions.filter((s) => s.approvalStatus === "PENDING").length, [submissions]);

  const reviewSub = async (sub, action) => {
    setReviewingId(sub.id);
    try {
      const priceVal = subPrices[sub.id] !== undefined ? Number(subPrices[sub.id]) || 0 : sub.digitalPrice || 20000;
      const res = await api.post(`/books/submissions/${sub.id}/review`, {
        action,
        accessLevel: sub.access || "internal",
        digitalPrice: sub.access === "restricted" ? priceVal : 0,
      });
      notify(res.message, "success");
      await loadSubmissions();
      await actions.refresh();
    } catch (e) {
      notify(e.message, "error");
    } finally {
      setReviewingId(null);
    }
  };

  const catName = (id) => categories.find((c) => c.id === id)?.name || "—";

  const physicalBooks = useMemo(() => books.filter((b) => !b.hasDigital || b.counts.total > 0), [books]);
  const digitalBooks = useMemo(() => books.filter((b) => b.hasDigital), [books]);

  const list = useMemo(() => {
    const shelfById = new Map(shelves.map((s) => [s.id, s]));
    const base = tab === "physical" ? physicalBooks : digitalBooks;
    const filtered = base.filter((b) => {
      if (catFilter !== "all" && String(b.categoryId || "") !== catFilter) return false;
      if (tab === "physical" && shelfFilter !== "all" && String(b.shelfId || "") !== shelfFilter) return false;
      if (!q.trim()) return true;
      return `${b.code} ${b.title} ${b.author} ${b.shelfLabel || ""}`.toLowerCase().includes(q.toLowerCase());
    });

    const sorted = [...filtered];
    if (tab === "physical" && sortBy === "shelf") {
      sorted.sort((a, b) => {
        const sa = shelfById.get(a.shelfId);
        const sb = shelfById.get(b.shelfId);
        const fa = sa?.floor ?? 999;
        const fb = sb?.floor ?? 999;
        if (fa !== fb) return fa - fb;
        const aa = (sa?.aisle || "").localeCompare(sb?.aisle || "", "vi");
        if (aa !== 0) return aa;
        const ca = (sa?.code || "ZZZ").localeCompare(sb?.code || "ZZZ", "vi");
        if (ca !== 0) return ca;
        return a.title.localeCompare(b.title, "vi");
      });
    } else if (sortBy === "title") {
      sorted.sort((a, b) => a.title.localeCompare(b.title, "vi"));
    } else if (sortBy === "available") {
      sorted.sort((a, b) => (b.counts?.available || 0) - (a.counts?.available || 0));
    } else {
      sorted.sort((a, b) => b.id - a.id);
    }
    return sorted;
  }, [tab, physicalBooks, digitalBooks, catFilter, shelfFilter, q, sortBy, shelves]);

  return (
    <div className="p-4 sm:p-8">
      <PageHeader
        title="Quản lý sách"
        subtitle={`${physicalBooks.length} đầu sách giấy truyền thống · ${digitalBooks.length} tài liệu bản số · ${pendingCount} tài liệu độc giả chờ duyệt.`}
      />

      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "physical", label: "Sách giấy truyền thống", icon: BookMarked, badge: physicalBooks.length },
          { id: "digital", label: "Sách bản số (PDF / Word)", icon: FileText, badge: digitalBooks.length },
          { id: "submissions", label: "Duyệt tài liệu độc giả", icon: FileCheck2, badge: pendingCount },
        ]}
      />

      {tab === "submissions" ? (
        <div className="space-y-3">
          {submissions.length === 0 ? (
            <EmptyState icon={FileCheck2} title="Chưa có tài liệu đóng góp từ độc giả" desc="Khi sinh viên hoặc giảng viên gửi báo cáo/tài liệu số, danh sách chờ duyệt sẽ hiển thị tại đây." />
          ) : (
            submissions.map((s) => {
              const acc = ACCESS_META[s.access] || ACCESS_META.internal;
              const isPending = s.approvalStatus === "PENDING";
              return (
                <div key={s.id} className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-400">{s.code}</span>
                      <p className="font-bold text-slate-900">{s.title}</p>
                      <Pill className={acc.cls}>{acc.short}</Pill>
                      <Pill className={s.approvalStatus === "APPROVED" ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : s.approvalStatus === "REJECTED" ? "bg-rose-50 text-rose-700 ring-rose-200" : "bg-amber-50 text-amber-700 ring-amber-200"}>
                        {s.approvalStatus === "APPROVED" ? "Đã duyệt" : s.approvalStatus === "REJECTED" ? "Đã từ chối" : "Chờ duyệt"}
                      </Pill>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Người gửi: <b>{s.submitterName}</b> ({s.submitterCode}{s.submitterClass ? ` · ${s.submitterClass}` : ""}) · Tệp: {s.fileName}
                    </p>
                    {s.summary && <p className="mt-1 line-clamp-2 text-xs text-slate-600">{s.summary}</p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {s.access === "restricted" && isPending && (
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="text-slate-500">Giá mở khóa:</span>
                        <input
                          type="number"
                          min={0}
                          step={5000}
                          value={subPrices[s.id] ?? (s.digitalPrice || 20000)}
                          onChange={(e) => setSubPrices((m) => ({ ...m, [s.id]: e.target.value }))}
                          className="w-24 rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold"
                        />
                        <span className="text-slate-400">đ</span>
                      </div>
                    )}
                    <button onClick={() => onRead(s)} className={`${btnSecondary} !px-3 !py-1.5 !text-xs`}>
                      <BookOpen size={14} /> Xem trước
                    </button>
                    {isPending && (
                      <>
                        <button disabled={reviewingId === s.id} onClick={() => reviewSub(s, "APPROVE")} className={`${btnPrimary} !px-3 !py-1.5 !text-xs`}>
                          <CheckCircle2 size={14} /> Phê duyệt & Xuất bản
                        </button>
                        <button disabled={reviewingId === s.id} onClick={() => reviewSub(s, "REJECT")} className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100">
                          <XCircle size={14} /> Từ chối
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        <>
      {/* Thanh tìm kiếm, lọc kệ / chuyên ngành & sắp xếp trật tự */}
      <div className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-red-100 bg-white p-4 shadow-sm">
        <div className="relative min-w-56 flex-1">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm theo mã, nhan đề, tác giả…" className={`${inputCls} !pl-10`} />
        </div>

        <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className={`${inputCls} !w-auto min-w-44`}>
          <option value="all">Tất cả chuyên ngành</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        {tab === "physical" && (
          <select value={shelfFilter} onChange={(e) => setShelfFilter(e.target.value)} className={`${inputCls} !w-auto min-w-48`}>
            <option value="all">Tất cả vị trí kệ</option>
            {shelves.map((s) => (
              <option key={s.id} value={s.id}>
                Tầng {s.floor}
                {s.aisle ? ` - Dãy ${s.aisle}` : ""} - Kệ {s.code}
              </option>
            ))}
          </select>
        )}

        <div className="flex items-center gap-1.5">
          <ArrowUpDown size={15} className="text-red-700" />
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className={`${inputCls} !w-auto`}>
            {tab === "physical" && <option value="shelf">Sắp xếp: Thứ tự Kệ (Tầng → Dãy → Kệ)</option>}
            <option value="title">Sắp xếp: Nhan đề (A → Z)</option>
            <option value="newest">Sắp xếp: Mới cập nhật</option>
            {tab === "physical" && <option value="available">Sắp xếp: Số bản có sẵn</option>}
          </select>
        </div>
      </div>

      {list.length ? (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">{tab === "physical" ? "Sách giấy" : "Tài liệu số"}</th>
                <th className="px-4 py-3">{tab === "physical" ? "Vị trí kệ & Chuyên ngành" : "Chuyên ngành"}</th>
                <th className="px-4 py-3">{tab === "physical" ? "Bản sao & Giá bìa" : "Cấp bản quyền số"}</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.map((b) => (
                <tr key={b.id} className="transition hover:bg-red-50/20">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      {tab === "physical" && (
                        <div className="h-12 w-9 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-red-50">
                          {b.coverUrl ? (
                            <img src={assetUrl(b.coverUrl)} alt={b.title} className="h-full w-full object-cover" />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-red-700">
                              <BookMarked size={16} />
                            </div>
                          )}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-bold text-slate-900">{b.title}</p>
                          {!b.isVisible && <Pill className="bg-slate-100 text-slate-500 ring-slate-200">Đang ẩn</Pill>}
                        </div>
                        <p className="text-xs text-slate-500">
                          <span className="font-mono font-semibold text-red-700">{b.code}</span> · {[b.author, b.year].filter(Boolean).join(" · ")}
                          {tab === "digital" && b.fileName ? ` · ${b.fileName}` : ""}
                        </p>
                      </div>
                    </div>
                  </td>

                  <td className="px-4 py-3 text-xs">
                    {tab === "physical" ? (
                      <>
                        <p className="flex items-center gap-1 font-bold text-slate-800">
                          <MapPin size={13} className="text-red-600" /> {b.shelfLabel}
                        </p>
                        <p className="mt-0.5 text-slate-500">{catName(b.categoryId)}</p>
                      </>
                    ) : (
                      <Pill className="bg-red-50 text-red-700 ring-red-200">{catName(b.categoryId)}</Pill>
                    )}
                  </td>

                  <td className="px-4 py-3 text-xs">
                    {tab === "physical" ? (
                      b.counts.total > 0 ? (
                        <button onClick={() => setCopiesBook(b.id)} className="inline-flex items-center gap-1.5 rounded-xl bg-red-50 px-3 py-1.5 font-bold text-red-700 transition hover:bg-red-100">
                          <QrCode size={13} /> {b.counts.available}/{b.counts.total} có sẵn · {formatVND(b.price)}
                        </button>
                      ) : (
                        <button onClick={() => setCopiesBook(b.id)} className="font-semibold text-slate-500 hover:text-red-700">
                          + Thêm bản giấy
                        </button>
                      )
                    ) : (
                      <button
                        onClick={() => onRead(b)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 transition hover:bg-red-100"
                      >
                        <BookOpen size={13} /> {(ACCESS_META[b.access] || ACCESS_META.internal).short} (Đọc thử)
                      </button>
                    )}
                  </td>

                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button
                        title={b.isVisible ? "Ẩn tài liệu khỏi độc giả" : "Hiển thị lại cho độc giả"}
                        onClick={() => run(actions.toggleBookVisibility(b.id))}
                        className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                      >
                        {b.isVisible ? <Eye size={16} /> : <EyeOff size={16} />}
                      </button>
                      <button title="Sửa" onClick={() => setEditing(b)} className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-red-700">
                        <Pencil size={16} />
                      </button>
                      <button
                        title="Xóa"
                        onClick={() => window.confirm(`Xóa "${b.title}"?`) && run(actions.deleteBook(b.id))}
                        className="rounded-lg p-2 text-rose-600 transition hover:bg-rose-50"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState
          icon={tab === "physical" ? BookMarked : FileText}
          title={tab === "physical" ? "Chưa có sách giấy nào phù hợp" : "Chưa có tài liệu bản số nào phù hợp"}
          hint="Vào mục Biên mục AI để thêm sách giấy (tải ảnh bìa / nhập thủ công) hoặc tài liệu số (tải file PDF / Word)."
        />
      )}
        </>
      )}

      {editing && <EditBookModal book={editing} categories={categories} shelves={shelves} onClose={() => setEditing(null)} />}
      {copiesBook && <CopiesModal book={books.find((b) => b.id === copiesBook)} onClose={() => setCopiesBook(null)} />}
    </div>
  );
}

function EditBookModal({ book, categories, shelves, onClose }) {
  const { actions, run } = useLibrary();
  const [f, setF] = useState({
    title: book.title,
    author: book.author || "",
    year: book.year ? String(book.year) : "",
    summary: book.summary || "",
    categoryId: book.categoryId || "",
    shelfId: book.shelfId || "",
    price: book.price || 0,
    access: book.access || "internal",
  });
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));
  const save = async () => {
    const r = await run(
      actions.updateBook(book.id, {
        title: f.title,
        author: f.author,
        year: f.year ? Number(f.year) : null,
        summary: f.summary,
        categoryId: f.categoryId ? Number(f.categoryId) : null,
        shelfId: f.shelfId ? Number(f.shelfId) : null,
        price: Number(f.price) || 0,
        access: book.hasDigital ? f.access : null,
      }),
    );
    if (r.ok) {
      run({ ok: true, message: "Đã cập nhật sách." });
      onClose();
    }
  };
  return (
    <Modal
      title="Sửa thông tin sách"
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose} className={btnSecondary}>
            Hủy
          </button>
          <button onClick={save} className={btnPrimary}>
            <Save size={16} /> Lưu
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label className={labelCls}>Nhan đề</label>
          <input value={f.title} onChange={(e) => set("title", e.target.value)} className={inputCls} />
        </div>
        <div className="grid grid-cols-3 gap-4">
          <div className="col-span-2">
            <label className={labelCls}>Tác giả</label>
            <input value={f.author} onChange={(e) => set("author", e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Năm</label>
            <input type="number" value={f.year} onChange={(e) => set("year", e.target.value)} className={inputCls} />
          </div>
        </div>
        <div>
          <label className={labelCls}>Tóm tắt</label>
          <textarea rows={3} value={f.summary} onChange={(e) => set("summary", e.target.value)} className={inputCls} />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className={labelCls}>Chuyên ngành</label>
            <select value={f.categoryId} onChange={(e) => set("categoryId", e.target.value)} className={inputCls}>
              <option value="">—</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Vị trí kệ</label>
            <select value={f.shelfId} onChange={(e) => set("shelfId", e.target.value)} className={inputCls}>
              <option value="">—</option>
              {shelves.map((s) => (
                <option key={s.id} value={s.id}>
                  Tầng {s.floor} - Kệ {s.code}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className={labelCls}>Giá bìa (đ)</label>
            <input type="number" min={0} value={f.price} onChange={(e) => set("price", e.target.value)} className={inputCls} />
          </div>
          {book.hasDigital && (
            <div>
              <label className={labelCls}>Truy cập bản số</label>
              <select value={f.access} onChange={(e) => set("access", e.target.value)} className={inputCls}>
                <option value="public">Công khai nội bộ (đọc toàn văn & cho tải)</option>
                <option value="restricted">Hạn chế (chỉ xem trước 10 trang đầu)</option>
                <option value="internal">Lưu hành nội bộ tại chỗ (chặn tải)</option>
              </select>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

function CopiesModal({ book, onClose }) {
  const { actions, run } = useLibrary();
  const [raw, setRaw] = useState("");
  const [qrOpen, setQrOpen] = useState(false);
  if (!book) return null;
  const add = async (e) => {
    e.preventDefault();
    const list = raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!list.length) return;
    const r = await run(actions.addCopies(book.id, list));
    if (r.ok) {
      run({ ok: true, message: `Đã thêm ${list.length} bản sao.` });
      setRaw("");
    }
  };
  return (
    <>
      <Modal
        title={`Bản sao sách: ${book.title}`}
        onClose={onClose}
        footer={
          <>
            {(book.copies || []).length > 0 && (
              <button onClick={() => setQrOpen(true)} className={btnPrimary}>
                <QrCode size={16} /> Tạo & In tem QR
              </button>
            )}
            <button onClick={onClose} className={btnSecondary}>
              Đóng
            </button>
          </>
        }
      >
      <form onSubmit={add} className="mb-4 flex gap-2">
        <input value={raw} onChange={(e) => setRaw(e.target.value)} placeholder="Mã cá biệt, cách nhau bằng dấu phẩy (VD: TV-010-01, TV-010-02)" className={inputCls} />
        <button type="submit" className={btnPrimary}>
          <Plus size={16} /> Thêm
        </button>
      </form>
      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
        {(book.copies || []).map((c) => {
          const busy = c.status === "RESERVED" || c.status === "BORROWED";
          return (
            <div key={c.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <span className="flex-1 font-mono font-bold text-slate-800">{c.barcode}</span>
              {busy ? (
                <Pill className={COPY_STATUS_STYLE[c.status]}>{c.status}</Pill>
              ) : (
                <select
                  value={c.status}
                  onChange={(e) => run(actions.setCopyStatus(c.id, e.target.value))}
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset outline-none ${COPY_STATUS_STYLE[c.status]}`}
                >
                  <option value="AVAILABLE">AVAILABLE (Trên kệ)</option>
                  <option value="MAINTENANCE">MAINTENANCE (Bảo trì/tu bổ)</option>
                  <option value="DAMAGED">DAMAGED (Hư hỏng)</option>
                  <option value="WEEDED">WEEDED (Thanh lý)</option>
                  <option value="LOST">LOST (Mất)</option>
                </select>
              )}
              {!busy && (
                <button onClick={() => run(actions.deleteCopy(c.id))} className="rounded p-1 text-rose-500 hover:bg-rose-50" title="Xóa bản sao">
                  <Trash2 size={15} />
                </button>
              )}
            </div>
          );
        })}
        {!(book.copies || []).length && <p className="p-4 text-center text-xs text-slate-400">Chưa có bản giấy nào.</p>}
      </div>
    </Modal>
    {qrOpen && <QrLabelsModal book={book} onClose={() => setQrOpen(false)} />}
    </>
  );
}
