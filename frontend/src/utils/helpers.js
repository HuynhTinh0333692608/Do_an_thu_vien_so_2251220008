import { useEffect, useState } from "react";

export const HOUR = 3600000;
export const DAY = 86400000;

export const formatVND = (n) => `${new Intl.NumberFormat("vi-VN").format(Math.round(n || 0))}đ`;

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

export function useNow(interval = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), interval);
    return () => clearInterval(id);
  }, [interval]);
  return now;
}

export const norm = (s) =>
  (s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase();

export function readerLimits(user, config) {
  if (user?.type === "lecturer") {
    return { limit: config.lecturerLimit, days: config.lecturerDays, renewDays: config.lecturerRenewDays };
  }
  return { limit: config.studentLimit, days: config.studentDays, renewDays: config.studentRenewDays };
}

export const isActiveBorrow = (b) => b.status === "BORROWED" || b.status === "OVERDUE";

export const CONDITION_OPTIONS = [
  { id: "ok", label: "Bình thường", hint: "Sách nguyên vẹn" },
  { id: "damaged", label: "Hư hỏng / rách trang", hint: "Đền % giá bìa hoặc phí tái tạo" },
  { id: "lost-cash", label: "Mất sách – đền tiền", hint: "Đền 2× giá bìa" },
  { id: "lost-replace", label: "Mất sách – đền sách mới", hint: "Sách mới + 20.000đ" },
];

export const ACCESS_META = {
  public: { label: "Công khai nội bộ", short: "Công khai nội bộ", cls: "bg-emerald-50 text-emerald-700 ring-emerald-200", desc: "Đọc toàn văn có Watermark & cho phép tải" },
  restricted: { label: "Hạn chế (10 trang đầu)", short: "Hạn chế", cls: "bg-sky-50 text-sky-700 ring-sky-200", desc: "Chỉ xem trước 10 trang đầu có Watermark" },
  internal: { label: "Lưu hành nội bộ tại chỗ", short: "Nội bộ tại chỗ", cls: "bg-amber-50 text-amber-700 ring-amber-200", desc: "Đọc toàn văn trực tuyến có Watermark, chặn tải" },
};

/** Xem trước tiền phạt có trừ ngày Lễ/Tết (Backend vẫn là nơi tính chính thức). */
export function calcPenalty({ borrow, condition, config, now, holidays = [], damageFee = null }) {
  const items = [];
  const price = borrow.bookPrice || 0;
  const holidaySet = new Set(holidays.map((h) => h.date));
  let overdueDays = 0;
  let excluded = 0;
  if (now > borrow.dueAt) {
    const raw = Math.ceil((now - borrow.dueAt) / DAY);
    for (let i = 1; i <= raw; i += 1) {
      const d = new Date(borrow.dueAt + i * DAY).toISOString().slice(0, 10);
      if (holidaySet.has(d)) excluded += 1;
    }
    overdueDays = Math.max(0, raw - excluded);
  }
  const lecturerLate = overdueDays > 0 && borrow.userType === "lecturer";
  if (overdueDays > 0 && !lecturerLate) {
    const note = excluded ? ` (trừ ${excluded} ngày lễ)` : "";
    items.push({
      label: `Trả trễ ${overdueDays} ngày${note} × ${new Intl.NumberFormat("vi-VN").format(config.lateFeePerDay)}đ`,
      amount: overdueDays * config.lateFeePerDay,
    });
  }
  if (condition === "damaged") {
    const custom = Number(damageFee);
    if (custom > 0) {
      items.push({ label: `Rách/hỏng trang – chi phí tái tạo`, amount: custom });
    } else {
      items.push({
        label: `Hư hỏng (${config.damagedPercent}% giá bìa ${formatVND(price)})`,
        amount: Math.round((price * config.damagedPercent) / 100),
      });
    }
  }
  if (condition === "lost-cash") {
    items.push({
      label: `Mất sách – đền ${config.lostMultiplier}× giá bìa (${formatVND(price)})`,
      amount: Math.round(price * config.lostMultiplier),
    });
  }
  if (condition === "lost-replace") {
    items.push({
      label: "Mất sách – đền sách mới (độc giả mang sách mới) + phí xử lý",
      amount: config.lostReplaceFee,
    });
  }
  return { items, overdueDays, excluded, lecturerLate, total: items.reduce((s, i) => s + i.amount, 0) };
}
