import { useEffect, useRef, useState } from "react";
import { Language } from "../types";
import { translations } from "../lib/i18n";
import { XIcon } from "./icons";

/** Camera QR scanning via `getUserMedia` + `jsQR`; the decoder loads with the first scan. */
export function canScanQr(): boolean {
  return !!navigator.mediaDevices?.getUserMedia;
}

/** Decodes the current video frame; resolves with the QR text, or null when none is seen. */
type FrameDecoder = (video: HTMLVideoElement) => Promise<string | null>;

/** The parts of the Barcode Detection API used here; TS's DOM lib lacks it. */
interface NativeBarcodeDetector {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}
interface NativeBarcodeDetectorClass {
  new (options: { formats: string[] }): NativeBarcodeDetector;
  getSupportedFormats(): Promise<string[]>;
}

/** Long side of the frames jsQR decodes: mostly 640 px, every third try 960 px for dense codes. */
const SCAN_SIDES = [640, 640, 960];

/**
 * The cheapest decoder this browser offers: the native BarcodeDetector
 * (Chrome on Android and macOS), which decodes off the main thread, else jsQR
 * on a downscaled frame. Full 720p frames cost jsQR ~5-10x as much and kept a
 * phone's main thread saturated while scanning; the invite code decodes fine
 * at 640 px. The symbol is always dark on white, so jsQR skips the inverted pass.
 */
async function createFrameDecoder(): Promise<FrameDecoder> {
  const Native = (window as unknown as { BarcodeDetector?: NativeBarcodeDetectorClass }).BarcodeDetector;
  if (Native) {
    try {
      if ((await Native.getSupportedFormats()).includes("qr_code")) {
        const detector = new Native({ formats: ["qr_code"] });
        return async (video) => (await detector.detect(video))[0]?.rawValue || null;
      }
    } catch {
      // Unusable native detector: fall through to jsQR.
    }
  }

  // A large dependency only this overlay uses; the service worker precaches the chunk.
  const { default: jsQR } = await import("jsqr");
  // One canvas per scan size, so alternating sizes never reallocates a buffer.
  const surfaces = new Map<number, CanvasRenderingContext2D | null>();
  let attempt = 0;
  return async (video) => {
    const maxSide = SCAN_SIDES[attempt++ % SCAN_SIDES.length];
    const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.round(video.videoWidth * scale);
    const height = Math.round(video.videoHeight * scale);
    if (!surfaces.has(maxSide)) {
      surfaces.set(maxSide, document.createElement("canvas").getContext("2d", { willReadFrequently: true }));
    }
    const context = surfaces.get(maxSide);
    if (!context) return null;
    const { canvas } = context;
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    context.drawImage(video, 0, 0, width, height);
    const { data } = context.getImageData(0, 0, width, height);
    return jsQR(data, width, height, { inversionAttempts: "dontInvert" })?.data || null;
  };
}

interface QRScannerProps {
  language: Language;
  /** Fired once with the decoded text of the first QR code seen. */
  onResult: (text: string) => void;
  onClose: () => void;
}

/**
 * Fullscreen camera overlay resolving with the first decoded QR code. The
 * stream is torn down on unmount, cancel and successful scan alike.
 */
export default function QRScanner({ language, onResult, onClose }: QRScannerProps) {
  const t = translations[language];
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState(false);
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;

  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | null = null;
    let intervalId: ReturnType<typeof setInterval> | null = null;
    const stopStream = () => stream?.getTracks().forEach((track) => track.stop());

    (async () => {
      try {
        // Rear camera where available; 720p+ so dense QR codes stay readable.
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "environment",
            width: { ideal: 1280 },
            height: { ideal: 720 }
          },
          audio: false,
        });
        // Closed while waiting: the cleanup below ran before there was a stream to stop.
        if (cancelled) {
          stopStream();
          return;
        }
        const decode = await createFrameDecoder();
        if (cancelled) return;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        if (cancelled) return;

        let detecting = false;
        intervalId = setInterval(async () => {
          if (detecting || cancelled || video.readyState < 2) return;
          if (video.videoWidth === 0 || video.videoHeight === 0) return;
          detecting = true;
          try {
            const text = await decode(video);
            if (!cancelled && text) {
              // Stop scanning first, so a second frame can't report again.
              cancelled = true;
              if (intervalId) clearInterval(intervalId);
              onResultRef.current(text);
            }
          } catch (err) {
            console.error("QR Scanner capture/detection error:", err);
          } finally {
            detecting = false;
          }
        }, 250);
      } catch (err) {
        console.error("Failed to start the QR scanner:", err);
        stopStream();
        if (!cancelled) setError(true);
      }
    })();

    return () => {
      cancelled = true;
      if (intervalId) clearInterval(intervalId);
      stopStream();
      if (videoRef.current) videoRef.current.srcObject = null;
    };
  }, []);

  return (
    <div className="qr-scanner-overlay" role="dialog" aria-label={t.scanQrTitle}>
      <div className="qr-scanner-box">
        <video ref={videoRef} className="qr-scanner-video" playsInline muted />
        <div className="qr-scanner-frame" aria-hidden="true" />
      </div>
      {!error && <p className="muted qr-scanner-hint">{t.scanQrHint}</p>}
      {error && <p className="error-text">{t.cameraError}</p>}
      <button className="secondary-button qr-scanner-cancel" onClick={onClose} type="button">
        <XIcon size={16} /> {t.cancel}
      </button>
    </div>
  );
}
