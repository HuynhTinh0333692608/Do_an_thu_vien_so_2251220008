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

  const refreshScope = useCallback(
    async (scope) => {
      if (!scope || scope === false) return;
      if (scope === "all" || scope === true) {
        await loadAll();
        return;
      }
      const safe = (p) => p.catch(() => null);
      if (scope === "meta") {
        const meta = await safe(api.get("/meta"));
        if (meta && alive.current) {
          setData((d) => ({
            ...d,
            categories: meta.categories ?? d.categories,
            shelves: meta.shelves ?? d.shelves,
            holidays: meta.holidays ?? d.holidays,
            config: meta.config ?? d.config,
          }));
        }
      } else if (scope === "users") {
        const users = await safe(api.get("/admin/users"));
        if (users && alive.current) setData((d) => ({ ...d, users }));
      } else if (scope === "books") {
        const books = await safe(api.get("/books"));
        if (books && alive.current) setData((d) => ({ ...d, books }));
      } else if (scope === "spaces") {
        const spaces = await safe(api.get("/operations/spaces"));
        if (spaces && alive.current) setData((d) => ({ ...d, spaces }));
      } else if (scope === "requests") {
        const bookRequests = await safe(api.get("/operations/requests"));
        if (bookRequests && alive.current) setData((d) => ({ ...d, bookRequests }));
      } else if (scope === "audits") {
        const audits = await safe(api.get("/operations/inventory/audits"));
        if (audits && alive.current) setData((d) => ({ ...d, audits }));
      } else if (scope === "notifications") {
        const notifications = await safe(api.get("/me/notifications"));
        if (notifications && alive.current) setData((d) => ({ ...d, notifications }));
      } else if (scope === "favorites") {
        const favorites = await safe(api.get("/me/favorites"));
        if (favorites && alive.current) setData((d) => ({ ...d, favorites }));
      } else if (scope === "waitlist") {
        const waitlist = await safe(api.get("/me/waitlist"));
        if (waitlist && alive.current) setData((d) => ({ ...d, waitlist }));
      }
    },
    [loadAll],
  );

  const actions = useMemo(() => {
    const call = async (fn, scope = "all") => {
      try {
        const res = await fn();
        if (scope) await refreshScope(scope);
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
      payPenalty: (id) => call(() => api.post(`/penalties/${id}/pay`), "all"),
      toggleFavorite: (bookId) => call(() => api.post(`/books/${bookId}/favorite`), "favorites"),
      toggleWaitlist: (bookId) => call(() => api.post(`/books/${bookId}/waitlist`), "waitlist"),
      readNotification: (id) => call(() => api.post(`/me/notifications/${id}/read`), "notifications"),
      readAllNotifications: () => call(() => api.post("/me/notifications/read-all"), "notifications"),
      chatPdf: (bookId, question) => call(() => api.post(`/digital/${bookId}/chat`, { question }), false),
      quickSummary: (bookId) => call(() => api.get(`/digital/${bookId}/summary`), false),
      getProgress: (bookId) => call(() => api.get(`/books/${bookId}/progress`), false),
      saveProgress: (bookId, page) => call(() => api.put(`/books/${bookId}/progress`, { page }), false),
      getReviews: (bookId) => call(() => api.get(`/books/${bookId}/reviews`), false),
      saveReview: (bookId, rating, comment) => call(() => api.post(`/books/${bookId}/reviews`, { rating, comment }), "books"),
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
      publishBook: (form) => call(() => api.upload("/books", form), "books"),
      updateBook: (id, body) => call(() => api.put(`/books/${id}`, body), "books"),
      toggleBookVisibility: (id) => call(() => api.post(`/books/${id}/toggle-visibility`), "books"),
      deleteBook: (id) => call(() => api.del(`/books/${id}`), "books"),
      addCopies: (id, barcodes) => call(() => api.post(`/books/${id}/copies`, { barcodes }), "books"),
      setCopyStatus: (copyId, status) => call(() => api.put(`/copies/${copyId}`, { status }), "books"),
      deleteCopy: (copyId) => call(() => api.del(`/copies/${copyId}`), "books"),
      addUser: (payload) => call(() => api.post("/admin/users", payload), "users"),
      updateUser: (id, patch) => call(() => api.put(`/admin/users/${id}`, patch), "users"),
      deleteUser: (id) => call(() => api.del(`/admin/users/${id}`), "users"),
      addShelf: (payload) => call(() => api.post("/admin/shelves", payload), "meta"),
      deleteShelf: (id) => call(() => api.del(`/admin/shelves/${id}`), "meta"),
      addCategory: (name, parentId = null) => call(() => api.post("/admin/categories", { name, parentId }), "meta"),
      deleteCategory: (id) => call(() => api.del(`/admin/categories/${id}`), "meta"),
      addHoliday: (date, name) => call(() => api.post("/admin/holidays", { date, name }), "meta"),
      deleteHoliday: (id) => call(() => api.del(`/admin/holidays/${id}`), "meta"),
      updateConfig: (cfg) => call(async () => ({ ...(await api.put("/admin/settings", cfg)), message: "Đã lưu cấu hình hệ thống." }), "meta"),
      runScheduler: () => call(() => api.post("/admin/scheduler/run"), "all"),
      createBookRequest: (payload) => call(() => api.post("/operations/requests", payload), "requests"),
      reviewBookRequest: (id, payload) =>
        call(() => api.put(`/operations/requests/${id}`, payload), payload?.status === "RECEIVED" ? "all" : "requests"),
      runAudit: (payload) => call(() => api.post("/operations/inventory/audit", payload), "audits"),
      checkClearance: (userId) => call(() => api.get(`/operations/clearance/${userId}`), false),
      createSpace: (payload) => call(() => api.post("/operations/spaces", payload), "spaces"),
      bookSpace: (resourceId, payload) => call(() => api.post(`/operations/spaces/${resourceId}/book`, payload), "spaces"),
      checkinSpace: (bookingId) => call(() => api.post(`/operations/spaces/bookings/${bookingId}/checkin`), "spaces"),
      checkoutSpace: (bookingId) => call(() => api.post(`/operations/spaces/bookings/${bookingId}/checkout`), "spaces"),
      refresh: loadAll,
    };
  }, [loadAll, refreshScope, role]);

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
