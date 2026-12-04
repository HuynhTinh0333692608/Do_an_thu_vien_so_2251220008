import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../services/api";
import { useAuth } from "./authContext";
import { LibraryContext } from "./libraryContext";

const EMPTY = {
  categories: [],
  shelves: [],
  holidays: [],
  config: null,
  books: [],
  reservations: [],
  borrows: [],
  borrowHistory: [],
  penalties: [],
  favorites: [],
  waitlist: [],
  notifications: [],
  searchHistory: [],
  recommendations: [],
  readers: [],
  bookRequests: [],
  spaces: [],
  audits: [],
  myClearance: null,
  users: [],
  logs: [],
  stats: null,
};

const POLL_MS = 30000;

/* Kho dữ liệu phía giao diện: tải từ Backend theo vai trò và gọi API cho mọi thao tác nghiệp vụ. */
export default function LibraryProvider({ children }) {
  const { user: currentUser } = useAuth();
  const role = currentUser.role;
  const [data, setData] = useState(EMPTY);
  const [ready, setReady] = useState(false);
  const [toasts, setToasts] = useState([]);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const notify = useCallback((message, type = "success") => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t, { id, message, type }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000);
  }, []);
  const dismissToast = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const run = useCallback(
    async (pending) => {
      const result = await pending;
      if (result?.message) notify(result.message, result.ok ? "success" : "error");
      return result;
    },
    [notify],
  );

  const loadAll = useCallback(async () => {
    const staff = role === "librarian" || role === "admin";
    const safe = (p, fallback) => p.catch(() => fallback);
    const [
      meta, books, reservations, borrows, borrowHistory, penalties, favorites, waitlist, notifications, history, recommendations, readers, bookRequests, spaces, audits, myClearance, users, logs, stats,
    ] = await Promise.all([
      safe(api.get("/meta"), null),
      safe(api.get("/books"), null),
      safe(api.get("/reservations"), null),
      safe(api.get("/borrows"), null),
      role === "reader" ? safe(api.get("/me/borrow-history"), null) : null,
      safe(api.get("/penalties"), null),
      role === "reader" ? safe(api.get("/me/favorites"), null) : null,
      role === "reader" ? safe(api.get("/me/waitlist"), null) : null,
      safe(api.get("/me/notifications"), null),
      role === "reader" ? safe(api.get("/me/search-history"), null) : null,
      role === "reader" ? safe(api.get("/me/recommendations"), null) : null,
      staff ? safe(api.get("/circulation/readers"), null) : null,
      safe(api.get("/operations/requests"), null),
      safe(api.get("/operations/spaces"), null),
      staff ? safe(api.get("/operations/inventory/audits"), null) : null,
      role === "reader" ? safe(api.get("/operations/clearance/me"), null) : null,
      role === "admin" ? safe(api.get("/admin/users"), null) : null,
      role === "admin" ? safe(api.get("/admin/logs"), null) : null,
      role === "admin" ? safe(api.get("/admin/stats"), null) : null,
    ]);
    if (!alive.current) return;
    setData((d) => ({
      categories: meta?.categories ?? d.categories,
      shelves: meta?.shelves ?? d.shelves,
      holidays: meta?.holidays ?? d.holidays,
      config: meta?.config ?? d.config,
      books: books ?? d.books,
      reservations: reservations ?? d.reservations,
      borrows: borrows ?? d.borrows,
      borrowHistory: borrowHistory ?? d.borrowHistory,
      penalties: penalties ?? d.penalties,
      favorites: favorites ?? d.favorites,
      waitlist: waitlist ?? d.waitlist,
      notifications: notifications ?? d.notifications,
      searchHistory: history ?? d.searchHistory,
      recommendations: recommendations ?? d.recommendations,
      readers: readers ?? d.readers,
      bookRequests: bookRequests ?? d.bookRequests,
      spaces: spaces ?? d.spaces,
      audits: audits ?? d.audits,
      myClearance: myClearance ?? d.myClearance,
      users: users ?? d.users,
      logs: logs ?? d.logs,
      stats: stats ?? d.stats,
    }));
  }, [role]);

  useEffect(() => {
    loadAll().finally(() => alive.current && setReady(true));
    const id = setInterval(loadAll, POLL_MS);
    const onFocus = () => loadAll();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", onFocus);
    };
  }, [loadAll]);

  const actions = useMemo(() => {
    const call = async (fn, refresh = true) => {
      try {
        const res = await fn();
        if (refresh) await loadAll();
        return { ok: true, message: res?.message || "", data: res };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    };
    return {
      reserve: (bookId) => call(() => api.post("/reservations", { bookId })),
      cancelReservation: (code) => call(() => api.del(`/reservations/${code}`)),
      renewBorrow: (code) => call(() => api.post(`/borrows/${code}/renew`)),
      borrowByReservation: (code) => call(() => api.post("/circulation/borrow/reservation", { code })),
      borrowWalkIn: (userId, barcode) => call(() => api.post("/circulation/borrow/walk-in", { userId: Number(userId), barcode })),
      lookupCopy: (barcode) => call(() => api.get(`/circulation/copy/${encodeURIComponent(barcode.trim())}`), false),
      returnBook: (borrowId, condition, damageFee = null, lockWeeks = 0) =>
        call(() => api.post("/circulation/return", { borrowId, condition, damageFee, lockWeeks })),
      payPenalty: (id) => call(() => api.post(`/penalties/${id}/pay`)),
      toggleFavorite: (bookId) => call(() => api.post(`/books/${bookId}/favorite`)),
      toggleWaitlist: (bookId) => call(() => api.post(`/books/${bookId}/waitlist`)),
      readNotification: (id) => call(() => api.post(`/me/notifications/${id}/read`)),
      readAllNotifications: () => call(() => api.post("/me/notifications/read-all")),
      chatPdf: (bookId, question) => call(() => api.post(`/digital/${bookId}/chat`, { question }), false),
      quickSummary: (bookId) => call(() => api.get(`/digital/${bookId}/summary`), false),
      getProgress: (bookId) => call(() => api.get(`/books/${bookId}/progress`), false),
      saveProgress: (bookId, page) => call(() => api.put(`/books/${bookId}/progress`, { page }), false),
      getReviews: (bookId) => call(() => api.get(`/books/${bookId}/reviews`), false),
      saveReview: (bookId, rating, comment) => call(() => api.post(`/books/${bookId}/reviews`, { rating, comment })),
      downloadFile: async (path, filename, openTab = false) => {
        try {
          const blob = await api.blob(path);
          const url = URL.createObjectURL(blob);
          if (openTab) {
            window.open(url, "_blank");
          } else {
            const a = document.createElement("a");
            a.href = url;
            a.download = filename;
            a.click();
          }
          setTimeout(() => URL.revokeObjectURL(url), 60000);
          return { ok: true, message: "" };
        } catch (e) {
          return { ok: false, message: e.message };
        }
      },
      search: (q, mode) =>
        call(async () => {
          const r = await api.get(`/search?q=${encodeURIComponent(q)}&mode=${mode}`);
          if (role === "reader") {
            api.get("/me/search-history").then((h) => alive.current && setData((d) => ({ ...d, searchHistory: h }))).catch(() => {});
            api.get("/me/recommendations").then((rec) => alive.current && setData((d) => ({ ...d, recommendations: rec }))).catch(() => {});
          }
          return r;
        }, false),
      analyze: (file, ocrText = "") => {
        const form = new FormData();
        form.append("file", file);
        if (ocrText) form.append("ocr_text", ocrText);
        return call(() => api.upload("/ai/analyze", form), false);
      },
      publishBook: (form) => call(() => api.upload("/books", form)),
      updateBook: (id, body) => call(() => api.put(`/books/${id}`, body)),
      toggleBookVisibility: (id) => call(() => api.post(`/books/${id}/toggle-visibility`)),
      deleteBook: (id) => call(() => api.del(`/books/${id}`)),
      addCopies: (id, barcodes) => call(() => api.post(`/books/${id}/copies`, { barcodes })),
      setCopyStatus: (copyId, status) => call(() => api.put(`/copies/${copyId}`, { status })),
      deleteCopy: (copyId) => call(() => api.del(`/copies/${copyId}`)),
      addUser: (payload) => call(() => api.post("/admin/users", payload)),
      updateUser: (id, patch) => call(() => api.put(`/admin/users/${id}`, patch)),
      deleteUser: (id) => call(() => api.del(`/admin/users/${id}`)),
      addShelf: (payload) => call(() => api.post("/admin/shelves", payload)),
      deleteShelf: (id) => call(() => api.del(`/admin/shelves/${id}`)),
      addCategory: (name, parentId = null) => call(() => api.post("/admin/categories", { name, parentId })),
      deleteCategory: (id) => call(() => api.del(`/admin/categories/${id}`)),
      addHoliday: (date, name) => call(() => api.post("/admin/holidays", { date, name })),
      deleteHoliday: (id) => call(() => api.del(`/admin/holidays/${id}`)),
      updateConfig: (cfg) => call(async () => ({ ...(await api.put("/admin/settings", cfg)), message: "Đã lưu cấu hình hệ thống." })),
      runScheduler: () => call(() => api.post("/admin/scheduler/run")),
      createBookRequest: (payload) => call(() => api.post("/operations/requests", payload)),
      reviewBookRequest: (id, status, staffNote) => call(() => api.put(`/operations/requests/${id}`, { status, staffNote })),
      runAudit: (payload) => call(() => api.post("/operations/inventory/audit", payload)),
      checkClearance: (userId) => call(() => api.get(`/operations/clearance/${userId}`), false),
      createSpace: (payload) => call(() => api.post("/operations/spaces", payload)),
      bookSpace: (resourceId, payload) => call(() => api.post(`/operations/spaces/${resourceId}/book`, payload)),
      checkinSpace: (bookingId) => call(() => api.post(`/operations/spaces/bookings/${bookingId}/checkin`)),
      checkoutSpace: (bookingId) => call(() => api.post(`/operations/spaces/bookings/${bookingId}/checkout`)),
      refresh: loadAll,
    };
  }, [loadAll, role]);

  const value = useMemo(
    () => ({ ...data, currentUser, ready, actions, notify, run, toasts, dismissToast }),
    [data, currentUser, ready, actions, notify, run, toasts, dismissToast],
  );

  if (!ready || !data.config) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm font-medium text-slate-500">
        Đang tải dữ liệu thư viện…
      </div>
    );
  }
  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}
