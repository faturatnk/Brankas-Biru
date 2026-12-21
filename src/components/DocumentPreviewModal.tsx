import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crop,
  Droplets,
  FileImage,
  FileText,
  Maximize2,
  Minimize2,
  Pencil,
  Pin,
  ScanText,
  ShieldAlert,
  Star,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AppLanguage, CATEGORY_LABELS, FamilyMember, VaultDocument } from '../types/vault';
import { useBackHandler } from '../utils/backHandler';
import { useDocPreview } from '../utils/docPreview';
import { downloadDocumentAsJPG, downloadDocumentAsPDF } from '../utils/exporter';
import { readDocumentOCR } from '../utils/ocrReader';
import { ModalPortal } from './ModalPortal';

interface DocumentPreviewModalProps {
  doc: VaultDocument;
  members: FamilyMember[];
  lang: AppLanguage;
  onClose: () => void;
  onEditDoc?: (doc: VaultDocument) => void;
  onUpdateDoc: (updated: VaultDocument) => void;
  onDeleteDoc: (docId: string) => void;
  onNotify: (msg: string) => void;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 5;

interface Point2D {
  x: number;
  y: number;
}

function clampVal(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export const DocumentPreviewModal: React.FC<DocumentPreviewModalProps> = ({
  doc,
  members,
  lang,
  onClose,
  onEditDoc,
  onUpdateDoc,
  onDeleteDoc,
  onNotify,
}) => {
  const [pageIdx, setPageIdx] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const [watermark, setWatermark] = useState('');
  const [showWatermarkInput, setShowWatermarkInput] = useState(false);
  const [showOcrDrawer, setShowOcrDrawer] = useState(false);
  const [isReadingOcr, setIsReadingOcr] = useState(false);
  const [copied, setCopied] = useState(false);

  const [viewportEl, setViewportEl] = useState<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const zoomLabelRef = useRef<HTMLButtonElement>(null);
  const zoomRef = useRef(1);
  const panRef = useRef<Point2D>({ x: 0, y: 0 });
  const setViewportNode = useCallback((node: HTMLDivElement | null) => {
    viewportRef.current = node;
    setViewportEl(node);
  }, []);
  const gestureRef = useRef<{
    mode: 'none' | 'pan' | 'pinch';
    startDist: number;
    startZoom: number;
    startMid: Point2D;
    startPan: Point2D;
    startTouch: Point2D;
    moved: boolean;
  }>({
    mode: 'none',
    startDist: 0,
    startZoom: 1,
    startMid: { x: 0, y: 0 },
    startPan: { x: 0, y: 0 },
    startTouch: { x: 0, y: 0 },
    moved: false,
  });
  const lastTapRef = useRef<{ time: number; x: number; y: number }>({ time: 0, x: 0, y: 0 });
  const singleTapTimerRef = useRef<number | null>(null);
  const lastGestureEndRef = useRef(0);
  const mouseDragRef = useRef<{ active: boolean; startX: number; startY: number; startPan: Point2D; moved: boolean }>({
    active: false,
    startX: 0,
    startY: 0,
    startPan: { x: 0, y: 0 },
    moved: false,
  });

  const rawPageSrc = doc.pages[pageIdx] || doc.pages[0];
  const preview = useDocPreview(rawPageSrc, 'full');
  const activePageSrc = showOriginal ? rawPageSrc : preview.displaySrc || rawPageSrc;
  const isLandscapeView = !showOriginal && preview.isLandscape;

  const writeDomTransform = useCallback((nextZoom: number, nextPan: Point2D, immediate: boolean) => {
    const el = contentRef.current;
    if (el) {
      el.style.transition = immediate ? 'none' : 'transform 180ms ease-out';
      el.style.transform = `translate3d(${nextPan.x.toFixed(1)}px, ${nextPan.y.toFixed(1)}px, 0) scale(${nextZoom.toFixed(4)})`;
    }
    if (zoomLabelRef.current) {
      zoomLabelRef.current.textContent = `${Math.round(nextZoom * 100)}%`;
    }
  }, []);

  const clampPanForZoom = useCallback((nextPan: Point2D, nextZoom: number): Point2D => {
    const vp = viewportRef.current;
    const el = contentRef.current;
    if (!vp || !el || nextZoom <= 1.01) {
      return { x: 0, y: 0 };
    }
    const maxX = Math.max(0, (el.offsetWidth * nextZoom - vp.clientWidth) * 0.5 + 32);
    const maxY = Math.max(0, (el.offsetHeight * nextZoom - vp.clientHeight) * 0.5 + 32);
    return {
      x: clampVal(nextPan.x, -maxX, maxX),
      y: clampVal(nextPan.y, -maxY, maxY),
    };
  }, []);

  const applyZoom = useCallback(
    (nextZoom: number, nextPan?: Point2D) => {
      const clampedZ = clampVal(nextZoom, MIN_ZOOM, MAX_ZOOM);
      const clampedP = nextPan
        ? clampPanForZoom(nextPan, clampedZ)
        : clampPanForZoom(panRef.current, clampedZ);
      zoomRef.current = clampedZ;
      panRef.current = clampedP;
      writeDomTransform(clampedZ, clampedP, false);
      setZoom(clampedZ);
    },
    [clampPanForZoom, writeDomTransform]
  );

  const resetZoom = useCallback(() => {
    zoomRef.current = 1;
    panRef.current = { x: 0, y: 0 };
    writeDomTransform(1, { x: 0, y: 0 }, false);
    setZoom(1);
  }, [writeDomTransform]);

  useLayoutEffect(() => {
    writeDomTransform(zoomRef.current, panRef.current, true);
  }, [viewportEl, writeDomTransform]);

  useEffect(() => {
    setShowOriginal(false);
    resetZoom();
  }, [pageIdx, resetZoom]);

  useEffect(() => {
    resetZoom();
  }, [isFullscreen, showOriginal, resetZoom]);

  useEffect(() => {
    return () => {
      if (singleTapTimerRef.current) {
        window.clearTimeout(singleTapTimerRef.current);
      }
    };
  }, []);

  // Keep gesture callbacks fresh in refs so touch listeners never tear down mid-pinch
  const applyZoomRef = useRef(applyZoom);
  const resetZoomRef = useRef(resetZoom);
  const clampPanRef = useRef(clampPanForZoom);
  const writeDomRef = useRef(writeDomTransform);
  applyZoomRef.current = applyZoom;
  resetZoomRef.current = resetZoom;
  clampPanRef.current = clampPanForZoom;
  writeDomRef.current = writeDomTransform;

  // Non-passive touchstart/touchmove/wheel listeners + direct DOM transforms ONLY in fullscreen preview
  useEffect(() => {
    const vp = viewportEl;
    gestureRef.current.mode = 'none';
    mouseDragRef.current.active = false;
    if (!vp || !isFullscreen) return;

    const getRelCenter = (clientX: number, clientY: number): Point2D => {
      const rect = vp.getBoundingClientRect();
      return {
        x: clientX - (rect.left + rect.width / 2),
        y: clientY - (rect.top + rect.height / 2),
      };
    };

    const getTouchDist = (t1: Touch, t2: Touch) =>
      Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

    const getTouchMid = (t1: Touch, t2: Touch): Point2D =>
      getRelCenter((t1.clientX + t2.clientX) / 2, (t1.clientY + t2.clientY) / 2);

    const beginPinch = (t1: Touch, t2: Touch) => {
      const g = gestureRef.current;
      if (singleTapTimerRef.current) {
        window.clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      g.mode = 'pinch';
      g.startDist = Math.max(8, getTouchDist(t1, t2));
      g.startZoom = zoomRef.current;
      g.startMid = getTouchMid(t1, t2);
      g.startPan = { ...panRef.current };
      g.moved = true;
    };

    const onTouchStart = (e: TouchEvent) => {
      const g = gestureRef.current;
      if (e.touches.length >= 2) {
        // Prevent Android WebView from hijacking the 2-finger pinch or emitting touchcancel
        e.preventDefault();
        e.stopPropagation();
        beginPinch(e.touches[0], e.touches[1]);
      } else if (e.touches.length === 1) {
        g.mode = 'pan';
        g.startTouch = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        g.startPan = { ...panRef.current };
        g.moved = false;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      const g = gestureRef.current;
      if (e.touches.length >= 2) {
        e.preventDefault();
        e.stopPropagation();
        // Auto-initialize pinch if finger 2 arrived before touchstart switched mode
        if (g.mode !== 'pinch') {
          beginPinch(e.touches[0], e.touches[1]);
          return;
        }
        const dist = getTouchDist(e.touches[0], e.touches[1]);
        const mid = getTouchMid(e.touches[0], e.touches[1]);
        const rawScale = g.startZoom * (dist / g.startDist);
        const nextZoom = clampVal(rawScale, 0.8, MAX_ZOOM);
        const ratio = nextZoom / g.startZoom;
        const targetPan: Point2D = {
          x: mid.x - ratio * (g.startMid.x - g.startPan.x),
          y: mid.y - ratio * (g.startMid.y - g.startPan.y),
        };
        const clamped = nextZoom <= 1.01 ? { x: 0, y: 0 } : clampPanRef.current(targetPan, nextZoom);
        zoomRef.current = nextZoom;
        panRef.current = clamped;
        writeDomRef.current(nextZoom, clamped, true);
      } else if (e.touches.length === 1 && g.mode === 'pan') {
        const dx = e.touches[0].clientX - g.startTouch.x;
        const dy = e.touches[0].clientY - g.startTouch.y;
        if (Math.hypot(dx, dy) > 6) {
          g.moved = true;
        }
        if (zoomRef.current > 1.02) {
          e.preventDefault();
          const nextPan = clampPanRef.current(
            { x: g.startPan.x + dx, y: g.startPan.y + dy },
            zoomRef.current
          );
          panRef.current = nextPan;
          writeDomRef.current(zoomRef.current, nextPan, true);
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      const g = gestureRef.current;
      if (e.touches.length >= 2) {
        beginPinch(e.touches[0], e.touches[1]);
        return;
      }
      if (e.touches.length === 1 && g.mode === 'pinch') {
        // Seamless 2-finger -> 1-finger handoff with zero jump
        g.mode = 'pan';
        g.startTouch = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        g.startPan = { ...panRef.current };
        g.moved = true;
        lastGestureEndRef.current = Date.now();
        return;
      }

      if (e.touches.length === 0) {
        const wasMoved = g.moved;
        const wasPinch = g.mode === 'pinch';
        g.mode = 'none';

        if (wasPinch || wasMoved) {
          lastGestureEndRef.current = Date.now();
        }

        if (zoomRef.current < MIN_ZOOM) {
          resetZoomRef.current();
          return;
        }

        if (wasPinch || wasMoved) {
          applyZoomRef.current(zoomRef.current, panRef.current);
          return;
        }

        // Stationary single-finger lift: detect double-tap to zoom/reset
        if (e.changedTouches.length === 1) {
          const touch = e.changedTouches[0];
          const now = Date.now();
          const prev = lastTapRef.current;
          const isDouble =
            now - prev.time < 280 &&
            Math.hypot(touch.clientX - prev.x, touch.clientY - prev.y) < 40;

          if (isDouble) {
            if (singleTapTimerRef.current) {
              window.clearTimeout(singleTapTimerRef.current);
              singleTapTimerRef.current = null;
            }
            lastTapRef.current = { time: 0, x: 0, y: 0 };
            lastGestureEndRef.current = now;
            if (zoomRef.current > 1.05) {
              resetZoomRef.current();
            } else {
              const targetZoom = 2.4;
              const tapCenter = getRelCenter(touch.clientX, touch.clientY);
              applyZoomRef.current(targetZoom, {
                x: -tapCenter.x * (targetZoom - 1),
                y: -tapCenter.y * (targetZoom - 1),
              });
            }
          } else {
            lastTapRef.current = { time: now, x: touch.clientX, y: touch.clientY };
          }
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey || zoomRef.current > 1.02) {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
        const nextZoom = clampVal(zoomRef.current * factor, MIN_ZOOM, MAX_ZOOM);
        const rel = getRelCenter(e.clientX, e.clientY);
        const ratio = nextZoom / zoomRef.current;
        const targetPan =
          nextZoom <= 1.01
            ? { x: 0, y: 0 }
            : {
                x: rel.x - ratio * (rel.x - panRef.current.x),
                y: rel.y - ratio * (rel.y - panRef.current.y),
              };
        applyZoomRef.current(nextZoom, targetPan);
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0 || zoomRef.current <= 1.02) return;
      mouseDragRef.current = {
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        startPan: { ...panRef.current },
        moved: false,
      };
    };

    const onMouseMove = (e: MouseEvent) => {
      const m = mouseDragRef.current;
      if (!m.active) return;
      const dx = e.clientX - m.startX;
      const dy = e.clientY - m.startY;
      if (Math.hypot(dx, dy) > 4) m.moved = true;
      const nextPan = clampPanRef.current(
        { x: m.startPan.x + dx, y: m.startPan.y + dy },
        zoomRef.current
      );
      panRef.current = nextPan;
      writeDomRef.current(zoomRef.current, nextPan, true);
    };

    const onMouseUp = () => {
      const m = mouseDragRef.current;
      if (!m.active) return;
      m.active = false;
      if (m.moved) {
        lastGestureEndRef.current = Date.now();
        applyZoomRef.current(zoomRef.current, panRef.current);
      }
    };

    vp.addEventListener('touchstart', onTouchStart, { passive: false });
    vp.addEventListener('touchmove', onTouchMove, { passive: false });
    vp.addEventListener('touchend', onTouchEnd, { passive: false });
    vp.addEventListener('touchcancel', onTouchEnd, { passive: false });
    vp.addEventListener('wheel', onWheel, { passive: false });
    vp.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    return () => {
      vp.removeEventListener('touchstart', onTouchStart);
      vp.removeEventListener('touchmove', onTouchMove);
      vp.removeEventListener('touchend', onTouchEnd);
      vp.removeEventListener('touchcancel', onTouchEnd);
      vp.removeEventListener('wheel', onWheel);
      vp.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [viewportEl, isFullscreen]);

  const handleViewportImageClick = () => {
    if (!isFullscreen) {
      setIsFullscreen(true);
      return;
    }
    if (Date.now() - lastGestureEndRef.current < 320) {
      return;
    }
    if (zoomRef.current > 1.05) {
      return;
    }
    if (singleTapTimerRef.current) {
      window.clearTimeout(singleTapTimerRef.current);
    }
    singleTapTimerRef.current = window.setTimeout(() => {
      singleTapTimerRef.current = null;
      if (Date.now() - lastGestureEndRef.current < 320 || zoomRef.current > 1.05) return;
      setIsFullscreen(false);
    }, 240);
  };

  useBackHandler(isFullscreen, () => setIsFullscreen(false));

  const owner = members.find((m) => m.id === doc.ownerId)?.name || 'Utama';

  const handleCopyNumber = async () => {
    if (!doc.docNumber) return;
    await navigator.clipboard.writeText(doc.docNumber);
    setCopied(true);
    onNotify(lang === 'id' ? 'Nomor dokumen disalin' : 'Number copied');
    setTimeout(() => setCopied(false), 1800);
  };

  const togglePin = () => {
    const next = { ...doc, isPinnedWidget: !doc.isPinnedWidget, updatedAt: new Date().toISOString() };
    onUpdateDoc(next);
    onNotify(
      next.isPinnedWidget
        ? lang === 'id'
          ? 'Disematkan ke Widget Beranda'
          : 'Pinned to Home Widget'
        : lang === 'id'
        ? 'Dilepas dari Widget'
        : 'Unpinned from Widget'
    );
  };

  const toggleFavorite = () => {
    const next = { ...doc, isFavorite: !doc.isFavorite, updatedAt: new Date().toISOString() };
    onUpdateDoc(next);
    onNotify(
      next.isFavorite
        ? lang === 'id'
          ? 'Ditambahkan ke Favorit'
          : 'Added to Favorites'
        : lang === 'id'
        ? 'Dihapus dari Favorit'
        : 'Removed from Favorites'
    );
  };

  const toggleEmergency = () => {
    const next = { ...doc, isEmergency: !doc.isEmergency, updatedAt: new Date().toISOString() };
    onUpdateDoc(next);
    onNotify(
      next.isEmergency
        ? lang === 'id'
          ? 'Ditandai sebagai Dokumen Darurat'
          : 'Marked as Emergency Document'
        : lang === 'id'
        ? 'Dihapus dari Dokumen Darurat'
        : 'Removed from Emergency Documents'
    );
  };

  return (
    <ModalPortal>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className={`fixed inset-0 z-[70] flex items-center justify-center ${
          isFullscreen
            ? 'bg-slate-950/95 pt-[var(--safe-top)] pb-[var(--safe-bottom)] px-0'
            : 'bg-slate-950/65 pt-[calc(var(--safe-top)+0.75rem)] pb-[calc(var(--safe-bottom)+0.75rem)] px-3 sm:px-4'
        }`}
        style={isFullscreen ? { touchAction: 'none' } : undefined}
        onClick={isFullscreen ? () => setIsFullscreen(false) : onClose}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 16 }}
          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
          onClick={(e) => e.stopPropagation()}
          className={
            isFullscreen
              ? 'w-full h-full flex flex-col overflow-hidden bg-transparent'
              : 'w-full max-w-4xl max-h-full rounded-3xl softglass-elevated flex flex-col overflow-hidden'
          }
        >
        {/* Top Bar */}
        {!isFullscreen && (
        <div className="flex items-start sm:items-center justify-between gap-2 px-4 sm:px-5 py-3.5 border-b border-slate-200/70 dark:border-slate-700/60 shrink-0">
          <div className="min-w-0 flex-1">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-snug break-words">
              {doc.title}
            </h2>
            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span>{CATEGORY_LABELS[doc.category][lang]}</span>
              <span aria-hidden="true">·</span>
              <span>{owner}</span>
              {doc.expiryDate && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {lang === 'id' ? 'Berlaku s/d' : 'Valid until'} {doc.expiryDate}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={toggleFavorite}
              title={lang === 'id' ? 'Favorit' : 'Favorite'}
              aria-label={lang === 'id' ? 'Favorit' : 'Favorite'}
              className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl transition-colors ${
                doc.isFavorite
                  ? 'bg-amber-500 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800'
              }`}
            >
              <Star className={`w-4 h-4 ${doc.isFavorite ? 'fill-white' : ''}`} />
            </button>
            {onEditDoc && (
              <button
                type="button"
                onClick={() => onEditDoc(doc)}
                title={lang === 'id' ? 'Edit dokumen' : 'Edit document'}
                aria-label={lang === 'id' ? 'Edit dokumen' : 'Edit document'}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-sky-500/15 hover:text-sky-700 dark:hover:text-sky-300 transition-colors"
              >
                <Pencil className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={togglePin}
              title={lang === 'id' ? 'Sematkan ke Widget' : 'Pin to Widget'}
              className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl transition-colors ${
                doc.isPinnedWidget
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800'
              }`}
            >
              <Pin className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={toggleEmergency}
              title={lang === 'id' ? 'Dokumen Darurat' : 'Emergency Document'}
              className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl transition-colors ${
                doc.isEmergency
                  ? 'bg-amber-500 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800'
              }`}
            >
              <ShieldAlert className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                onDeleteDoc(doc.id);
                onClose();
              }}
              title={lang === 'id' ? 'Pindahkan ke Sampah' : 'Move to Trash'}
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-rose-600 hover:bg-rose-500/10 transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
        )}

        {/* Fullscreen Header */}
        {isFullscreen && (
          <div className="flex items-center justify-between gap-3 px-4 py-3 text-white shrink-0">
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold truncate">{doc.title}</div>
              {doc.docNumber && (
                <div className="text-[11px] text-white/70 tabular-nums truncate">
                  {doc.docNumber}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setIsFullscreen(false)}
              aria-label={lang === 'id' ? 'Keluar layar penuh' : 'Exit fullscreen'}
              className="min-h-[40px] px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shrink-0"
            >
              <Minimize2 className="w-4 h-4" />
              <span>{lang === 'id' ? 'Kembali' : 'Back'}</span>
            </button>
          </div>
        )}

        {/* Main Canvas Viewport — pinch-to-zoom, pan, and double-tap active ONLY in fullscreen */}
        <div
          ref={setViewportNode}
          data-pinch-zoom-active={isFullscreen ? 'true' : undefined}
          style={{
            touchAction: isFullscreen ? 'none' : 'pan-x pan-y',
            WebkitUserSelect: 'none',
          }}
          className={`relative flex-1 min-h-0 overflow-hidden flex items-center justify-center select-none ${
            isFullscreen
              ? 'touch-none p-2 sm:p-4 bg-transparent'
              : 'p-3 sm:p-5 bg-slate-100/80 dark:bg-slate-950/60'
          }`}
        >
          <div
            ref={contentRef}
            onClick={handleViewportImageClick}
            title={
              isFullscreen
                ? zoom > 1.05
                  ? lang === 'id'
                    ? 'Cubit untuk zoom atau geser gambar'
                    : 'Pinch to zoom or drag to pan'
                  : lang === 'id'
                  ? 'Ketuk untuk keluar layar penuh · cubit untuk zoom'
                  : 'Tap to exit fullscreen · pinch to zoom'
                : lang === 'id'
                ? 'Ketuk untuk layar penuh dan zoom'
                : 'Tap for fullscreen and zoom'
            }
            className={`relative origin-center shadow-xl rounded-2xl overflow-hidden bg-white will-change-transform transition-transform duration-180 ease-out ${
              isFullscreen
                ? zoom > 1.05
                  ? 'cursor-grab active:cursor-grabbing'
                  : 'cursor-zoom-out'
                : 'cursor-zoom-in'
            } ${
              isLandscapeView
                ? isFullscreen
                  ? 'w-full max-w-5xl'
                  : 'w-full max-w-3xl'
                : ''
            }`}
            style={{
              touchAction: isFullscreen ? 'none' : 'pan-x pan-y',
            }}
          >
            <img
              src={activePageSrc}
              alt={`${doc.title} halaman ${pageIdx + 1}`}
              draggable={false}
              className={
                isFullscreen
                  ? 'max-h-[80dvh] max-w-full w-full object-contain select-none block mx-auto pointer-events-none'
                  : isLandscapeView
                  ? 'max-h-[48dvh] sm:max-h-[56dvh] w-full max-w-full object-contain select-none block pointer-events-none'
                  : 'max-h-[44dvh] sm:max-h-[52dvh] max-w-full w-auto object-contain select-none block pointer-events-none'
              }
            />
            {watermark.trim() && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
                <div className="-rotate-25 text-sky-700/30 font-bold text-xl sm:text-2xl tracking-wider uppercase text-center whitespace-pre-wrap px-6">
                  {watermark}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Zoom & Metadata Bar */}
        <div
          className={`px-4 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0 ${
            isFullscreen
              ? 'bg-slate-900/80 text-white border-t border-white/10'
              : 'bg-white/60 dark:bg-slate-900/60 border-t border-slate-200/70 dark:border-slate-700/60'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {!isFullscreen && doc.docNumber && (
              <button
                type="button"
                onClick={handleCopyNumber}
                className="flex items-center gap-1.5 rounded-xl bg-slate-200/70 dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-sky-500/15 transition-colors tabular-nums max-w-full text-left"
              >
                <span className="break-all">{doc.docNumber}</span>
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                )}
              </button>
            )}
            {preview.isTrimmed && (
              <button
                type="button"
                onClick={() => setShowOriginal((v) => !v)}
                className={`flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-colors shrink-0 ${
                  isFullscreen
                    ? 'bg-white/15 hover:bg-white/25 text-white'
                    : showOriginal
                    ? 'bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                    : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                }`}
              >
                <Crop className="w-3.5 h-3.5" />
                <span>
                  {showOriginal
                    ? lang === 'id'
                      ? 'Pas Layar'
                      : 'Fit'
                    : lang === 'id'
                    ? 'Asli'
                    : 'Original'}
                </span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0 ml-auto">
            {doc.pages.length > 1 && (
              <div className="flex items-center gap-1 mr-1.5">
                <button
                  type="button"
                  disabled={pageIdx === 0}
                  onClick={() => setPageIdx((p) => Math.max(0, p - 1))}
                  className={`h-8 w-8 rounded-lg flex items-center justify-center disabled:opacity-40 ${
                    isFullscreen ? 'hover:bg-white/15' : 'hover:bg-slate-200/70 dark:hover:bg-slate-800'
                  }`}
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs font-medium tabular-nums">
                  {pageIdx + 1} / {doc.pages.length}
                </span>
                <button
                  type="button"
                  disabled={pageIdx >= doc.pages.length - 1}
                  onClick={() => setPageIdx((p) => Math.min(doc.pages.length - 1, p + 1))}
                  className={`h-8 w-8 rounded-lg flex items-center justify-center disabled:opacity-40 ${
                    isFullscreen ? 'hover:bg-white/15' : 'hover:bg-slate-200/70 dark:hover:bg-slate-800'
                  }`}
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {isFullscreen && (
              <>
                <button
                  type="button"
                  disabled={zoom <= MIN_ZOOM}
                  onClick={() => applyZoom(+(zoom - 0.3).toFixed(2))}
                  aria-label="Perkecil"
                  className="h-9 w-9 rounded-xl flex items-center justify-center disabled:opacity-40 hover:bg-white/15"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <button
                  ref={zoomLabelRef}
                  type="button"
                  onClick={resetZoom}
                  title={lang === 'id' ? 'Atur ulang zoom ke 100%' : 'Reset zoom to 100%'}
                  className={`text-xs min-w-[44px] h-8 rounded-lg text-center tabular-nums font-medium ${
                    zoom > 1.01 ? 'bg-white/15 text-white hover:bg-white/25' : ''
                  }`}
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  disabled={zoom >= MAX_ZOOM}
                  onClick={() => applyZoom(+(zoom + 0.3).toFixed(2))}
                  aria-label="Perbesar"
                  className="h-9 w-9 rounded-xl flex items-center justify-center disabled:opacity-40 hover:bg-white/15"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setIsFullscreen((v) => !v)}
              title={
                isFullscreen
                  ? lang === 'id'
                    ? 'Keluar layar penuh'
                    : 'Exit fullscreen'
                  : lang === 'id'
                  ? 'Layar penuh & zoom'
                  : 'Fullscreen & zoom'
              }
              aria-label={isFullscreen ? 'Keluar layar penuh' : 'Layar penuh'}
              className={`h-9 rounded-xl flex items-center justify-center gap-1.5 ${
                isFullscreen
                  ? 'w-9 bg-sky-600 text-white hover:bg-sky-500'
                  : 'px-3 bg-sky-500/12 text-sky-700 dark:text-sky-300 hover:bg-sky-500/20 text-xs font-semibold'
              }`}
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <>
                  <Maximize2 className="w-4 h-4" />
                  <span>{lang === 'id' ? 'Layar Penuh' : 'Fullscreen'}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Optional Watermark & Export Footer */}
        {!isFullscreen && (
        <div className="p-3.5 sm:p-4 border-t border-slate-200/70 dark:border-slate-700/60 space-y-3 shrink-0 overflow-y-auto max-h-[34dvh]">
          {showWatermarkInput && (
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={watermark}
                onChange={(e) => setWatermark(e.target.value)}
                placeholder={
                  lang === 'id'
                    ? 'Teks watermark (misal: UNTUK LAMARAN KERJA)'
                    : 'Watermark text (e.g. FOR VERIFICATION ONLY)'
                }
                className="flex-1 min-h-[40px] px-3.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
              />
              {watermark && (
                <button
                  type="button"
                  onClick={() => setWatermark('')}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 px-2"
                >
                  Reset
                </button>
              )}
            </div>
          )}

          {showOcrDrawer && (
            <div className="rounded-2xl bg-sky-50/80 dark:bg-slate-800/80 border border-sky-200/70 dark:border-slate-700 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-sky-800 dark:text-sky-200">
                  {lang === 'id' ? 'Teks Terbaca (OCR)' : 'Extracted Text (OCR)'}
                </span>
                {doc.ocrText && (
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(doc.ocrText || '');
                      onNotify(lang === 'id' ? 'Teks OCR disalin' : 'OCR text copied');
                    }}
                    className="text-xs font-semibold text-sky-700 dark:text-sky-300 hover:underline flex items-center gap-1"
                  >
                    <Copy className="w-3 h-3" />
                    <span>{lang === 'id' ? 'Salin Teks' : 'Copy'}</span>
                  </button>
                )}
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-300 max-h-24 overflow-y-auto whitespace-pre-wrap leading-relaxed">
                {isReadingOcr
                  ? lang === 'id'
                    ? 'Sedang membaca teks dokumen...'
                    : 'Reading document text...'
                  : doc.ocrText ||
                    (lang === 'id'
                      ? 'Belum ada teks terbaca pada halaman ini.'
                      : 'No text extracted yet.')}
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowWatermarkInput((v) => !v)}
              className={`min-h-[44px] px-3 rounded-2xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                showWatermarkInput || watermark
                  ? 'bg-sky-100 dark:bg-sky-900/50 text-sky-700 dark:text-sky-300'
                  : 'bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
              }`}
            >
              <Droplets className="w-4 h-4" />
              <span>Watermark</span>
            </button>

            <button
              type="button"
              disabled={isReadingOcr}
              onClick={async () => {
                if (doc.ocrText) {
                  setShowOcrDrawer((v) => !v);
                  return;
                }
                setShowOcrDrawer(true);
                setIsReadingOcr(true);
                try {
                  const res = await readDocumentOCR(doc.pages[pageIdx] || doc.pages[0]);
                  if (res.rawText) {
                    onUpdateDoc({
                      ...doc,
                      ocrText: res.rawText,
                      updatedAt: new Date().toISOString(),
                    });
                    onNotify(lang === 'id' ? 'Teks dokumen berhasil dibaca' : 'Text extracted');
                  }
                } catch {
                  onNotify(
                    lang === 'id'
                      ? 'OCR memerlukan koneksi saat pertama kali memuat bahasa'
                      : 'OCR failed offline'
                  );
                } finally {
                  setIsReadingOcr(false);
                }
              }}
              className={`min-h-[44px] px-3 rounded-2xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                showOcrDrawer || doc.ocrText
                  ? 'bg-sky-100 dark:bg-sky-900/50 text-sky-700 dark:text-sky-300'
                  : 'bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
              }`}
            >
              <ScanText className="w-4 h-4" />
              <span>{lang === 'id' ? 'Baca Teks' : 'OCR'}</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                await downloadDocumentAsJPG(doc, pageIdx, watermark);
                onNotify(`${doc.title}.jpg diunduh`);
              }}
              className="flex-1 min-h-[44px] px-4 rounded-2xl bg-sky-500/12 hover:bg-sky-500/20 text-sky-700 dark:text-sky-300 text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <FileImage className="w-4 h-4" />
              <span>{lang === 'id' ? 'Unduh JPG' : 'Download JPG'}</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                await downloadDocumentAsPDF(doc, watermark);
                onNotify(`${doc.title}.pdf diunduh`);
              }}
              className="flex-1 min-h-[44px] px-4 rounded-2xl bg-sky-600 hover:bg-sky-700 active:scale-[0.98] text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-sm shadow-sky-600/25 transition-all"
            >
              <FileText className="w-4 h-4" />
              <span>{lang === 'id' ? 'Unduh PDF' : 'Download PDF'}</span>
            </button>
          </div>
        </div>
        )}
        </motion.div>
      </motion.div>
    </ModalPortal>
  );
};
