/* Lớp giao tiếp RESTful API (JSON) với Backend, kèm JWT Bearer Token. */
export const API_ORIGIN = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");
const BASE = `${API_ORIGIN}/api`;
const TOKEN_KEY = "thuvien_token";

export const assetUrl = (p) => (p && p.startsWith("/") ? `${API_ORIGIN}${p}` : p);

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t) => localStorage.setItem(TOKEN_KEY, t);
export const clearToken = () => localStorage.removeItem(TOKEN_KEY);

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn) => {
  onUnauthorized = fn;
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Đánh thức máy chủ Render (tránh lỗi cold-start khi vừa mở trang). */
export function warmupServer() {
  fetch(`${BASE}/health`, { method: "GET" }).catch(() => {});
}

async function request(path, { method = "GET", body, form, blob = false } = {}) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) {
    payload = form;
  } else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }

  let res;
  const maxAttempts = 4;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      res = await fetch(BASE + path, { method, headers, body: payload });
      if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt < maxAttempts) {
        await sleep(attempt * 2500);
        continue;
      }
      break;
    } catch {
      if (attempt < maxAttempts) {
        await sleep(attempt * 2500);
        continue;
      }
      throw new ApiError(
        "Máy chủ đám mây đang khởi động lại sau thời gian nghỉ (Render Free mất ~30 giây). Vui lòng đợi vài giây rồi bấm lại.",
        0,
      );
    }
  }

  if (!res.ok) {
    let detail = "Đã xảy ra lỗi, vui lòng thử lại.";
    try {
      const data = await res.json();
      if (typeof data?.detail === "string") detail = data.detail;
    } catch {
      /* phản hồi không phải JSON */
    }
    if (res.status === 401 && token) onUnauthorized();
    throw new ApiError(detail, res.status);
  }
  if (blob) return res.blob();
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

export const api = {
  get: (path) => request(path),
  post: (path, body) => request(path, { method: "POST", body: body ?? {} }),
  put: (path, body) => request(path, { method: "PUT", body }),
  del: (path) => request(path, { method: "DELETE" }),
  upload: (path, form) => request(path, { method: "POST", form }),
  blob: (path) => request(path, { blob: true }),
};
