import { useEffect, useId, useRef, useState } from "react";
import { Camera, ImageUp, TriangleAlert } from "lucide-react";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { Modal } from "./ui";
import { btnSecondary } from "../utils/styles";

const SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.QR_CODE,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
];

/** Quét mã vạch ngang (ISBN / EAN-13 / CODE-128) & QR bằng Camera (chống bật fullscreen & chống đơ trên iOS/Zalo). */
export default function BarcodeScannerModal({ title = "Quét mã vạch / QR bằng Camera", wideBox = false, onScan, onClose }) {
  const regionId = useId().replace(/:/g, "");
  const [error, setError] = useState("");
  const [scanHint, setScanHint] = useState("");
  const scannerRef = useRef(null);
  const fileRef = useRef(null);

  useEffect(() => {
    let active = true;
    const container = document.getElementById(regionId);

    // Chặn iOS Safari / Zalo WebView tự bật trình phát video toàn màn hình & tự động phát lại nếu bị pause
    const lockVideoInline = (video) => {
      if (!video || video.dataset.inlineLocked) return;
      video.dataset.inlineLocked = "1";
      video.setAttribute("playsinline", "true");
      video.setAttribute("webkit-playsinline", "true");
      video.setAttribute("muted", "true");
      video.setAttribute("autoplay", "true");
      video.muted = true;
      video.playsInline = true;
      video.controls = false;
      video.disablePictureInPicture = true;
      video.style.pointerEvents = "none";
      video.addEventListener("pause", () => {
        if (active) video.play().catch(() => {});
      });
    };

    const observer = container
      ? new MutationObserver(() => {
          container.querySelectorAll("video").forEach(lockVideoInline);
        })
      : null;
    if (observer && container) {
      observer.observe(container, { childList: true, subtree: true });
    }

    const scanner = new Html5Qrcode(regionId, {
      formatsToSupport: SUPPORTED_FORMATS,
      experimentalFeatures: { useBarCodeDetectorIfSupported: true },
      verbose: false,
    });
    scannerRef.current = scanner;

    const onDecoded = (decoded) => {
      if (!active) return;
      active = false;
      scanner.stop().catch(() => {});
      onScan(decoded.trim());
      onClose();
    };

    const cfg = {
      fps: 12,
      qrbox: (vw, vh) => {
        if (wideBox) {
          return {
            width: Math.min(300, Math.max(180, Math.floor(vw * 0.86))),
            height: Math.min(150, Math.max(95, Math.floor(vh * 0.42))),
          };
        }
        const side = Math.min(240, Math.max(160, Math.floor(Math.min(vw, vh) * 0.72)));
        return { width: side, height: side };
      },
      aspectRatio: wideBox ? 1.5 : 1.0,
    };

    const startCam = async () => {
      try {
        await scanner.start(
          { facingMode: "environment" },
          cfg,
          onDecoded,
          () => {},
        );
      } catch {
        try {
          await scanner.start({ facingMode: "user" }, cfg, onDecoded, () => {});
        } catch (err) {
          if (active) setError(`Không mở được Camera (${err?.message || err}). Bạn có thể dùng nút "Chụp ảnh mã vạch" bên dưới.`);
        }
      }
      if (container) container.querySelectorAll("video").forEach(lockVideoInline);
    };

    startCam();

    return () => {
      active = false;
      observer?.disconnect();
      try {
        if (scanner.isScanning) scanner.stop().catch(() => {});
      } catch {
        /* ignore */
      }
    };
  }, [regionId, wideBox, onScan, onClose]);

  const handlePhotoScan = async (file) => {
    if (!file || !scannerRef.current) return;
    setScanHint("Đang đọc mã vạch từ ảnh vừa chụp…");
    try {
      if (scannerRef.current.isScanning) {
        await scannerRef.current.stop().catch(() => {});
      }
      const decoded = await scannerRef.current.scanFile(file, false);
      onScan(decoded.trim());
      onClose();
    } catch {
      setScanHint("Không nhận diện được mã trong ảnh — hãy chụp rõ, sát mã vạch và đủ sáng hơn.");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <input ref={fileRef} type="file" hidden accept="image/*" capture="environment" onChange={(e) => handlePhotoScan(e.target.files?.[0])} />
          <button type="button" onClick={() => fileRef.current?.click()} className={btnSecondary}>
            <ImageUp size={15} /> Chụp ảnh mã vạch
          </button>
          <button onClick={onClose} className={btnSecondary}>
            Đóng
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="flex items-center gap-2 text-xs text-slate-600">
          <Camera size={15} className="shrink-0 text-red-700" />
          Đưa mã vạch / QR vào khung sáng (không chạm vào khung video; nếu dùng Zalo trên iPhone có thể bấm <b>Chụp ảnh mã vạch</b> để quét nhanh hơn).
        </p>
        {scanHint && <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">{scanHint}</p>}
        {error ? (
          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
            <TriangleAlert size={18} className="mt-0.5 shrink-0" />
            <p>{error}</p>
          </div>
        ) : (
          <div id={regionId} className="pointer-events-none min-h-60 select-none overflow-hidden rounded-xl bg-slate-950" />
        )}
      </div>
    </Modal>
  );
}
