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
  try {
    res = await fetch(BASE + path, { method, headers, body: payload });
  } catch {
    throw new ApiError("Không kết nối được máy chủ. Hãy kiểm tra Backend đã được khởi động chưa.", 0);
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
