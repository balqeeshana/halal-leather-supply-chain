import { useEffect, useRef, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { Html5Qrcode } from "html5-qrcode";
import { Camera, Download, QrCode, Upload, X } from "lucide-react";

interface BatchQrCardProps {
  batchId: string;
  productDetails?: string;
}

export function buildBatchVerificationUrl(batchId: string): string {
  const url = new URL(window.location.href);
  url.search = "";
  url.hash = "";
  url.searchParams.set("batch", batchId);
  return url.toString();
}

export function extractBatchIdFromQrText(rawText: string): string {
  const trimmed = rawText.trim();
  try {
    const parsed = new URL(trimmed);
    const param = parsed.searchParams.get("batch");
    if (param) return param.trim();
  } catch {
    // Not a URL; treat as raw batch ID.
  }
  return trimmed;
}

export function BatchQrCard({ batchId, productDetails }: BatchQrCardProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const verifyUrl = buildBatchVerificationUrl(batchId);

  const handleDownloadPng = () => {
    const canvas = wrapperRef.current?.querySelector("canvas");
    if (!canvas) return;
    const pngUrl = canvas.toDataURL("image/png");
    const link = document.createElement("a");
    link.href = pngUrl;
    link.download = `${batchId}-halal-qr.png`;
    link.click();
  };

  return (
    <div className="qr-card">
      <div className="qr-card-header">
        <QrCode size={18} />
        <span>Batch Verification QR Code</span>
      </div>
      <div className="qr-canvas-box" ref={wrapperRef}>
        <QRCodeCanvas
          value={verifyUrl}
          size={168}
          bgColor="#ffffff"
          fgColor="#18181b"
          level="M"
          includeMargin
        />
      </div>
      <div className="qr-meta">
        <strong>{batchId}</strong>
        {productDetails && <span className="muted small">{productDetails}</span>}
        <code className="qr-url-preview">{verifyUrl}</code>
      </div>
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        onClick={handleDownloadPng}
      >
        <Download size={15} />
        Download QR PNG
      </button>
    </div>
  );
}

interface QrScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBatchScanned: (batchId: string) => void;
}

export function QrScannerModal({
  isOpen,
  onClose,
  onBatchScanned,
}: QrScannerModalProps) {
  const [scanError, setScanError] = useState<string>("");
  const [cameraActive, setCameraActive] = useState(false);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const stopCamera = async () => {
    if (scannerRef.current) {
      try {
        if (scannerRef.current.isScanning) {
          await scannerRef.current.stop();
        }
        scannerRef.current.clear();
      } catch {
        // Ignore cleanup errors
      }
      scannerRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!isOpen) {
      void stopCamera();
      setScanError("");
    }
    return () => {
      void stopCamera();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const startCameraScan = async () => {
    setScanError("");
    try {
      await stopCamera();
      const instance = new Html5Qrcode("qr-reader-region");
      scannerRef.current = instance;
      setCameraActive(true);
      await instance.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        async (decodedText) => {
          const batchId = extractBatchIdFromQrText(decodedText);
          await stopCamera();
          onBatchScanned(batchId);
          onClose();
        },
        () => {
          // Per-frame decode failure is normal while scanning
        }
      );
    } catch (err) {
      setCameraActive(false);
      setScanError(
        err instanceof Error
          ? `Camera scan unavailable: ${err.message}. You can upload a QR image below instead.`
          : "Unable to start camera scanner. Try uploading a QR image instead."
      );
    }
  };

  const handleImageUpload = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setScanError("");
    await stopCamera();

    try {
      const instance = new Html5Qrcode("qr-file-region");
      const decodedText = await instance.scanFile(file, true);
      instance.clear();
      const batchId = extractBatchIdFromQrText(decodedText);
      onBatchScanned(batchId);
      onClose();
    } catch {
      setScanError(
        "Could not decode a QR code from that image. Make sure the image clearly shows a batch QR code."
      );
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card">
        <div className="modal-header">
          <div className="modal-title">
            <QrCode size={20} />
            <h3>Scan Product QR Code</h3>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              void stopCamera();
              onClose();
            }}
            aria-label="Close scanner"
          >
            <X size={18} />
          </button>
        </div>

        <p className="muted small">
          Scan a HalalNodes batch QR code using your webcam or upload a QR code
          PNG/JPG image to verify its on-chain history immediately.
        </p>

        <div className="scanner-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void startCameraScan()}
            disabled={cameraActive}
          >
            <Camera size={16} />
            {cameraActive ? "Camera Active..." : "Start Camera Scan"}
          </button>

          <label className="btn btn-secondary file-btn">
            <Upload size={16} />
            Upload QR Image
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handleImageUpload(e)}
              hidden
            />
          </label>
        </div>

        <div id="qr-reader-region" className="qr-reader-box" />
        <div id="qr-file-region" style={{ display: "none" }} />

        {scanError && <div className="alert alert-error">{scanError}</div>}
      </div>
    </div>
  );
}
