import { useEffect, useId, useState } from "react";
import { Camera, TriangleAlert } from "lucide-react";
import { Html5Qrcode } from "html5-qrcode";
import { Modal } from "./ui";
import { btnSecondary } from "../utils/styles";

/** Quét mã vạch ngang (ISBN / EAN-13 / CODE-128) & QR bằng Webcam / Camera điện thoại (html5-qrcode). */
export default function BarcodeScannerModal({ title = "Quét mã vạch / QR bằng Camera", wideBox = false, onScan, onClose }) {
  const regionId = useId().replace(/:/g, "");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const scanner = new Html5Qrcode(regionId);
    const onDecoded = (decoded) => {
      if (!active) return;
      active = false;
      scanner.stop().catch(() => {});
      onScan(decoded.trim());
      onClose();
    };
    const cfg = {
      fps: 12,
      qrbox: wideBox ? { width: 290, height: 150 } : { width: 240, height: 240 },
    };
    scanner
      .start({ facingMode: "environment" }, cfg, onDecoded, () => {})
      .catch(() => scanner.start({ facingMode: "user" }, cfg, onDecoded, () => {}))
      .catch((err) => {
        if (active) setError(`Không mở được Camera (${err?.message || err}). Hãy cấp quyền Camera cho trình duyệt.`);
      });

    return () => {
      active = false;
      try {
        if (scanner.isScanning) scanner.stop().catch(() => {});
      } catch {
        /* ignore */
      }
    };
  }, [regionId, onScan, onClose]);

  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <button onClick={onClose} className={btnSecondary}>
          Đóng
        </button>
      }
    >
      <div className="space-y-3">
        <p className="flex items-center gap-2 text-xs text-slate-600">
          <Camera size={15} className="text-blue-600" /> Đưa mã QR / mã vạch in trên sách hoặc thẻ sinh viên vào khung hình.
        </p>
        {error ? (
          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
            <TriangleAlert size={18} className="mt-0.5 shrink-0" />
            <p>{error}</p>
          </div>
        ) : (
          <div id={regionId} className="min-h-64 overflow-hidden rounded-xl bg-slate-900" />
        )}
      </div>
    </Modal>
  );
}
