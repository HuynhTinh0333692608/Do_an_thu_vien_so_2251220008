import { useState } from "react";
import { Save } from "lucide-react";
import { Modal } from "./ui";
import { useAuth } from "../context/authContext";
import { api } from "../services/api";
import { btnPrimary, btnSecondary, inputCls, labelCls, ROLE_LABEL, ROLE_STYLE, TYPE_LABEL } from "../utils/styles";

/** Hồ sơ cá nhân: đổi tên hiển thị và mật khẩu. */
export default function ProfileModal({ onClose, notify }) {
  const { user, setUser } = useAuth();
  const [name, setName] = useState(user.name);
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [busy, setBusy] = useState(false);

  const saveName = async () => {
    setBusy(true);
    try {
      setUser(await api.put("/auth/me", { name }));
      notify("Đã cập nhật hồ sơ.", "success");
    } catch (e) {
      notify(e.message, "error");
    }
    setBusy(false);
  };

  const savePassword = async () => {
    if (pw.next !== pw.confirm) return notify("Mật khẩu mới nhập lại không khớp.", "error");
    setBusy(true);
    try {
      await api.post("/auth/change-password", { currentPassword: pw.current, newPassword: pw.next });
      notify("Đã đổi mật khẩu.", "success");
      setPw({ current: "", next: "", confirm: "" });
    } catch (e) {
      notify(e.message, "error");
    }
    setBusy(false);
  };

  return (
    <Modal
      title="Tài khoản của tôi"
      onClose={onClose}
      footer={
        <button onClick={onClose} className={btnSecondary}>
          Đóng
        </button>
      }
    >
      <div className="space-y-6">
        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${ROLE_STYLE[user.role]}`}>{ROLE_LABEL[user.role]}</span>
            <span>
              {TYPE_LABEL[user.type]} · {user.code}
              {user.className ? ` · Lớp ${user.className}` : ""}
              {user.subject ? ` · Môn: ${user.subject}` : ""}
            </span>
          </div>
          <div>
            <label className={labelCls}>Họ và tên</label>
            <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
          </div>
          <button onClick={saveName} disabled={busy || name.trim().length < 2 || name === user.name} className={btnPrimary}>
            <Save size={16} /> Lưu hồ sơ
          </button>
        </section>
        <section className="space-y-3 border-t border-slate-100 pt-5">
          <p className="text-sm font-bold text-slate-900">Đổi mật khẩu</p>
          <input type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} placeholder="Mật khẩu hiện tại" className={inputCls} />
          <input type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} placeholder="Mật khẩu mới (tối thiểu 6 ký tự)" className={inputCls} />
          <input type="password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} placeholder="Nhập lại mật khẩu mới" className={inputCls} />
          <button onClick={savePassword} disabled={busy || !pw.current || pw.next.length < 6} className={btnPrimary}>
            Đổi mật khẩu
          </button>
        </section>
      </div>
    </Modal>
  );
}
