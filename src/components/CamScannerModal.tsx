import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Camera,
  Check,
  CreditCard,
  Crop,
  FileUp,
  FolderOpen,
  Grid3x3,
  ImagePlus,
  Layers,
  Maximize2,
  MoreVertical,
  PenTool,
  RotateCw,
  ScanLine,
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

type CameraPresetMode = 'idcard' | 'scan' | 'ocr' | 'sign';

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
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement>(null);
  const cropBoxRef = useRef<HTMLDivElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  const [step, setStep] = useState<'camera' | 'crop'>('camera');
  const [batchMode, setBatchMode] = useState<'single' | 'batch'>('single');
  const [presetMode, setPresetMode] = useState<CameraPresetMode>('scan');
  const [autoCapture, setAutoCapture] = useState<boolean>(smartCamera);
  const [hdQuality, setHdQuality] = useState<boolean>(true);
  const [showGrid, setShowGrid] = useState<boolean>(false);
  const [showMoreMenu, setShowMoreMenu] = useState<boolean>(false);
  const [torchOn, setTorchOn] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [flashBurst, setFlashBurst] = useState(false);

  // Live detection refs (updated directly in SVG DOM to avoid per-frame React re-renders)
  const [isDocLocked, setIsDocLocked] = useState(false);
  const isDocLockedRef = useRef(false);
  const lastQuadRef = useRef<Quad>(DEFAULT_QUAD);
  const stabilityRef = useRef(0);
  const livePolyRef = useRef<SVGPolygonElement>(null);
  const liveCircleRefs = useRef<(SVGCircleElement | null)[]>([]);
  const autoRingRef = useRef<SVGCircleElement>(null);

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
  const [runOcrOnApply, setRunOcrOnApply] = useState(false);
  const [pendingFilename, setPendingFilename] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!showMoreMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setShowMoreMenu(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [showMoreMenu]);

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
          ? 'Browser ini belum mendukung kamera langsung. Gunakan tombol kamera perangkat, Galeri, atau File PDF.'
          : 'Live camera unavailable. Use device camera, Gallery, or PDF File below.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode,
          aspectRatio: { ideal: 3 / 4 },
          width: { ideal: hdQuality ? 1200 : 900 },
          height: { ideal: hdQuality ? 1600 : 1200 },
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
          ? 'Izin kamera tidak tersedia atau perangkat tanpa kamera. Gunakan Galeri, File PDF, atau Kamera Perangkat.'
          : 'Camera permission unavailable. Use Gallery, PDF File, or System Camera.'
      );
    }
  }, [facingMode, hdQuality, lang, stopCamera]);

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
      // Torch not supported on hardware
    }
  };

  const handleSelectPreset = (mode: CameraPresetMode) => {
    setPresetMode(mode);
    if (mode === 'sign') {
      setActiveFilter('bw');
    } else if (mode === 'ocr') {
      setActiveFilter('magic');
      setRunOcrOnApply(true);
    } else if (mode === 'idcard') {
      setActiveFilter('magic');
    } else {
      setActiveFilter(smartCamera ? 'magic' : 'original');
    }
  };

  const cycleQuickFilter = () => {
    const order: ScanFilter[] = ['magic', 'bw', 'original'];
    const idx = order.indexOf(activeFilter);
    setActiveFilter(order[(idx + 1) % order.length]);
  };

  const finishWithPages = useCallback(
    async (pagesToFinish: string[], suggestedFilename?: string) => {
      if (pagesToFinish.length === 0) return;
      setIsProcessing(true);
      try {
        let ocrResult: OCRReadResult | undefined;
        if (runOcrOnApply) {
          setOcrProgress(0);
          try {
            ocrResult = await readDocumentOCR(pagesToFinish[0], setOcrProgress);
          } catch {
            // Offline fallback
          }
          setOcrProgress(null);
        }
        onComplete({
          pages: pagesToFinish,
          ocrResult,
          suggestedFilename: suggestedFilename ?? pendingFilename,
        });
      } finally {
        setIsProcessing(false);
      }
    },
    [onComplete, pendingFilename, runOcrOnApply]
  );

  const captureFromVideo = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    setFlashBurst(true);
    setTimeout(() => setFlashBurst(false), 180);

    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const targetRatio = 3 / 4;
    const currentRatio = vw / vh;
    let sx = 0;
    let sy = 0;
    let sw = vw;
    let sh = vh;
    if (currentRatio > targetRatio) {
      sw = Math.round(vh * targetRatio);
      sx = Math.round((vw - sw) / 2);
    } else if (currentRatio < targetRatio) {
      sh = Math.round(vw / targetRatio);
      sy = Math.round((vh - sh) / 2);
    }

    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, sw, sh);
    const dataUrl = canvas.toDataURL('image/jpeg', hdQuality ? 0.95 : 0.85);
    const { quad } = detectDocumentQuad(canvas);

    stabilityRef.current = 0;
    isDocLockedRef.current = false;
    setIsDocLocked(false);
    if (autoRingRef.current) {
      autoRingRef.current.style.opacity = '0';
    }

    if (batchMode === 'batch') {
      setIsProcessing(true);
      try {
        const processed = await applyPerspectiveCropAndFilter(dataUrl, quad, activeFilter, 0);
        setCapturedPages((prev) => [...prev, processed]);
      } finally {
        setIsProcessing(false);
      }
      return;
    }

    setRawImage(dataUrl);
    setCropQuad(quad);
    setRotation(0);
    setPreviewCropped(null);
    setStep('crop');
  }, [activeFilter, batchMode, hdQuality]);

  // Real-time document edge detection + auto-capture timer (zero React re-renders per frame)
  useEffect(() => {
    if (step !== 'camera' || cameraError || isProcessing) return;

    const ringCirc = 2 * Math.PI * 39;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      const video = videoRef.current;
      if (!video || video.readyState < 2) return;

      const { quad, confidence } = detectDocumentQuad(video);

      if (livePolyRef.current) {
        livePolyRef.current.setAttribute(
          'points',
          `${(quad[0].x * 100).toFixed(2)},${(quad[0].y * 100).toFixed(2)} ${(quad[1].x * 100).toFixed(2)},${(quad[1].y * 100).toFixed(2)} ${(quad[2].x * 100).toFixed(2)},${(quad[2].y * 100).toFixed(2)} ${(quad[3].x * 100).toFixed(2)},${(quad[3].y * 100).toFixed(2)}`
        );
      }
      for (let i = 0; i < 4; i++) {
        const circle = liveCircleRefs.current[i];
        if (circle) {
          circle.setAttribute('cx', (quad[i].x * 100).toFixed(2));
          circle.setAttribute('cy', (quad[i].y * 100).toFixed(2));
        }
      }

      if (!autoCapture) {
        stabilityRef.current = 0;
        if (autoRingRef.current) {
          autoRingRef.current.style.opacity = '0';
        }
        if (isDocLockedRef.current) {
          isDocLockedRef.current = false;
          setIsDocLocked(false);
        }
        return;
      }

      const prev = lastQuadRef.current;
      const movement =
        (Math.hypot(quad[0].x - prev[0].x, quad[0].y - prev[0].y) +
          Math.hypot(quad[1].x - prev[1].x, quad[1].y - prev[1].y) +
          Math.hypot(quad[2].x - prev[2].x, quad[2].y - prev[2].y) +
          Math.hypot(quad[3].x - prev[3].x, quad[3].y - prev[3].y)) *
        0.25;
      lastQuadRef.current = quad;

      if (confidence >= 0.45 && movement < 0.045) {
        stabilityRef.current = Math.min(100, stabilityRef.current + 17);
      } else {
        stabilityRef.current = Math.max(0, stabilityRef.current - 20);
      }

      const prog = stabilityRef.current;
      if (autoRingRef.current) {
        autoRingRef.current.style.opacity = prog > 0 ? '1' : '0';
        autoRingRef.current.style.strokeDashoffset = String(ringCirc * (1 - prog / 100));
      }

      const lockedNow = prog > 20;
      if (lockedNow !== isDocLockedRef.current) {
        isDocLockedRef.current = lockedNow;
        setIsDocLocked(lockedNow);
      }

      if (prog >= 100) {
        void captureFromVideo();
      }
    }, 160);

    return () => window.clearInterval(timer);
  }, [step, cameraError, autoCapture, isProcessing, captureFromVideo]);

  // Handle File Manager / Gallery imports
  const handleFileManagerPick = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setIsProcessing(true);

    try {
      const file = files[0];
      const cleanName = file.name.replace(/\.[^.]+$/, '');
      setPendingFilename(cleanName);

      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        const pdfRes = await importPDFFileToImages(file);
        if (pdfRes.pages.length > 0) {
          let ocrResult: OCRReadResult | undefined;
          if (pdfRes.extractedText.trim()) {
            ocrResult = parseIndonesianDocMetadata(pdfRes.extractedText);
          } else if (runOcrOnApply) {
            setOcrProgress(0);
            try {
              ocrResult = await readDocumentOCR(pdfRes.pages[0], setOcrProgress);
            } catch {
              // Offline fallback
            }
            setOcrProgress(null);
          }

          onComplete({
            pages: [...capturedPages, ...pdfRes.pages],
            ocrResult,
            suggestedFilename: cleanName,
          });
          return;
        }
      }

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
        await finishWithPages([...capturedPages, ...imgDataUrls], cleanName);
      }
    } finally {
      setIsProcessing(false);
    }
  };

  const renderLiveFilterPreview = useCallback(
    async (quad: Quad, filter: ScanFilter, rot: number) => {
      if (!rawImage) return;
      setIsProcessing(true);
      try {
        const res = await applyPerspectiveCropAndFilter(rawImage, quad, filter, rot, 820);
        setPreviewCropped(res);
      } finally {
        setIsProcessing(false);
      }
    },
    [rawImage]
  );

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
        setBatchMode('batch');
        setStep('camera');
        setRawImage('');
        setPreviewCropped(null);
        setIsProcessing(false);
        return;
      }

      await finishWithPages(allPages);
    } finally {
      setIsProcessing(false);
    }
  };

  const polygonPoints = (q: Quad) =>
    q.map((p: Point) => `${(p.x * 100).toFixed(2)},${(p.y * 100).toFixed(2)}`).join(' ');

  const modeTabs: { id: CameraPresetMode; label: string; icon: React.FC<{ className?: string }> }[] =
    [
      { id: 'idcard', label: lang === 'id' ? 'Kartu ID' : 'ID Cards', icon: CreditCard },
      { id: 'scan', label: lang === 'id' ? 'Pindai' : 'Scan', icon: ScanLine },
      { id: 'ocr', label: lang === 'id' ? 'OCR Teks' : 'Extract Text', icon: ScanText },
      { id: 'sign', label: lang === 'id' ? 'Tanda Tangan' : 'Signature', icon: PenTool },
    ];

  return (
    <ModalPortal>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[80] h-[100dvh] bg-[#050914] text-white flex flex-col overflow-hidden"
      >
        {/* Hidden Inputs for File Manager (PDF/Image), Gallery Images, & Native Camera */}
        <input
          ref={fileManagerInputRef}
          type="file"
          accept="application/pdf,.pdf,image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            void handleFileManagerPick(e.target.files);
            e.target.value = '';
          }}
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            void handleFileManagerPick(e.target.files);
            e.target.value = '';
          }}
        />
        <input
          ref={nativeCameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            void handleFileManagerPick(e.target.files);
            e.target.value = '';
          }}
        />

        {step === 'camera' && (
          <>
            {/* Top Bar — Sleek BrankasBiru Obsidian Studio Header */}
            <div className="relative z-30 flex items-center justify-between px-3 sm:px-5 pt-[calc(env(safe-area-inset-top,0px)+0.25rem)] pb-1.5 bg-[#050914] shrink-0">
              <button
                type="button"
                onClick={onClose}
                aria-label={lang === 'id' ? 'Tutup kamera' : 'Close camera'}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-white/90 hover:bg-white/10 active:scale-95 transition-all"
              >
                <X className="w-6 h-6" />
              </button>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={toggleTorch}
                  aria-label={lang === 'id' ? 'Lampu kilat' : 'Flash'}
                  title={lang === 'id' ? 'Lampu kilat' : 'Flash'}
                  className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full active:scale-95 transition-all ${
                    torchOn ? 'text-amber-300 bg-amber-400/15' : 'text-white/85 hover:bg-white/10'
                  }`}
                >
                  {torchOn ? <Zap className="w-5 h-5" /> : <ZapOff className="w-5 h-5" />}
                </button>

                <button
                  type="button"
                  onClick={cycleQuickFilter}
                  aria-label={lang === 'id' ? 'Filter warna cepat' : 'Quick filter'}
                  title={
                    activeFilter === 'magic'
                      ? 'Magic Color'
                      : activeFilter === 'bw'
                      ? 'B&W'
                      : 'Original'
                  }
                  className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full active:scale-95 transition-all ${
                    activeFilter !== 'original'
                      ? 'text-sky-300 bg-sky-500/18'
                      : 'text-white/85 hover:bg-white/10'
                  }`}
                >
                  <Sparkles className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={() => setHdQuality((v) => !v)}
                  aria-label="Kualitas HD"
                  title={hdQuality ? 'HD Aktif (1080p)' : 'Standar (720p)'}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-white/10 active:scale-95 transition-all"
                >
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold tracking-wide border transition-colors ${
                      hdQuality
                        ? 'bg-sky-500 text-white border-sky-400'
                        : 'bg-transparent text-white/60 border-white/35'
                    }`}
                  >
                    HD
                  </span>
                </button>

                <div ref={moreMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setShowMoreMenu((v) => !v)}
                    aria-label={lang === 'id' ? 'Opsi kamera' : 'Camera options'}
                    className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full active:scale-95 transition-all ${
                      showMoreMenu ? 'bg-sky-600 text-white' : 'text-white/85 hover:bg-white/10'
                    }`}
                  >
                    <MoreVertical className="w-5 h-5" />
                  </button>

                  <AnimatePresence>
                    {showMoreMenu && (
                      <motion.div
                        initial={{ opacity: 0, scale: 0.94, y: -6 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.94, y: -6 }}
                        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                        className="absolute right-0 top-full mt-1.5 w-56 rounded-2xl bg-[#0E182B] border border-sky-400/20 p-1.5 shadow-2xl z-50"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setShowMoreMenu(false);
                            setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'));
                          }}
                          className="w-full min-h-[42px] px-3 rounded-xl flex items-center gap-3 text-xs font-medium text-white hover:bg-sky-500/15 text-left"
                        >
                          <SwitchCamera className="w-4 h-4 text-sky-400 shrink-0" />
                          <span>{lang === 'id' ? 'Ganti Kamera Depan/Belakang' : 'Switch Camera'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setShowGrid((v) => !v);
                            setShowMoreMenu(false);
                          }}
                          className="w-full min-h-[42px] px-3 rounded-xl flex items-center justify-between gap-2 text-xs font-medium text-white hover:bg-sky-500/15 text-left"
                        >
                          <span className="flex items-center gap-3">
                            <Grid3x3 className="w-4 h-4 text-sky-400 shrink-0" />
                            <span>{lang === 'id' ? 'Garis Bantu Grid' : 'Alignment Grid'}</span>
                          </span>
                          <span className="text-[11px] font-bold text-sky-300">
                            {showGrid ? 'ON' : 'OFF'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setRunOcrOnApply((v) => !v);
                            setShowMoreMenu(false);
                          }}
                          className="w-full min-h-[42px] px-3 rounded-xl flex items-center justify-between gap-2 text-xs font-medium text-white hover:bg-sky-500/15 text-left"
                        >
                          <span className="flex items-center gap-3">
                            <ScanText className="w-4 h-4 text-sky-400 shrink-0" />
                            <span>{lang === 'id' ? 'OCR Teks Otomatis' : 'Auto OCR'}</span>
                          </span>
                          <span className="text-[11px] font-bold text-sky-300">
                            {runOcrOnApply ? 'ON' : 'OFF'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setShowMoreMenu(false);
                            nativeCameraInputRef.current?.click();
                          }}
                          className="w-full min-h-[42px] px-3 rounded-xl flex items-center gap-3 text-xs font-medium text-white hover:bg-sky-500/15 text-left"
                        >
                          <Camera className="w-4 h-4 text-sky-400 shrink-0" />
                          <span>{lang === 'id' ? 'Buka Kamera Sistem HP' : 'System Camera'}</span>
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            </div>

            {/* Framed 3:4 Viewfinder with Luminous Sky-Blue Reticle & Single/Batch Switch */}
            <div className="flex-1 min-h-0 w-full px-1.5 sm:px-4 flex items-center justify-center [container-type:size]">
              <div className="relative w-[min(100cqw,calc(100cqh*0.75))] h-[min(100cqh,calc(100cqw*1.333333))] rounded-2xl overflow-hidden bg-slate-950 border border-sky-400/55 shadow-[0_0_24px_rgba(14,165,233,0.18)] flex items-center justify-center">
                {cameraError ? (
                  <div className="max-w-xs mx-auto p-5 text-center space-y-4 overflow-y-auto max-h-full">
                    <div className="h-14 w-14 rounded-2xl bg-sky-500/15 border border-sky-400/35 flex items-center justify-center mx-auto text-sky-300">
                      <Camera className="w-7 h-7" />
                    </div>
                    <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">{cameraError}</p>
                    <div className="flex flex-col gap-2.5">
                      <button
                        type="button"
                        onClick={() => nativeCameraInputRef.current?.click()}
                        className="w-full min-h-[44px] rounded-2xl bg-sky-600 hover:bg-sky-500 text-xs sm:text-sm font-semibold text-white flex items-center justify-center gap-2 transition-colors"
                      >
                        <Camera className="w-4 h-4" />
                        <span>{lang === 'id' ? 'Buka Kamera Perangkat' : 'Open Device Camera'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => fileManagerInputRef.current?.click()}
                        className="w-full min-h-[44px] rounded-2xl bg-white/12 hover:bg-white/20 text-xs sm:text-sm font-semibold text-white flex items-center justify-center gap-2 transition-colors"
                      >
                        <FolderOpen className="w-4 h-4" />
                        <span>
                          {lang === 'id' ? 'Pilih File PDF / Gambar' : 'Pick PDF / Image'}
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

                    {/* Subtle Corner Framing Brackets */}
                    <div className="pointer-events-none absolute inset-3">
                      <span className="absolute top-0 left-0 h-5 w-5 border-t-2 border-l-2 border-sky-300/80 rounded-tl-md" />
                      <span className="absolute top-0 right-0 h-5 w-5 border-t-2 border-r-2 border-sky-300/80 rounded-tr-md" />
                      <span className="absolute bottom-0 left-0 h-5 w-5 border-b-2 border-l-2 border-sky-300/80 rounded-bl-md" />
                      <span className="absolute bottom-0 right-0 h-5 w-5 border-b-2 border-r-2 border-sky-300/80 rounded-br-md" />
                    </div>

                    {/* Optional Alignment Grid */}
                    {showGrid && (
                      <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                        {Array.from({ length: 9 }).map((_, idx) => (
                          <div key={idx} className="border border-white/15" />
                        ))}
                      </div>
                    )}

                    {/* ID Card Framing Guide when ID Cards mode is selected */}
                    {presetMode === 'idcard' ? (
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
                        <div className="w-full max-w-[330px] aspect-[1.586/1] rounded-2xl border-2 border-dashed border-sky-300/85 bg-sky-400/5 shadow-[0_0_0_9999px_rgba(5,9,20,0.35)] flex items-end justify-center pb-2.5">
                          <span className="text-[11px] font-semibold text-sky-100 bg-slate-950/65 px-2.5 py-1 rounded-full">
                            {lang === 'id'
                              ? 'Posisikan KTP / Kartu ID di bingkai'
                              : 'Align ID card inside frame'}
                          </span>
                        </div>
                      </div>
                    ) : (
                      /* Live Document Edge Detection Polygon */
                      <svg
                        viewBox="0 0 100 100"
                        preserveAspectRatio="none"
                        className="pointer-events-none absolute inset-0 h-full w-full"
                      >
                        <polygon
                          ref={livePolyRef}
                          points={polygonPoints(DEFAULT_QUAD)}
                          fill="rgba(56, 189, 248, 0.12)"
                          stroke="#38BDF8"
                          strokeWidth="0.65"
                          strokeLinejoin="round"
                        />
                        {DEFAULT_QUAD.map((pt, i) => (
                          <circle
                            key={i}
                            ref={(el) => {
                              liveCircleRefs.current[i] = el;
                            }}
                            cx={pt.x * 100}
                            cy={pt.y * 100}
                            r="1.35"
                            fill="#FFFFFF"
                            stroke="#0284C7"
                            strokeWidth="0.55"
                          />
                        ))}
                      </svg>
                    )}

                    {/* Subtle Top Viewfinder Guidance Hint */}
                    <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-10">
                      <div className="px-3 py-1 rounded-full bg-slate-950/80 border border-white/15 text-[11px] font-medium text-sky-100 whitespace-nowrap">
                        {autoCapture
                          ? isDocLocked
                            ? lang === 'id'
                              ? 'Dokumen terdeteksi · tahan stabil...'
                              : 'Document locked · hold steady...'
                            : presetMode === 'ocr'
                            ? lang === 'id'
                              ? 'Fokus teks · siap baca OCR'
                              : 'Text focus · ready for OCR'
                            : presetMode === 'sign'
                            ? lang === 'id'
                              ? 'Mode tanda tangan · kontras tinta B&W'
                              : 'Signature ink B&W contrast'
                            : lang === 'id'
                            ? 'Arahkan ke dokumen · Auto aktif'
                            : 'Aim at document · Auto ready'
                          : lang === 'id'
                          ? 'Mode jepret manual'
                          : 'Manual shutter'}
                      </div>
                    </div>

                    {flashBurst && (
                      <div className="pointer-events-none absolute inset-0 bg-white/80 z-20" />
                    )}
                  </>
                )}

                {/* Floating Single | Batch Pill inside Bottom of Viewfinder */}
                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20">
                  <div className="inline-flex items-center rounded-full bg-slate-950/85 p-1 border border-white/15 shadow-lg">
                    {(
                      [
                        { id: 'single', label: lang === 'id' ? 'Tunggal' : 'Single' },
                        { id: 'batch', label: 'Batch' },
                      ] as const
                    ).map((opt) => {
                      const active = batchMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setBatchMode(opt.id)}
                          className={`relative px-4 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap ${
                            active ? 'text-white' : 'text-white/75 hover:text-white'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="cam-batch-pill"
                              transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                              className="absolute inset-0 rounded-full bg-sky-600 shadow-sm"
                            />
                          )}
                          <span className="relative z-10">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Dock: Mode Strip + Action Controls */}
            <div className="relative z-20 bg-[#050914] pt-2 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] px-3 sm:px-6 space-y-2.5 shrink-0">
              {/* Sleek Mode Selector Carousel */}
              <div className="flex items-center justify-center gap-2 sm:gap-4 overflow-x-auto no-scrollbar">
                {modeTabs.map((tab) => {
                  const Icon = tab.icon;
                  const active = presetMode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => handleSelectPreset(tab.id)}
                      className={`relative px-3 py-1.5 rounded-xl flex items-center gap-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        active ? 'text-sky-300' : 'text-white/65 hover:text-white/90'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="cam-mode-underline"
                          transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                          className="absolute top-0 left-1/2 -translate-x-1/2 w-6 h-[2.5px] rounded-full bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.9)]"
                        />
                      )}
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* 3-Zone Bottom Capture Row (Auto/Preset | Shutter | Import & Batch Finish) */}
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 max-w-md mx-auto">
                {/* Left: Quick Auto-Capture Toggle (styled cleanly like reference All Features slot) */}
                <div className="flex justify-start pl-1">
                  <button
                    type="button"
                    onClick={() => setAutoCapture((v) => !v)}
                    className="flex flex-col items-center gap-1.5 group min-w-[64px]"
                  >
                    <div
                      className={`h-11 w-11 rounded-2xl flex items-center justify-center border transition-all group-active:scale-95 ${
                        autoCapture
                          ? 'bg-sky-500/20 border-sky-400/50 text-sky-300 shadow-[0_0_16px_rgba(14,165,233,0.25)]'
                          : 'bg-white/8 border-white/15 text-white/75'
                      }`}
                    >
                      <Layers className="w-5 h-5" />
                    </div>
                    <span className="text-[11px] font-medium text-white/85 whitespace-nowrap">
                      {autoCapture
                        ? lang === 'id'
                          ? 'Auto Aktif'
                          : 'Auto On'
                        : lang === 'id'
                        ? 'Manual'
                        : 'Manual'}
                    </span>
                  </button>
                </div>

                {/* Center: Luminous BrankasBiru Shutter Button */}
                <div className="relative flex items-center justify-center">
                  <svg className="w-[82px] h-[82px] -rotate-90 pointer-events-none" viewBox="0 0 88 88">
                    <defs>
                      <linearGradient id="brankasShutterRing" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#38BDF8" />
                        <stop offset="50%" stopColor="#0284C7" />
                        <stop offset="100%" stopColor="#22D3EE" />
                      </linearGradient>
                    </defs>
                    <circle
                      cx="44"
                      cy="44"
                      r="39"
                      fill="none"
                      stroke="url(#brankasShutterRing)"
                      strokeWidth="3.5"
                      opacity={autoCapture ? 0.55 : 0.9}
                    />
                    <circle
                      ref={autoRingRef}
                      cx="44"
                      cy="44"
                      r="39"
                      fill="none"
                      stroke="#38BDF8"
                      strokeWidth="4.5"
                      strokeLinecap="round"
                      strokeDasharray={2 * Math.PI * 39}
                      strokeDashoffset={2 * Math.PI * 39}
                      style={{ opacity: 0 }}
                      className="transition-[stroke-dashoffset,opacity] duration-150"
                    />
                  </svg>
                  <button
                    type="button"
                    disabled={Boolean(cameraError) || isProcessing}
                    onClick={() => void captureFromVideo()}
                    aria-label={lang === 'id' ? 'Ambil foto dokumen' : 'Capture document'}
                    className="absolute h-[62px] w-[62px] rounded-full bg-white hover:bg-sky-50 active:scale-90 transition-transform shadow-[0_0_20px_rgba(255,255,255,0.28)] disabled:opacity-40"
                  />
                </div>

                {/* Right: Gallery + PDF File Import (or Batch Stack Finish) */}
                <div className="flex items-center justify-end gap-2.5 pr-1">
                  {capturedPages.length > 0 ? (
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={() => void finishWithPages(capturedPages)}
                      className="flex flex-col items-center gap-1.5 group"
                    >
                      <div className="relative h-11 w-11 rounded-2xl border-2 border-sky-400 bg-slate-900 overflow-hidden shadow-md group-active:scale-95 transition-transform">
                        <img
                          src={capturedPages[capturedPages.length - 1]}
                          alt="Halaman terakhir"
                          className="h-full w-full object-cover"
                        />
                        <span className="absolute inset-0 bg-sky-950/45 flex items-center justify-center text-xs font-extrabold text-white tabular-nums">
                          {capturedPages.length}
                        </span>
                      </div>
                      <span className="text-[11px] font-semibold text-sky-300 whitespace-nowrap flex items-center gap-0.5">
                        <Check className="w-3 h-3" />
                        <span>{lang === 'id' ? 'Selesai' : 'Done'}</span>
                      </span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => galleryInputRef.current?.click()}
                        className="flex flex-col items-center gap-1.5 group min-w-[50px]"
                      >
                        <div className="h-11 w-11 rounded-2xl bg-white/8 hover:bg-white/15 border border-white/12 flex items-center justify-center text-white transition-all group-active:scale-95">
                          <ImagePlus className="w-5 h-5" />
                        </div>
                        <span className="text-[11px] font-medium text-white/80 whitespace-nowrap">
                          {lang === 'id' ? 'Galeri' : 'Images'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => fileManagerInputRef.current?.click()}
                        className="flex flex-col items-center gap-1.5 group min-w-[50px]"
                      >
                        <div className="h-11 w-11 rounded-2xl bg-white/8 hover:bg-white/15 border border-white/12 flex items-center justify-center text-white transition-all group-active:scale-95">
                          <FileUp className="w-5 h-5" />
                        </div>
                        <span className="text-[11px] font-medium text-white/80 whitespace-nowrap">
                          {lang === 'id' ? 'File PDF' : 'Files'}
                        </span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </>
        )}

        {/* Crop & Enhance Studio */}
        {step === 'crop' && (
          <>
            <div className="flex items-center justify-between px-4 pt-[calc(env(safe-area-inset-top,0px)+0.75rem)] pb-3 border-b border-white/10 bg-[#0B1324] shrink-0">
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
                {lang === 'id' ? 'Auto Crop & Filter Dokumen' : 'Auto Crop & Enhance'}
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
            <div className="flex-1 min-h-0 w-full flex items-center justify-center p-2 sm:p-4 bg-[#050914] overflow-hidden [container-type:size]">
              {previewCropped ? (
                <div className="relative max-h-[100cqh] max-w-[100cqw] rounded-2xl overflow-hidden shadow-2xl border border-white/15 flex items-center justify-center">
                  <img
                    src={previewCropped}
                    alt="Hasil Crop & Filter"
                    className="max-h-[100cqh] max-w-[100cqw] w-auto h-auto object-contain"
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
                  className="relative inline-flex items-center justify-center max-h-[100cqh] max-w-[100cqw] select-none touch-none"
                >
                  <img
                    src={rawImage}
                    alt="Foto Dokumen"
                    style={{ transform: `rotate(${rotation}deg)` }}
                    className="max-h-[100cqh] max-w-[100cqw] w-auto h-auto object-contain rounded-xl pointer-events-none"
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

            {/* Crop Actions & Filters */}
            <div className="bg-[#0B1324] border-t border-white/10 p-3 sm:p-4 pb-[calc(env(safe-area-inset-bottom,0px)+0.85rem)] space-y-2.5 shrink-0">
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
                      void renderLiveFilterPreview(cropQuad, f.id, rotation);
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

              <div className="flex gap-2.5 max-w-lg mx-auto">
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => void handleConfirmPage(true)}
                  className="min-h-[46px] px-4 rounded-2xl bg-white/12 hover:bg-white/20 text-xs font-semibold text-white disabled:opacity-40"
                >
                  {lang === 'id' ? '+ Halaman' : '+ Page'}
                </button>
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => void handleConfirmPage(false)}
                  className="flex-1 min-h-[46px] rounded-2xl bg-sky-600 hover:bg-sky-500 text-sm font-semibold text-white flex items-center justify-center gap-2 disabled:opacity-50"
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
