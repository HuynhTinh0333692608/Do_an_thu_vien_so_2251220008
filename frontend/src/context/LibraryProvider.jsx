import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createSeed, DAY, HOUR } from "../data/mockData";
import { calcPenalty, isActiveBorrow, readerLimits } from "../utils/helpers";
import { LibraryContext } from "./libraryContext";

/* ====================================================================
 *  LibraryProvider – mô phỏng tầng Nghiệp vụ (Backend) ngay trên trình duyệt.
 *  Mỗi "action" tương ứng một endpoint REST sẽ có ở Backend (Python):
 *    reserve            -> POST /api/reservations
 *    borrowByReservation-> POST /api/circulation/borrow/reservation
 *    borrowWalkIn       -> POST /api/circulation/borrow/walk-in
 *    returnBook         -> POST /api/circulation/return
 *    runScheduler       -> Cronjob (APScheduler / Celery beat)
 *  Khi ghép API thật, chỉ cần thay thân hàm bằng fetch() kèm JWT.
 * ==================================================================== */

const fail = (message) => ({ ok: false, message });
const ok = (message, data) => ({ ok: true, message, data });
const pad4 = (n) => String(n).padStart(4, "0");

export default function LibraryProvider({ children }) {
  const [state, setState] = useState(() => createSeed(Date.now()));
  const [toasts, setToasts] = useState([]);
  const ref = useRef(state);

  const commit = useCallback((updater) => {
    const next = typeof updater === "function" ? updater(ref.current) : updater;
    ref.current = next;
    setState(next);
  }, []);

  const notify = useCallback((message, type = "success") => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t, { id, message, type }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  }, []);

  const dismissToast = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const run = useCallback(
    (result) => {
      notify(result.message, result.ok ? "success" : "error");
      return result;
    },
    [notify],
  );

  const actions = useMemo(() => {
    const me = (s) => s.users.find((u) => u.id === s.currentUserId);
    const usedQuota = (s, userId) =>
      s.borrows.filter((b) => b.userId === userId && isActiveBorrow(b)).length +
      s.reservations.filter((r) => r.userId === userId && r.status === "ACTIVE").length;
    const unpaidOf = (s, userId) => s.penalties.filter((p) => p.userId === userId && !p.paid);
    const findCopy = (s, barcode) => {
      for (const book of s.books) {
        const copy = book.copies.find((c) => c.barcode.toLowerCase() === barcode.trim().toLowerCase());
        if (copy) return { book, copy };
      }
      return null;
    };
    const setCopyStatus = (books, barcode, status) =>
      books.map((b) =>
        b.copies.some((c) => c.barcode === barcode)
          ? { ...b, copies: b.copies.map((c) => (c.barcode === barcode ? { ...c, status } : c)) }
          : b,
      );

    return {
      setCurrentUser: (id) => commit((s) => ({ ...s, currentUserId: id })),

      /* ---------- Circulation & Reservation ---------- */
      reserve(bookId) {
        const s = ref.current;
        const user = me(s);
        const cfg = s.config;
        if (!user || user.role !== "reader") return fail("Chỉ độc giả mới có thể đặt giữ chỗ.");
        if (user.status === "locked")
          return fail("Tài khoản của bạn đang bị đình chỉ do vi phạm. Vui lòng liên hệ thủ thư.");
        const book = s.books.find((b) => b.id === bookId);
        if (!book || !book.copies.length) return fail("Tài liệu này chỉ có bản số, không thể đặt giữ chỗ.");
        if (unpaidOf(s, user.id).length) return fail("Bạn còn khoản phạt chưa thanh toán tại quầy thủ thư.");
        const dup =
          s.reservations.some((r) => r.userId === user.id && r.bookId === bookId && r.status === "ACTIVE") ||
          s.borrows.some((b) => b.userId === user.id && b.bookId === bookId && isActiveBorrow(b));
        if (dup) return fail("Bạn đã đặt giữ chỗ hoặc đang mượn cuốn sách này.");
        const { limit } = readerLimits(user, cfg);
        if (usedQuota(s, user.id) >= limit)
          return fail(`Vượt hạn mức gộp: tối đa ${limit} cuốn (đang mượn + đang giữ chỗ).`);

        // Database Transaction Lock: SELECT ... FOR UPDATE trên book_copies để chống
        // tranh chấp bản sao cuối cùng. Ở demo, commit() là thao tác nguyên tử.
        const copy = book.copies.find((c) => c.status === "AVAILABLE");
        if (!copy) return fail("Rất tiếc, bản sao cuối cùng vừa được người khác giữ chỗ.");

        const now = Date.now();
        const code = `GC-${pad4(s.counters.res + 1)}`;
        commit({
          ...s,
          books: setCopyStatus(s.books, copy.barcode, "RESERVED"),
          reservations: [
            ...s.reservations,
            { code, bookId, barcode: copy.barcode, userId: user.id, createdAt: now, expiresAt: now + cfg.reservationHours * HOUR, status: "ACTIVE" },
          ],
          counters: { ...s.counters, res: s.counters.res + 1 },
        });
        return ok(`Đặt giữ chỗ thành công! Mã đặt chỗ: ${code} (hiệu lực ${cfg.reservationHours} giờ).`, { code });
      },

      cancelReservation(code) {
        const s = ref.current;
        const r = s.reservations.find((x) => x.code === code && x.status === "ACTIVE");
        if (!r) return fail("Không tìm thấy phiếu giữ chỗ.");
        commit({
          ...s,
          books: setCopyStatus(s.books, r.barcode, "AVAILABLE"),
          reservations: s.reservations.map((x) => (x.code === code ? { ...x, status: "CANCELLED" } : x)),
        });
        return ok(`Đã hủy phiếu giữ chỗ ${code}.`);
      },

      borrowByReservation(code) {
        const s = ref.current;
        const r = s.reservations.find((x) => x.code.toLowerCase() === code.trim().toLowerCase() && x.status === "ACTIVE");
        if (!r) return fail("Mã giữ chỗ không hợp lệ hoặc đã được sử dụng/hết hạn.");
        const now = Date.now();
        if (r.expiresAt <= now) return fail("Phiếu giữ chỗ đã hết hạn 24 giờ, bản sao sẽ được giải phóng.");
        const user = s.users.find((u) => u.id === r.userId);
        if (user.status === "locked") return fail(`Tài khoản ${user.name} đang bị đình chỉ, không thể mượn sách.`);
        if (unpaidOf(s, user.id).length) return fail(`${user.name} còn khoản phạt chưa thanh toán.`);
        const { days } = readerLimits(user, s.config);
        const id = `PM-${pad4(s.counters.borrow + 1)}`;
        commit({
          ...s,
          books: setCopyStatus(s.books, r.barcode, "BORROWED"),
          reservations: s.reservations.map((x) => (x.code === r.code ? { ...x, status: "FULFILLED" } : x)),
          borrows: [
            ...s.borrows,
            { id, bookId: r.bookId, barcode: r.barcode, userId: user.id, borrowedAt: now, dueAt: now + days * DAY, returnedAt: null, status: "BORROWED", condition: null, source: "RESERVATION" },
          ],
          counters: { ...s.counters, borrow: s.counters.borrow + 1 },
        });
        return ok(`Đã giao sách cho ${user.name}. Phiếu mượn ${id}, hạn trả sau ${days} ngày.`);
      },

      borrowWalkIn(userId, barcode) {
        const s = ref.current;
        const user = s.users.find((u) => u.id === Number(userId));
        if (!user) return fail("Vui lòng chọn độc giả.");
        if (!barcode.trim()) return fail("Vui lòng quét hoặc nhập mã cá biệt (barcode) của sách.");
        if (user.status === "locked") return fail(`Tài khoản ${user.name} đang bị đình chỉ, không thể mượn sách.`);
        if (unpaidOf(s, user.id).length) return fail(`${user.name} còn khoản phạt chưa thanh toán.`);
        const found = findCopy(s, barcode);
        if (!found) return fail(`Không tìm thấy mã cá biệt "${barcode.trim()}" trong hệ thống.`);
        const { book, copy } = found;
        if (copy.status === "RESERVED")
          return fail(`CHẶN WALK-IN: bản "${copy.barcode}" đang ở trạng thái RESERVED (đã có độc giả giữ chỗ). Hãy dùng tab "Nhận sách đã đặt".`);
        if (copy.status !== "AVAILABLE") return fail(`Bản "${copy.barcode}" không sẵn sàng cho mượn (trạng thái: ${copy.status}).`);
        const { limit, days } = readerLimits(user, s.config);
        if (usedQuota(s, user.id) >= limit)
          return fail(`Vượt hạn mức gộp: ${user.name} (${user.type === "lecturer" ? "GV" : "SV"}) tối đa ${limit} cuốn.`);
        const now = Date.now();
        const id = `PM-${pad4(s.counters.borrow + 1)}`;
        commit({
          ...s,
          books: setCopyStatus(s.books, copy.barcode, "BORROWED"),
          borrows: [
            ...s.borrows,
            { id, bookId: book.id, barcode: copy.barcode, userId: user.id, borrowedAt: now, dueAt: now + days * DAY, returnedAt: null, status: "BORROWED", condition: null, source: "WALKIN" },
          ],
          counters: { ...s.counters, borrow: s.counters.borrow + 1 },
        });
        return ok(`Mượn Walk-in thành công: "${book.title}" cho ${user.name}. Phiếu ${id}, hạn trả sau ${days} ngày.`);
      },

      returnBook(borrowId, condition) {
        const s = ref.current;
        const borrow = s.borrows.find((b) => b.id === borrowId && isActiveBorrow(b));
        if (!borrow) return fail("Không tìm thấy phiếu mượn đang hoạt động.");
        const book = s.books.find((b) => b.id === borrow.bookId);
        const now = Date.now();
        const pen = calcPenalty({ borrow, book, condition, config: s.config, now });
        const copyStatus = condition === "ok" ? "AVAILABLE" : condition === "damaged" ? "DAMAGED" : "LOST";
        const penalties = [...s.penalties];
        let counters = s.counters;
        if (pen.total > 0) {
          counters = { ...counters, penalty: counters.penalty + 1 };
          penalties.push({
            id: `PT-${pad4(counters.penalty)}`,
            borrowId,
            userId: borrow.userId,
            bookId: book.id,
            reason: pen.items.map((i) => i.label).join("; "),
            amount: pen.total,
            paid: false,
            createdAt: now,
            paidAt: null,
          });
        }
        commit({
          ...s,
          books: setCopyStatus(s.books, borrow.barcode, copyStatus),
          borrows: s.borrows.map((b) => (b.id === borrowId ? { ...b, status: "RETURNED", returnedAt: now, condition } : b)),
          penalties,
          counters,
        });
        return ok(
          pen.total > 0
            ? `Đã nhận trả sách. Phát sinh phiếu phạt ${new Intl.NumberFormat("vi-VN").format(pen.total)}đ.`
            : "Đã nhận trả sách, không phát sinh phí phạt.",
          { total: pen.total },
        );
      },

      payPenalty(id) {
        const s = ref.current;
        commit({ ...s, penalties: s.penalties.map((p) => (p.id === id ? { ...p, paid: true, paidAt: Date.now() } : p)) });
        return ok("Đã ghi nhận thu tiền phạt.");
      },

      /* ---------- Scheduler / Cronjob ---------- */
      runScheduler() {
        const s = ref.current;
        const now = Date.now();
        const expired = s.reservations.filter((r) => r.status === "ACTIVE" && r.expiresAt <= now);
        const overdue = s.borrows.filter((b) => b.status === "BORROWED" && b.dueAt < now);
        if (!expired.length && !overdue.length) return { released: 0, overdue: 0 };
        let books = s.books;
        expired.forEach((r) => {
          books = setCopyStatus(books, r.barcode, "AVAILABLE");
        });
        const expiredCodes = new Set(expired.map((r) => r.code));
        const overdueIds = new Set(overdue.map((b) => b.id));
        commit({
          ...s,
          books,
          reservations: s.reservations.map((r) => (expiredCodes.has(r.code) ? { ...r, status: "EXPIRED" } : r)),
          borrows: s.borrows.map((b) => (overdueIds.has(b.id) ? { ...b, status: "OVERDUE" } : b)),
        });
        return { released: expired.length, overdue: overdue.length };
      },

      /* ---------- Reader ---------- */
      toggleFavorite(bookId) {
        const s = ref.current;
        const cur = s.favorites[s.currentUserId] || [];
        const next = cur.includes(bookId) ? cur.filter((x) => x !== bookId) : [...cur, bookId];
        commit({ ...s, favorites: { ...s.favorites, [s.currentUserId]: next } });
      },

      logSearch(query, mode, results) {
        const s = ref.current;
        const id = s.counters.search + 1;
        commit({
          ...s,
          searchHistory: [{ id, userId: s.currentUserId, query, mode, results, at: Date.now() }, ...s.searchHistory].slice(0, 100),
          counters: { ...s.counters, search: id },
        });
      },

      /* ---------- Librarian: Biên mục ---------- */
      addBook(input) {
        const s = ref.current;
        const barcodes = input.barcodes || [];
        for (const code of barcodes) {
          if (findCopy(s, code)) return fail(`Mã cá biệt "${code}" đã tồn tại trong hệ thống.`);
        }
        const id = `b${s.counters.book + 1}`;
        const book = {
          id,
          code: `TV-${String(s.counters.book + 1).padStart(3, "0")}`,
          title: input.title,
          author: input.author,
          year: input.year,
          categoryId: input.categoryId,
          shelfCode: barcodes.length ? input.shelfCode : null,
          price: barcodes.length ? input.price : 0,
          access: input.hasDigital ? input.access : null,
          hasDigital: !!input.hasDigital,
          coverUrl: input.coverUrl || null,
          fileName: input.fileName || null,
          hue: Math.floor(Math.random() * 360),
          summary: input.summary,
          tags: [],
          copies: barcodes.map((barcode) => ({ barcode, status: "AVAILABLE" })),
        };
        commit({ ...s, books: [book, ...s.books], counters: { ...s.counters, book: s.counters.book + 1 } });
        return ok(`Đã duyệt & xuất bản "${book.title}" (đã lập chỉ mục vector vào ChromaDB).`, { id });
      },

      /* ---------- Admin ---------- */
      addUser(input) {
        const s = ref.current;
        if (s.users.some((u) => u.email.toLowerCase() === input.email.toLowerCase())) return fail("Email đã tồn tại.");
        const id = s.counters.user + 1;
        commit({
          ...s,
          users: [...s.users, { id, status: "active", ...input }],
          counters: { ...s.counters, user: id },
        });
        return ok(`Đã thêm người dùng ${input.name}.`);
      },
      updateUser(id, patch) {
        const s = ref.current;
        commit({ ...s, users: s.users.map((u) => (u.id === id ? { ...u, ...patch } : u)) });
        return ok("Đã cập nhật người dùng.");
      },
      deleteUser(id) {
        const s = ref.current;
        if (id === s.currentUserId) return fail("Không thể xóa tài khoản đang đăng nhập.");
        if (usedQuota(s, id) > 0) return fail("Người dùng còn sách đang mượn/giữ chỗ, không thể xóa.");
        commit({ ...s, users: s.users.filter((u) => u.id !== id) });
        return ok("Đã xóa người dùng.");
      },
      addShelf(input) {
        const s = ref.current;
        if (s.shelves.some((x) => x.code.toLowerCase() === input.code.toLowerCase())) return fail("Mã kệ đã tồn tại.");
        const id = s.counters.shelf + 1;
        commit({ ...s, shelves: [...s.shelves, { id, ...input }], counters: { ...s.counters, shelf: id } });
        return ok(`Đã thêm kệ ${input.code}.`);
      },
      deleteShelf(id) {
        const s = ref.current;
        const shelf = s.shelves.find((x) => x.id === id);
        if (s.books.some((b) => b.shelfCode === shelf.code)) return fail("Kệ còn sách, không thể xóa.");
        commit({ ...s, shelves: s.shelves.filter((x) => x.id !== id) });
        return ok(`Đã xóa kệ ${shelf.code}.`);
      },
      updateConfig(patch) {
        const s = ref.current;
        commit({ ...s, config: { ...s.config, ...patch } });
        return ok("Đã lưu cấu hình hệ thống.");
      },
    };
  }, [commit]);

  // Scheduler / Cronjob: quét giữ chỗ quá 24h & phiếu mượn quá hạn (demo: 20 giây/lần).
  useEffect(() => {
    const id = setInterval(() => {
      const r = actions.runScheduler();
      if (r.released || r.overdue) {
        notify(
          `Scheduler: giải phóng ${r.released} giữ chỗ quá hạn, đánh dấu ${r.overdue} phiếu mượn Overdue.`,
          "info",
        );
      }
    }, 20000);
    return () => clearInterval(id);
  }, [actions, notify]);

  const value = useMemo(
    () => ({
      ...state,
      currentUser: state.users.find((u) => u.id === state.currentUserId),
      actions,
      notify,
      run,
      toasts,
      dismissToast,
    }),
    [state, actions, notify, run, toasts, dismissToast],
  );

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}
