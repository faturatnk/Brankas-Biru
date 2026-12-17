import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Camera,
  Check,
  Crop,
  FolderOpen,
  Maximize2,
  RotateCw,
  ScanText,
  Sparkles,
  SwitchCamera,
  X,
  Zap,
  ZapOff,
} from 'lucide-react';
import { AppLanguage } from '../types/vault';
import { ModalPortal } from './ModalPortal';
import { OCRReadResult, parseIndonesianDocMetadata, readDocumentOCR } from '../utils/ocrReader';
import { importPDFFileToImages } from '../utils/pdfImporter';
import {
  applyPerspectiveCropAndFilter,
  DEFAULT_QUAD,
  detectDocumentQuad,
  Point,
  Quad,
  ScanFilter,
} from '../utils/scannerEngine';

interface CamScannerModalProps {
  lang: AppLanguage;
  smartCamera?: boolean;
  onClose: () => void;
  onComplete: (result: {
    pages: string[];
    ocrResult?: OCRReadResult;
    suggestedFilename?: string;
  }) => void;
}

export const CamScannerModal: React.FC<CamScannerModalProps> = ({
  lang,
  smartCamera = true,
  onClose,
  onComplete,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileManagerInputRef = useRef<HTMLInputElement>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement>(null);
  const cropBoxRef = useRef<HTMLDivElement>(null);

  const [step, setStep] = useState<'camera' | 'crop'>('camera');
  const [captureMode, setCaptureMode] = useState<'manual' | 'auto'>('auto');
  const [torchOn, setTorchOn] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [flashBurst, setFlashBurst] = useState(false);

  // Live detection state
  const [liveQuad, setLiveQuad] = useState<Quad>(DEFAULT_QUAD);
  const [autoProgress, setAutoProgress] = useState(0);
  const lastQuadRef = useRef<Quad>(DEFAULT_QUAD);
  const stabilityRef = useRef(0);

  // Captured / Crop studio state
  const [capturedPages, setCapturedPages] = useState<string[]>([]);
  const [rawImage, setRawImage] = useState<string>('');
  const [cropQuad, setCropQuad] = useState<Quad>(DEFAULT_QUAD);
  const [activeFilter, setActiveFilter] = useState<ScanFilter>(smartCamera ? 'magic' : 'original');
  const [rotation, setRotation] = useState(0);
  const [draggingCorner, setDraggingCorner] = useState<number | null>(null);
  const [previewCropped, setPreviewCropped] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<number | null>(null);
  const [runOcrOnApply, setRunOcrOnApply] = useState(true);
  const [pendingFilename, setPendingFilename] = useState<string | undefined>(undefined);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  const startCamera = useCallback(async () => {
    stopCamera();
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        lang === 'id'
          ? 'Browser ini belum mendukung kamera langsung. Gunakan tombol kamera perangkat atau File Manager.'
          : 'Live camera unavailable. Use device camera or File Manager below.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode,
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
    } catch {
      setCameraError(
        lang === 'id'
          ? 'Izin kamera tidak tersedia atau perangkat tidak memiliki kamera. Anda tetap bisa memotret via kamera perangkat atau mengimpor PDF/Foto dari File Manager.'
          : 'Camera permission unavailable. Use device camera or import PDF/Image from File Manager.'
      );
    }
  }, [facingMode, lang, stopCamera]);

  useEffect(() => {
    if (step === 'camera') {
      startCamera();
    } else {
      stopCamera();
    }
    return () => stopCamera();
  }, [step, startCamera, stopCamera]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      // Torch not supported on this hardware
    }
  };

  const captureFromVideo = useCallback(() => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    setFlashBurst(true);
    setTimeout(() => setFlashBurst(false), 180);

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.94);

    // Run immediate autocrop detection on the captured frame
    const { quad } = detectDocumentQuad(canvas);
    setRawImage(dataUrl);
    setCropQuad(quad);
    setRotation(0);
    setPreviewCropped(null);
    setAutoProgress(0);
    stabilityRef.current = 0;
    setStep('crop');
  }, []);

  // Real-time document edge detection + auto-capture timer
  useEffect(() => {
    if (step !== 'camera' || cameraError) return;

    const timer = window.setInterval(() => {
      const video = videoRef.current;
      if (!video || video.readyState < 2) return;

      const { quad, confidence } = detectDocumentQuad(video);
      setLiveQuad(quad);

      if (captureMode !== 'auto') {
        setAutoProgress(0);
        stabilityRef.current = 0;
        return;
      }

      // Check how steady the detected corners are between frames
      const prev = lastQuadRef.current;
      const movement =
        quad.reduce((acc, pt, idx) => acc + Math.hypot(pt.x - prev[idx].x, pt.y - prev[idx].y), 0) / 4;
      lastQuadRef.current = quad;

      if (confidence >= 0.45 && movement < 0.045) {
        stabilityRef.current = Math.min(100, stabilityRef.current + 14);
      } else {
        stabilityRef.current = Math.max(0, stabilityRef.current - 18);
      }

      setAutoProgress(stabilityRef.current);

      if (stabilityRef.current >= 100) {
        captureFromVideo();
      }
    }, 130);

    return () => window.clearInterval(timer);
  }, [step, cameraError, captureMode, captureFromVideo]);

  // Handle File Manager (PDF or Images)
  const handleFileManagerPick = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setIsProcessing(true);

    try {
      const file = files[0];
      setPendingFilename(file.name.replace(/\.[^.]+$/, ''));

      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        const pdfRes = await importPDFFileToImages(file);
        if (pdfRes.pages.length > 0) {
          // If PDF already has embedded text, pass straight through or allow crop on page 1
          let ocrResult: OCRReadResult | undefined;
          if (pdfRes.extractedText.trim()) {
            ocrResult = parseIndonesianDocMetadata(pdfRes.extractedText);
          } else if (runOcrOnApply) {
            setOcrProgress(0);
            try {
              ocrResult = await readDocumentOCR(pdfRes.pages[0], setOcrProgress);
            } catch {
              // Offline fallback if tesseract data unavailable
            }
            setOcrProgress(null);
          }

          onComplete({
            pages: pdfRes.pages,
            ocrResult,
            suggestedFilename: file.name.replace(/\.[^.]+$/, ''),
          });
          return;
        }
      }

      // Image file(s)
      const imgDataUrls: string[] = [];
      for (const f of Array.from(files)) {
        if (!f.type.startsWith('image/')) continue;
        const url = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.readAsDataURL(f);
        });
        imgDataUrls.push(url);
      }

      if (imgDataUrls.length === 1) {
        // Open CamScanner crop studio on the selected image so user can auto-crop & enhance!
        const img = new Image();
        img.onload = () => {
          const { quad } = detectDocumentQuad(img);
          setRawImage(imgDataUrls[0]);
          setCropQuad(quad);
          setRotation(0);
          setPreviewCropped(null);
          setStep('crop');
          setIsProcessing(false);
        };
        img.src = imgDataUrls[0];
        return;
      } else if (imgDataUrls.length > 1) {
        let ocrResult: OCRReadResult | undefined;
        if (runOcrOnApply) {
          setOcrProgress(0);
          try {
            ocrResult = await readDocumentOCR(imgDataUrls[0], setOcrProgress);
          } catch {
            // Offline fallback
          }
          setOcrProgress(null);
        }
        onComplete({
          pages: imgDataUrls,
          ocrResult,
          suggestedFilename: file.name.replace(/\.[^.]+$/, ''),
        });
      }
    } finally {
      setIsProcessing(false);
    }
  };

  // Update preview whenever filter or rotation changes in Crop Studio
  const renderLiveFilterPreview = useCallback(
    async (quad: Quad, filter: ScanFilter, rot: number) => {
      if (!rawImage) return;
      setIsProcessing(true);
      try {
        const res = await applyPerspectiveCropAndFilter(rawImage, quad, filter, rot);
        setPreviewCropped(res);
      } finally {
        setIsProcessing(false);
      }
    },
    [rawImage]
  );

  // Corner drag handler in Crop Studio
  const handleCornerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingCorner === null || !cropBoxRef.current) return;
    const rect = cropBoxRef.current.getBoundingClientRect();
    const nx = Math.max(0.01, Math.min(0.99, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0.01, Math.min(0.99, (e.clientY - rect.top) / rect.height));
    setCropQuad((prev) => {
      const next: Quad = [...prev] as Quad;
      next[draggingCorner] = { x: nx, y: ny };
      return next;
    });
    setPreviewCropped(null);
  };

  const handleAutoCropReDetect = () => {
    if (!rawImage) return;
    const img = new Image();
    img.onload = () => {
      const { quad } = detectDocumentQuad(img);
      setCropQuad(quad);
      setPreviewCropped(null);
    };
    img.src = rawImage;
  };

  const handleConfirmPage = async (addMore: boolean) => {
    if (!rawImage) return;
    setIsProcessing(true);
    try {
      const finalImg =
        previewCropped ||
        (await applyPerspectiveCropAndFilter(rawImage, cropQuad, activeFilter, rotation));
      const allPages = [...capturedPages, finalImg];

      if (addMore) {
        setCapturedPages(allPages);
        setStep('camera');
        setRawImage('');
        setPreviewCropped(null);
        setIsProcessing(false);
        return;
      }

      let ocrResult: OCRReadResult | undefined;
      if (runOcrOnApply) {
        setOcrProgress(0);
        try {
          ocrResult = await readDocumentOCR(allPages[0], setOcrProgress);
        } catch {
          // Graceful offline fallback if traineddata not yet cached
        }
        setOcrProgress(null);
      }

      onComplete({
        pages: allPages,
        ocrResult,
        suggestedFilename: pendingFilename,
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const polygonPoints = (q: Quad) =>
    q.map((p: Point) => `${(p.x * 100).toFixed(2)},${(p.y * 100).toFixed(2)}`).join(' ');

  return (
    <ModalPortal>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[80] h-[100dvh] bg-slate-950 text-white flex flex-col overflow-hidden"
      >
      {/* Hidden Inputs for File Manager (PDF/Image) & Native Camera fallback */}
      <input
        ref={fileManagerInputRef}
        type="file"
        accept="image/*,application/pdf,.pdf"
        multiple
        className="hidden"
        onChange={(e) => handleFileManagerPick(e.target.files)}
      />
      <input
        ref={nativeCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => handleFileManagerPick(e.target.files)}
      />

      {step === 'camera' && (
        <>
          {/* Top Camera Bar */}
          <div className="relative z-20 flex items-center justify-between px-4 pt-4 pb-2 bg-gradient-to-b from-black/75 to-transparent">
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup kamera"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-md transition-colors"
            >
              <X className="w-6 h-6" />
            </button>

            <div className="text-center">
              <div className="text-xs font-semibold text-sky-300">
                {captureMode === 'auto'
                  ? autoProgress > 20
                    ? lang === 'id'
                      ? 'Dokumen terdeteksi — tahan stabil...'
                      : 'Document detected — hold steady...'
                    : lang === 'id'
                    ? 'Arahkan kamera ke dokumen'
                    : 'Point camera at document'
                  : lang === 'id'
                  ? 'Mode Manual'
                  : 'Manual Mode'}
              </div>
              {capturedPages.length > 0 && (
                <div className="text-[11px] text-white/75 tabular-nums">
                  {capturedPages.length} {lang === 'id' ? 'halaman siap' : 'pages ready'}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
                aria-label="Ganti kamera"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-md transition-colors"
              >
                <SwitchCamera className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={toggleTorch}
                aria-label="Lampu kilat"
                className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full backdrop-blur-md transition-colors ${
                  torchOn ? 'bg-amber-400 text-slate-950' : 'bg-white/10 hover:bg-white/20'
                }`}
              >
                {torchOn ? <Zap className="w-5 h-5" /> : <ZapOff className="w-5 h-5" />}
              </button>
            </div>
          </div>

          {/* Live Camera Viewfinder */}
          <div className="relative flex-1 min-h-0 flex items-center justify-center overflow-hidden bg-black">
            {cameraError ? (
              <div className="max-w-sm mx-auto p-5 text-center space-y-4 overflow-y-auto max-h-full">
                <div className="h-16 w-16 rounded-3xl bg-sky-500/20 border border-sky-400/30 flex items-center justify-center mx-auto text-sky-300">
                  <Camera className="w-8 h-8" />
                </div>
                <p className="text-sm text-slate-200 leading-relaxed">{cameraError}</p>
                <div className="flex flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={() => nativeCameraInputRef.current?.click()}
                    className="w-full min-h-[46px] rounded-2xl bg-sky-600 hover:bg-sky-700 text-sm font-semibold text-white flex items-center justify-center gap-2"
                  >
                    <Camera className="w-4 h-4" />
                    <span>{lang === 'id' ? 'Buka Kamera Perangkat' : 'Open Device Camera'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fileManagerInputRef.current?.click()}
                    className="w-full min-h-[46px] rounded-2xl bg-white/15 hover:bg-white/25 text-sm font-semibold text-white flex items-center justify-center gap-2"
                  >
                    <FolderOpen className="w-4 h-4" />
                    <span>
                      {lang === 'id'
                        ? 'Pilih dari File Manager (PDF / Gambar)'
                        : 'Pick from File Manager (PDF / Image)'}
                    </span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className="h-full w-full object-cover"
                />

                {/* Live Document Edge Detection Polygon */}
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                >
                  <polygon
                    points={polygonPoints(liveQuad)}
                    fill="rgba(56, 189, 248, 0.14)"
                    stroke="#38BDF8"
                    strokeWidth="0.65"
                    strokeLinejoin="round"
                  />
                  {liveQuad.map((pt, i) => (
                    <circle
                      key={i}
                      cx={pt.x * 100}
                      cy={pt.y * 100}
                      r="1.4"
                      fill="#FFFFFF"
                      stroke="#0284C7"
                      strokeWidth="0.6"
                    />
                  ))}
                </svg>

                {flashBurst && <div className="pointer-events-none absolute inset-0 bg-white/80" />}
              </>
            )}
          </div>

          {/* Bottom Controls matching MLKit / CamScanner layout */}
          <div className="relative z-20 bg-black/90 px-4 sm:px-6 pt-4 pb-5 space-y-4 shrink-0">
            <div className="flex items-center justify-between max-w-sm mx-auto">
              {/* Left: File Manager Import (PDF & Images) */}
              <button
                type="button"
                onClick={() => fileManagerInputRef.current?.click()}
                title={lang === 'id' ? 'Impor dari File Manager (PDF/Foto)' : 'Import PDF / Image'}
                className="h-13 w-13 rounded-full border-2 border-white/50 bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
              >
                <FolderOpen className="w-5 h-5 text-white" />
              </button>

              {/* Center: Shutter Button + Auto-Capture Progress Ring */}
              <div className="relative flex items-center justify-center">
                <svg className="w-22 h-22 -rotate-90 pointer-events-none" viewBox="0 0 88 88">
                  <circle
                    cx="44"
                    cy="44"
                    r="40"
                    fill="none"
                    stroke="rgba(255,255,255,0.28)"
                    strokeWidth="3.5"
                  />
                  {captureMode === 'auto' && autoProgress > 0 && (
                    <circle
                      cx="44"
                      cy="44"
                      r="40"
                      fill="none"
                      stroke="#38BDF8"
                      strokeWidth="4"
                      strokeLinecap="round"
                      strokeDasharray={2 * Math.PI * 40}
                      strokeDashoffset={2 * Math.PI * 40 * (1 - autoProgress / 100)}
                      className="transition-all duration-100"
                    />
                  )}
                </svg>
                <button
                  type="button"
                  disabled={Boolean(cameraError)}
                  onClick={captureFromVideo}
                  aria-label="Ambil foto dokumen"
                  className="absolute h-16 w-16 rounded-full bg-white hover:bg-sky-50 active:scale-90 transition-transform disabled:opacity-40"
                />
              </div>

              {/* Right: Finish Multi-Page or Native Camera Fallback */}
              {capturedPages.length > 0 ? (
                <button
                  type="button"
                  onClick={() =>
                    onComplete({
                      pages: capturedPages,
                      suggestedFilename: pendingFilename,
                    })
                  }
                  className="h-13 px-3.5 rounded-full bg-sky-600 hover:bg-sky-700 text-xs font-bold text-white flex items-center gap-1"
                >
                  <Check className="w-4 h-4" />
                  <span>{capturedPages.length}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => nativeCameraInputRef.current?.click()}
                  title={lang === 'id' ? 'Kamera Perangkat' : 'System Camera'}
                  className="h-13 w-13 rounded-full border-2 border-white/35 bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
                >
                  <Camera className="w-5 h-5 text-white" />
                </button>
              )}
            </div>

            {/* Segmented Mode Toggle: Manual | Auto capture */}
            <div className="flex justify-center">
              <div className="inline-flex items-center rounded-full bg-white/12 p-1 border border-white/10">
                <button
                  type="button"
                  onClick={() => setCaptureMode('manual')}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all ${
                    captureMode === 'manual'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-white/80 hover:text-white'
                  }`}
                >
                  Manual
                </button>
                <button
                  type="button"
                  onClick={() => setCaptureMode('auto')}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all ${
                    captureMode === 'auto'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-white/80 hover:text-white'
                  }`}
                >
                  Auto capture
                </button>
              </div>
            </div>

            <p className="text-center text-[11px] text-white/65">
              {lang === 'id'
                ? 'BrankasBiru memproses pemindaian, auto-crop, dan baca teks secara lokal di perangkat.'
                : 'BrankasBiru processes scan, auto-crop, and OCR locally on your device.'}
            </p>
          </div>
        </>
      )}

      {/* CamScanner Crop & Enhance Studio */}
      {step === 'crop' && (
        <>
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-slate-900 shrink-0">
            <button
              type="button"
              onClick={() => {
                setStep('camera');
                setPreviewCropped(null);
              }}
              className="min-h-[40px] px-3 rounded-xl text-xs font-semibold text-slate-300 hover:bg-white/10"
            >
              {lang === 'id' ? 'Ulangi' : 'Retake'}
            </button>
            <h2 className="text-xs sm:text-sm font-bold text-center leading-tight px-2">
              {lang === 'id' ? 'Auto Crop & Filter CamScanner' : 'Auto Crop & Enhance'}
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full hover:bg-white/10 shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Interactive 4-Corner Perspective Crop Canvas */}
          <div className="flex-1 min-h-0 flex items-center justify-center p-3 sm:p-5 bg-slate-950 overflow-hidden">
            {previewCropped ? (
              <div className="relative max-h-[38dvh] sm:max-h-[52dvh] rounded-2xl overflow-hidden shadow-2xl border border-white/15">
                <img
                  src={previewCropped}
                  alt="Hasil Crop & Filter"
                  className="max-h-[38dvh] sm:max-h-[52dvh] max-w-full w-auto object-contain"
                />
                <button
                  type="button"
                  onClick={() => setPreviewCropped(null)}
                  className="absolute bottom-3 right-3 px-3 py-1.5 rounded-xl bg-slate-900/85 text-xs font-semibold text-white border border-white/20"
                >
                  {lang === 'id' ? 'Atur Sudut Crop' : 'Adjust Corners'}
                </button>
              </div>
            ) : (
              <div
                ref={cropBoxRef}
                onPointerMove={handleCornerPointerMove}
                onPointerUp={() => setDraggingCorner(null)}
                onPointerLeave={() => setDraggingCorner(null)}
                className="relative inline-block max-h-[38dvh] sm:max-h-[52dvh] select-none touch-none"
              >
                <img
                  src={rawImage}
                  alt="Foto Dokumen"
                  style={{ transform: `rotate(${rotation}deg)` }}
                  className="max-h-[38dvh] sm:max-h-[52dvh] max-w-full w-auto object-contain rounded-xl pointer-events-none"
                />

                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  className="absolute inset-0 h-full w-full pointer-events-none"
                >
                  <polygon
                    points={polygonPoints(cropQuad)}
                    fill="rgba(14, 165, 233, 0.16)"
                    stroke="#38BDF8"
                    strokeWidth="0.7"
                  />
                </svg>

                {cropQuad.map((pt, idx) => (
                  <div
                    key={idx}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                      setDraggingCorner(idx);
                    }}
                    style={{
                      left: `${pt.x * 100}%`,
                      top: `${pt.y * 100}%`,
                    }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 h-8 w-8 rounded-full flex items-center justify-center cursor-grab active:cursor-grabbing"
                  >
                    <div className="h-5 w-5 rounded-full bg-sky-500 border-2 border-white shadow-lg" />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Crop Actions & CamScanner Filters */}
          <div className="bg-slate-900 border-t border-white/10 p-3.5 sm:p-4 space-y-3 shrink-0 max-h-[48dvh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2 max-w-lg mx-auto">
              <button
                type="button"
                onClick={handleAutoCropReDetect}
                className="flex-1 min-h-[38px] rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Crop className="w-3.5 h-3.5 text-sky-400" />
                <span>Auto Crop</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCropQuad([
                    { x: 0.01, y: 0.01 },
                    { x: 0.99, y: 0.01 },
                    { x: 0.99, y: 0.99 },
                    { x: 0.01, y: 0.99 },
                  ]);
                  setPreviewCropped(null);
                }}
                className="flex-1 min-h-[38px] rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Maximize2 className="w-3.5 h-3.5 text-sky-400" />
                <span>{lang === 'id' ? 'Penuh' : 'Full'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextRot = (rotation + 90) % 360;
                  setRotation(nextRot);
                  setPreviewCropped(null);
                }}
                className="flex-1 min-h-[38px] rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <RotateCw className="w-3.5 h-3.5 text-sky-400" />
                <span>{lang === 'id' ? 'Putar' : 'Rotate'}</span>
              </button>
            </div>

            {/* Filter Presets */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-w-lg mx-auto">
              {(
                [
                  { id: 'original', label: lang === 'id' ? 'Asli' : 'Original' },
                  { id: 'magic', label: 'Magic Color' },
                  { id: 'bw', label: lang === 'id' ? 'Jelas B&W' : 'Crisp B&W' },
                  { id: 'lighten', label: lang === 'id' ? 'Cerahkan' : 'Lighten' },
                ] as { id: ScanFilter; label: string }[]
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setActiveFilter(f.id);
                    renderLiveFilterPreview(cropQuad, f.id, rotation);
                  }}
                  className={`min-h-[38px] px-2 rounded-xl text-[11px] font-semibold transition-all flex items-center justify-center gap-1 ${
                    activeFilter === f.id
                      ? 'bg-sky-600 text-white'
                      : 'bg-white/8 text-slate-300 hover:bg-white/15'
                  }`}
                >
                  {f.id === 'magic' && <Sparkles className="w-3 h-3" />}
                  <span>{f.label}</span>
                </button>
              ))}
            </div>

            {/* OCR Toggle */}
            <div className="flex items-center justify-between max-w-lg mx-auto px-1">
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={runOcrOnApply}
                  onChange={(e) => setRunOcrOnApply(e.target.checked)}
                  className="rounded text-sky-600"
                />
                <ScanText className="w-4 h-4 text-sky-400" />
                <span>
                  {lang === 'id'
                    ? 'Baca teks foto otomatis (OCR & deteksi NIK/Jenis)'
                    : 'Auto-read photo text (OCR)'}
                </span>
              </label>
            </div>

            {/* Confirm Actions */}
            <div className="flex gap-2.5 max-w-lg mx-auto">
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => handleConfirmPage(true)}
                className="min-h-[46px] px-4 rounded-2xl bg-white/12 hover:bg-white/20 text-xs font-semibold text-white disabled:opacity-40"
              >
                {lang === 'id' ? '+ Halaman' : '+ Page'}
              </button>
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => handleConfirmPage(false)}
                className="flex-1 min-h-[46px] rounded-2xl bg-sky-600 hover:bg-sky-700 text-sm font-semibold text-white flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {isProcessing ? (
                  <span>
                    {ocrProgress !== null
                      ? lang === 'id'
                        ? `Membaca teks foto (${ocrProgress}%)...`
                        : `Reading text (${ocrProgress}%)...`
                      : lang === 'id'
                      ? 'Memproses Auto-Crop...'
                      : 'Processing Auto-Crop...'}
                  </span>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    <span>
                      {lang === 'id'
                        ? `Gunakan Hasil (${capturedPages.length + 1} hal)`
                        : `Use Scan (${capturedPages.length + 1})`}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </>
      )}
      </motion.div>
    </ModalPortal>
  );
};
