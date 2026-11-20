import { useEffect, useState } from "react";
import { DAY, HOUR } from "../data/mockData";

export const formatVND = (n) =>
  `${new Intl.NumberFormat("vi-VN").format(Math.round(n || 0))}đ`;

export const formatDate = (ts) => (ts ? new Date(ts).toLocaleDateString("vi-VN") : "—");

export const formatDateTime = (ts) =>
  ts
    ? new Date(ts).toLocaleString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      })
    : "—";

const pad = (n) => String(n).padStart(2, "0");

export function formatCountdown(ms) {
  if (ms <= 0) return "Đã hết hạn";
  const h = Math.floor(ms / HOUR);
  const m = Math.floor((ms % HOUR) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

/** Hook trả về thời điểm hiện tại, cập nhật theo chu kỳ (dùng cho đồng hồ đếm ngược). */
export function useNow(interval = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), interval);
    return () => clearInterval(id);
  }, [interval]);
  return now;
}

/** Bỏ dấu tiếng Việt + chữ thường. */
export const norm = (s) =>
  (s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase();

/** Hạn mức mượn theo loại độc giả: SV 2 cuốn/10 ngày, GV 3 cuốn/15 ngày. */
export function readerLimits(user, config) {
  if (user?.type === "lecturer") return { limit: config.lecturerLimit, days: config.lecturerDays };
  return { limit: config.studentLimit, days: config.studentDays };
}

export function shelfLabel(book, shelves) {
  if (!book.shelfCode) return "Kho số (không có bản giấy)";
  const s = shelves.find((x) => x.code === book.shelfCode);
  return s ? `Tầng ${s.floor} - Kệ ${s.code}` : `Kệ ${book.shelfCode}`;
}

export function countCopies(book) {
  const total = book.copies.length;
  const c = (st) => book.copies.filter((x) => x.status === st).length;
  return { total, available: c("AVAILABLE"), reserved: c("RESERVED"), borrowed: c("BORROWED") };
}

export const isActiveBorrow = (b) => b.status === "BORROWED" || b.status === "OVERDUE";

export const CONDITION_OPTIONS = [
  { id: "ok", label: "Bình thường", hint: "Sách nguyên vẹn" },
  { id: "damaged", label: "Hư hỏng", hint: "Đền theo % giá bìa" },
  { id: "lost-cash", label: "Mất sách – đền tiền", hint: "Đền 2× giá bìa" },
  { id: "lost-replace", label: "Mất sách – đền sách mới", hint: "Sách mới + 20.000đ" },
];

/** Tính phạt tự động: trễ hạn 2.000đ/ngày; mất sách 2× giá bìa hoặc sách mới + 20.000đ. */
export function calcPenalty({ borrow, book, condition, config, now }) {
  const items = [];
  const overdueDays = now > borrow.dueAt ? Math.ceil((now - borrow.dueAt) / DAY) : 0;
  if (overdueDays > 0) {
    items.push({
      label: `Trả trễ ${overdueDays} ngày × ${new Intl.NumberFormat("vi-VN").format(config.lateFeePerDay)}đ`,
      amount: overdueDays * config.lateFeePerDay,
    });
  }
  if (condition === "damaged") {
    items.push({
      label: `Hư hỏng (${config.damagedPercent}% giá bìa ${formatVND(book.price)})`,
      amount: Math.round((book.price * config.damagedPercent) / 100),
    });
  }
  if (condition === "lost-cash") {
    items.push({
      label: `Mất sách – đền ${config.lostMultiplier}× giá bìa (${formatVND(book.price)})`,
      amount: book.price * config.lostMultiplier,
    });
  }
  if (condition === "lost-replace") {
    items.push({
      label: "Mất sách – đền sách mới (độc giả mang sách mới) + phí xử lý",
      amount: config.lostReplaceFee,
    });
  }
  return { items, overdueDays, total: items.reduce((s, i) => s + i.amount, 0) };
}
