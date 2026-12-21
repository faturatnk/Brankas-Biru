import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bold,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crop,
  Eraser,
  Highlighter,
  Minus,
  MousePointer2,
  Pen,
  PenTool,
  Redo2,
  RotateCcw,
  RotateCw,
  Square,
  Trash2,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import { AppLanguage } from '../types/vault';
import {
  FULL_CROP,
  isFullCrop,
  PdfAnnotation,
  PdfCropRect,
  PdfPageEditState,
  renderPdfPageForEditor,
} from '../utils/pdfStudio';

type EditorTool =
  | 'select'
  | 'text'
  | 'whiteout'
  | 'crop'
  | 'highlight'
  | 'draw'
  | 'rect'
  | 'line';

interface PdfEditorCanvasProps {
  pdfBytes: ArrayBuffer;
  pageCount: number;
  lang: AppLanguage;
  edits: PdfPageEditState[];
  onEditsChange: (next: PdfPageEditState[]) => void;
  onNotify: (msg: string) => void;
}

interface RenderedPreview {
  dataUrl: string;
  widthPt: number;
  heightPt: number;
  baseRotation: number;
}

const INK_COLORS = ['#0F172A', '#0A58CA', '#DC2626', '#059669', '#D97706', '#FFFFFF'];
const HIGHLIGHT_COLORS = ['#FACC15', '#4ADE80', '#38BDF8', '#F472B6', '#FB923C'];
const FILL_COLORS = ['transparent', '#FFFFFF', '#FEF9C3', '#F1F5F9', '#0F172A'];

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

const makeId = () => `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

type DragState =
  | {
      mode: 'move_ann';
      annId: string;
      startX: number;
      startY: number;
      origX: number;
      origY: number;
      origX2?: number;
      origY2?: number;
      origPoints?: { x: number; y: number }[];
    }
  | {
      mode: 'resize_ann';
      annId: string;
      startX: number;
      startY: number;
      origX: number;
      origY: number;
      origW: number;
      origH: number;
    }
  | {
      mode: 'create_box';
      kind: 'whiteout' | 'highlight' | 'rect';
      annId: string;
      startX: number;
      startY: number;
    }
  | {
      mode: 'create_line';
      annId: string;
      startX: number;
      startY: number;
    }
  | {
      mode: 'draw';
      annId: string;
    }
  | {
      mode: 'crop_handle';
      handle: 'nw' | 'ne' | 'sw' | 'se' | 'move';
      startX: number;
      startY: number;
      orig: PdfCropRect;
    };

export const PdfEditorCanvas: React.FC<PdfEditorCanvasProps> = ({
  pdfBytes,
  pageCount,
  lang,
  edits,
  onEditsChange,
  onNotify,
}) => {
  const [activeIdx, setActiveIdx] = useState(0);
  const [tool, setTool] = useState<EditorTool>('select');
  const [selectedAnnId, setSelectedAnnId] = useState<string | null>(null);

  // Active tool defaults
  const [inkColor, setInkColor] = useState('#0F172A');
  const [highlightColor, setHighlightColor] = useState('#FACC15');
  const [fillColor, setFillColor] = useState('#FFFFFF');
  const [fontSize, setFontSize] = useState(14);
  const [fontBold, setFontBold] = useState(false);
  const [strokeWidth, setStrokeWidth] = useState(2.5);

  // Undo / Redo history
  const [past, setPast] = useState<PdfPageEditState[][]>([]);
  const [future, setFuture] = useState<PdfPageEditState[][]>([]);

  // Rendered page cache keyed by `${pageNumber}_${rotation}`
  const previewCacheRef = useRef<Map<string, RenderedPreview>>(new Map());
  const [currentPreview, setCurrentPreview] = useState<RenderedPreview | null>(null);
  const [loadingPage, setLoadingPage] = useState(false);

  // Stage sizing (for exact font-pt visual preview scale)
  const stageRef = useRef<HTMLDivElement>(null);
  const [stageSize, setStageSize] = useState({ w: 320, h: 450 });
  const dragRef = useRef<DragState | null>(null);
  const preDragEditsRef = useRef<PdfPageEditState[] | null>(null);
  const textInputRef = useRef<HTMLTextAreaElement>(null);

  // Signature pad modal
  const [showSignPad, setShowSignPad] = useState(false);
  const [signColor, setSignColor] = useState('#0F172A');
  const signCanvasRef = useRef<HTMLCanvasElement>(null);
  const signingRef = useRef(false);
  const [hasSignStroke, setHasSignStroke] = useState(false);

  const safeIdx = Math.min(Math.max(0, activeIdx), Math.max(0, edits.length - 1));
  const currentPage = edits[safeIdx];

  // Reset preview cache when source pdfBytes changes
  useEffect(() => {
    previewCacheRef.current.clear();
    setActiveIdx(0);
    setSelectedAnnId(null);
    setPast([]);
    setFuture([]);
  }, [pdfBytes]);

  // Keep activeIdx inside bounds if pages are deleted
  useEffect(() => {
    if (activeIdx >= edits.length && edits.length > 0) {
      setActiveIdx(edits.length - 1);
    }
  }, [activeIdx, edits.length]);

  // Render active page image
  useEffect(() => {
    if (!currentPage) return;
    const key = `${currentPage.pageNumber}_${currentPage.rotation}`;
    const cached = previewCacheRef.current.get(key);
    if (cached) {
      setCurrentPreview(cached);
      return;
    }
    let cancelled = false;
    setLoadingPage(true);
    renderPdfPageForEditor(pdfBytes, currentPage.pageNumber, currentPage.rotation, 1.5)
      .then((res) => {
        if (cancelled) return;
        const preview: RenderedPreview = {
          dataUrl: res.dataUrl,
          widthPt: res.widthPt,
          heightPt: res.heightPt,
          baseRotation: res.baseRotation,
        };
        previewCacheRef.current.set(key, preview);
        setCurrentPreview(preview);
      })
      .catch(() => {
        if (!cancelled) {
          onNotify(lang === 'id' ? 'Gagal memuat halaman PDF.' : 'Failed to render PDF page.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPage(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currentPage?.pageNumber, currentPage?.rotation, pdfBytes, lang, onNotify]);

  // Track rendered stage pixel size with ResizeObserver for accurate font sizing
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ w: rect.width, h: rect.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [currentPreview]);

  const commitEdits = useCallback(
    (next: PdfPageEditState[], recordUndo = true) => {
      if (recordUndo) {
        setPast((p) => [...p.slice(-39), edits]);
        setFuture([]);
      }
      onEditsChange(next);
    },
    [edits, onEditsChange]
  );

  const handleUndo = () => {
    if (past.length === 0) return;
    const prev = past[past.length - 1];
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [edits, ...f.slice(0, 39)]);
    onEditsChange(prev);
    setSelectedAnnId(null);
  };

  const handleRedo = () => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setPast((p) => [...p.slice(-39), edits]);
    onEditsChange(next);
    setSelectedAnnId(null);
  };

  const updateCurrentPage = useCallback(
    (updater: (page: PdfPageEditState) => PdfPageEditState, recordUndo = true) => {
      const next = edits.map((p, idx) => (idx === safeIdx ? updater(p) : p));
      commitEdits(next, recordUndo);
    },
    [commitEdits, edits, safeIdx]
  );

  const selectedAnn = currentPage?.annotations.find((a) => a.id === selectedAnnId) || null;

  const updateSelectedAnn = (patch: Partial<PdfAnnotation>, recordUndo = true) => {
    if (!selectedAnnId) return;
    updateCurrentPage(
      (p) => ({
        ...p,
        annotations: p.annotations.map((a) => (a.id === selectedAnnId ? { ...a, ...patch } : a)),
      }),
      recordUndo
    );
  };

  const handleDeleteSelected = () => {
    if (!selectedAnnId) return;
    updateCurrentPage((p) => ({
      ...p,
      annotations: p.annotations.filter((a) => a.id !== selectedAnnId),
    }));
    setSelectedAnnId(null);
  };

  const handleDuplicateSelected = () => {
    if (!selectedAnn) return;
    const copy: PdfAnnotation = {
      ...selectedAnn,
      id: makeId(),
      x: clamp01(Math.min(0.88, selectedAnn.x + 0.03)),
      y: clamp01(Math.min(0.88, selectedAnn.y + 0.03)),
      x2: selectedAnn.x2 !== undefined ? clamp01(selectedAnn.x2 + 0.03) : undefined,
      y2: selectedAnn.y2 !== undefined ? clamp01(selectedAnn.y2 + 0.03) : undefined,
      points: selectedAnn.points?.map((pt) => ({
        x: clamp01(pt.x + 0.03),
        y: clamp01(pt.y + 0.03),
      })),
    };
    updateCurrentPage((p) => ({ ...p, annotations: [...p.annotations, copy] }));
    setSelectedAnnId(copy.id);
  };

  const handleRotatePage = (delta: number) => {
    if (!currentPage) return;
    updateCurrentPage((p) => ({
      ...p,
      rotation: ((p.rotation + delta) % 360 + 360) % 360,
    }));
    onNotify(lang === 'id' ? `Halaman ${safeIdx + 1} diputar` : `Page ${safeIdx + 1} rotated`);
  };

  const handleRotateAll = (delta: number) => {
    const next = edits.map((p) => ({
      ...p,
      rotation: ((p.rotation + delta) % 360 + 360) % 360,
    }));
    commitEdits(next);
    onNotify(lang === 'id' ? 'Semua halaman diputar' : 'All pages rotated');
  };

  const handleDeleteCurrentPage = () => {
    if (edits.length <= 1) {
      onNotify(lang === 'id' ? 'Minimal 1 halaman harus tersisa.' : 'At least 1 page required.');
      return;
    }
    const next = edits.filter((_, idx) => idx !== safeIdx);
    commitEdits(next);
    setSelectedAnnId(null);
    setActiveIdx(Math.max(0, Math.min(safeIdx, next.length - 1)));
    onNotify(lang === 'id' ? 'Halaman dihapus dari hasil edit' : 'Page removed');
  };

  const handleApplyCropToAll = () => {
    if (!currentPage) return;
    const targetCrop = { ...currentPage.crop };
    const next = edits.map((p) => ({ ...p, crop: { ...targetCrop } }));
    commitEdits(next);
    onNotify(
      lang === 'id'
        ? 'Area crop diterapkan ke semua halaman'
        : 'Crop applied to all pages'
    );
  };

  const setCropInset = (inset: number) => {
    updateCurrentPage((p) => ({
      ...p,
      crop:
        inset <= 0
          ? { ...FULL_CROP }
          : { x: inset, y: inset, w: 1 - inset * 2, h: 1 - inset * 2 },
    }));
  };

  // Convert pointer event to normalized 0..1 page coordinates
  const getNormPoint = (e: React.PointerEvent): { x: number; y: number } => {
    const el = stageRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    return {
      x: clamp01((e.clientX - rect.left) / Math.max(1, rect.width)),
      y: clamp01((e.clientY - rect.top) / Math.max(1, rect.height)),
    };
  };

  const beginDragSnapshot = () => {
    preDragEditsRef.current = edits;
  };

  const finishDragSnapshot = () => {
    if (preDragEditsRef.current) {
      setPast((p) => [...p.slice(-39), preDragEditsRef.current!]);
      setFuture([]);
      preDragEditsRef.current = null;
    }
    dragRef.current = null;
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!currentPage) return;
    if (tool === 'crop') return;
    const pt = getNormPoint(e);

    if (tool === 'select') {
      setSelectedAnnId(null);
      return;
    }

    if (tool === 'text') {
      const id = makeId();
      const ann: PdfAnnotation = {
        id,
        kind: 'text',
        x: Math.min(0.68, pt.x),
        y: Math.min(0.9, pt.y),
        w: 0.32,
        h: 0.06,
        text: lang === 'id' ? 'Teks baru' : 'New text',
        fontSize,
        bold: fontBold,
        color: inkColor === '#FFFFFF' ? '#0F172A' : inkColor,
        fillColor: 'transparent',
      };
      updateCurrentPage((p) => ({ ...p, annotations: [...p.annotations, ann] }));
      setSelectedAnnId(id);
      setTool('select');
      setTimeout(() => textInputRef.current?.select(), 60);
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    beginDragSnapshot();

    if (tool === 'whiteout' || tool === 'highlight' || tool === 'rect') {
      const id = makeId();
      const ann: PdfAnnotation = {
        id,
        kind: tool,
        x: pt.x,
        y: pt.y,
        w: 0.01,
        h: 0.01,
        text: tool === 'whiteout' ? '' : undefined,
        fontSize: tool === 'whiteout' ? 12 : undefined,
        bold: false,
        color: tool === 'whiteout' ? '#0F172A' : inkColor,
        fillColor:
          tool === 'whiteout'
            ? fillColor === 'transparent'
              ? '#FFFFFF'
              : fillColor
            : tool === 'highlight'
            ? highlightColor
            : 'transparent',
        opacity: tool === 'highlight' ? 0.36 : 1,
        strokeWidth,
      };
      dragRef.current = { mode: 'create_box', kind: tool, annId: id, startX: pt.x, startY: pt.y };
      onEditsChange(
        edits.map((p, idx) =>
          idx === safeIdx ? { ...p, annotations: [...p.annotations, ann] } : p
        )
      );
      setSelectedAnnId(id);
    } else if (tool === 'line') {
      const id = makeId();
      const ann: PdfAnnotation = {
        id,
        kind: 'line',
        x: pt.x,
        y: pt.y,
        x2: pt.x,
        y2: pt.y,
        w: 0.01,
        h: 0.01,
        color: inkColor,
        strokeWidth,
      };
      dragRef.current = { mode: 'create_line', annId: id, startX: pt.x, startY: pt.y };
      onEditsChange(
        edits.map((p, idx) =>
          idx === safeIdx ? { ...p, annotations: [...p.annotations, ann] } : p
        )
      );
      setSelectedAnnId(id);
    } else if (tool === 'draw') {
      const id = makeId();
      const ann: PdfAnnotation = {
        id,
        kind: 'draw',
        x: pt.x,
        y: pt.y,
        w: 0.01,
        h: 0.01,
        color: inkColor,
        strokeWidth,
        points: [pt],
      };
      dragRef.current = { mode: 'draw', annId: id };
      onEditsChange(
        edits.map((p, idx) =>
          idx === safeIdx ? { ...p, annotations: [...p.annotations, ann] } : p
        )
      );
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || !currentPage) return;
    const pt = getNormPoint(e);

    if (d.mode === 'move_ann') {
      const dx = pt.x - d.startX;
      const dy = pt.y - d.startY;
      onEditsChange(
        edits.map((p, idx) =>
          idx !== safeIdx
            ? p
            : {
                ...p,
                annotations: p.annotations.map((a) => {
                  if (a.id !== d.annId) return a;
                  if (a.kind === 'draw' && d.origPoints) {
                    return {
                      ...a,
                      x: clamp01(d.origX + dx),
                      y: clamp01(d.origY + dy),
                      points: d.origPoints.map((op) => ({
                        x: clamp01(op.x + dx),
                        y: clamp01(op.y + dy),
                      })),
                    };
                  }
                  if (a.kind === 'line' && d.origX2 !== undefined && d.origY2 !== undefined) {
                    return {
                      ...a,
                      x: clamp01(d.origX + dx),
                      y: clamp01(d.origY + dy),
                      x2: clamp01(d.origX2 + dx),
                      y2: clamp01(d.origY2 + dy),
                    };
                  }
                  return {
                    ...a,
                    x: Math.max(0, Math.min(1 - a.w, d.origX + dx)),
                    y: Math.max(0, Math.min(1 - a.h, d.origY + dy)),
                  };
                }),
              }
        )
      );
    } else if (d.mode === 'resize_ann') {
      const nw = Math.max(0.03, Math.min(1 - d.origX, d.origW + (pt.x - d.startX)));
      const nh = Math.max(0.02, Math.min(1 - d.origY, d.origH + (pt.y - d.startY)));
      onEditsChange(
        edits.map((p, idx) =>
          idx !== safeIdx
            ? p
            : {
                ...p,
                annotations: p.annotations.map((a) =>
                  a.id === d.annId ? { ...a, w: nw, h: nh } : a
                ),
              }
        )
      );
    } else if (d.mode === 'create_box') {
      const x = Math.min(d.startX, pt.x);
      const y = Math.min(d.startY, pt.y);
      const w = Math.max(0.02, Math.abs(pt.x - d.startX));
      const h = Math.max(0.015, Math.abs(pt.y - d.startY));
      onEditsChange(
        edits.map((p, idx) =>
          idx !== safeIdx
            ? p
            : {
                ...p,
                annotations: p.annotations.map((a) =>
                  a.id === d.annId ? { ...a, x, y, w, h } : a
                ),
              }
        )
      );
    } else if (d.mode === 'create_line') {
      onEditsChange(
        edits.map((p, idx) =>
          idx !== safeIdx
            ? p
            : {
                ...p,
                annotations: p.annotations.map((a) =>
                  a.id === d.annId
                    ? {
                        ...a,
                        x2: pt.x,
                        y2: pt.y,
                        w: Math.max(0.01, Math.abs(pt.x - d.startX)),
                        h: Math.max(0.01, Math.abs(pt.y - d.startY)),
                      }
                    : a
                ),
              }
        )
      );
    } else if (d.mode === 'draw') {
      onEditsChange(
        edits.map((p, idx) =>
          idx !== safeIdx
            ? p
            : {
                ...p,
                annotations: p.annotations.map((a) => {
                  if (a.id !== d.annId) return a;
                  const pts = [...(a.points || []), pt];
                  const xs = pts.map((q) => q.x);
                  const ys = pts.map((q) => q.y);
                  const minX = Math.min(...xs);
                  const minY = Math.min(...ys);
                  return {
                    ...a,
                    points: pts,
                    x: minX,
                    y: minY,
                    w: Math.max(0.02, Math.max(...xs) - minX),
                    h: Math.max(0.02, Math.max(...ys) - minY),
                  };
                }),
              }
        )
      );
    } else if (d.mode === 'crop_handle') {
      const dx = pt.x - d.startX;
      const dy = pt.y - d.startY;
      const orig = d.orig;
      const minSize = 0.08;
      let { x, y, w, h } = orig;

      if (d.handle === 'move') {
        x = Math.max(0, Math.min(1 - w, orig.x + dx));
        y = Math.max(0, Math.min(1 - h, orig.y + dy));
      } else {
        let left = orig.x;
        let top = orig.y;
        let right = orig.x + orig.w;
        let bottom = orig.y + orig.h;
        if (d.handle.includes('w')) left = Math.max(0, Math.min(right - minSize, orig.x + dx));
        if (d.handle.includes('e')) right = Math.min(1, Math.max(left + minSize, orig.x + orig.w + dx));
        if (d.handle.includes('n')) top = Math.max(0, Math.min(bottom - minSize, orig.y + dy));
        if (d.handle.includes('s')) bottom = Math.min(1, Math.max(top + minSize, orig.y + orig.h + dy));
        x = left;
        y = top;
        w = right - left;
        h = bottom - top;
      }

      onEditsChange(
        edits.map((p, idx) => (idx === safeIdx ? { ...p, crop: { x, y, w, h } } : p))
      );
    }
  };

  const handleStagePointerUp = () => {
    const d = dragRef.current;
    if (!d) return;
    if (d.mode === 'create_box' && d.kind === 'whiteout') {
      // Switch to select mode so user can immediately type replacement text or reposition
      setTool('select');
      setTimeout(() => textInputRef.current?.focus(), 60);
    }
    finishDragSnapshot();
  };

  const startAnnMove = (e: React.PointerEvent, ann: PdfAnnotation) => {
    if (tool !== 'select') return;
    e.stopPropagation();
    stageRef.current?.setPointerCapture(e.pointerId);
    setSelectedAnnId(ann.id);
    const pt = getNormPoint(e);
    beginDragSnapshot();
    dragRef.current = {
      mode: 'move_ann',
      annId: ann.id,
      startX: pt.x,
      startY: pt.y,
      origX: ann.x,
      origY: ann.y,
      origX2: ann.x2,
      origY2: ann.y2,
      origPoints: ann.points ? ann.points.map((p) => ({ ...p })) : undefined,
    };
  };

  const startAnnResize = (e: React.PointerEvent, ann: PdfAnnotation) => {
    e.stopPropagation();
    stageRef.current?.setPointerCapture(e.pointerId);
    const pt = getNormPoint(e);
    beginDragSnapshot();
    dragRef.current = {
      mode: 'resize_ann',
      annId: ann.id,
      startX: pt.x,
      startY: pt.y,
      origX: ann.x,
      origY: ann.y,
      origW: ann.w,
      origH: ann.h,
    };
  };

  const startCropDrag = (
    e: React.PointerEvent,
    handle: 'nw' | 'ne' | 'sw' | 'se' | 'move'
  ) => {
    if (!currentPage) return;
    e.stopPropagation();
    stageRef.current?.setPointerCapture(e.pointerId);
    const pt = getNormPoint(e);
    beginDragSnapshot();
    dragRef.current = {
      mode: 'crop_handle',
      handle,
      startX: pt.x,
      startY: pt.y,
      orig: { ...currentPage.crop },
    };
  };

  // Signature Pad drawing handlers
  const getSignPt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = signCanvasRef.current;
    if (!c) return { x: 0, y: 0 };
    const r = c.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / Math.max(1, r.width)) * c.width,
      y: ((e.clientY - r.top) / Math.max(1, r.height)) * c.height,
    };
  };

  const handleSignDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = signCanvasRef.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    c.setPointerCapture(e.pointerId);
    const pt = getSignPt(e);
    signingRef.current = true;
    ctx.strokeStyle = signColor;
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
  };

  const handleSignMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!signingRef.current) return;
    const ctx = signCanvasRef.current?.getContext('2d');
    if (!ctx) return;
    const pt = getSignPt(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    setHasSignStroke(true);
  };

  const handleSignUp = () => {
    signingRef.current = false;
  };

  const clearSignPad = () => {
    const c = signCanvasRef.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    setHasSignStroke(false);
  };

  const insertSignature = () => {
    const c = signCanvasRef.current;
    if (!c || !hasSignStroke) return;
    const dataUrl = c.toDataURL('image/png');
    const id = makeId();
    const ann: PdfAnnotation = {
      id,
      kind: 'signature',
      x: 0.3,
      y: 0.65,
      w: 0.36,
      h: 0.14,
      dataUrl,
    };
    updateCurrentPage((p) => ({ ...p, annotations: [...p.annotations, ann] }));
    setSelectedAnnId(id);
    setTool('select');
    setShowSignPad(false);
    setHasSignStroke(false);
    onNotify(lang === 'id' ? 'Tanda tangan ditambahkan — geser untuk mengatur posisi' : 'Signature inserted');
  };

  const pxPerPt = currentPreview ? stageSize.w / Math.max(1, currentPreview.widthPt) : 0.6;

  const toolButtons: {
    id: EditorTool | 'sign';
    label: string;
    icon: React.FC<{ className?: string }>;
  }[] = [
    { id: 'select', label: lang === 'id' ? 'Geser' : 'Select', icon: MousePointer2 },
    { id: 'text', label: lang === 'id' ? 'Teks' : 'Text', icon: Type },
    { id: 'whiteout', label: lang === 'id' ? 'Ganti Teks' : 'Replace', icon: Eraser },
    { id: 'crop', label: 'Crop', icon: Crop },
    { id: 'highlight', label: 'Highlight', icon: Highlighter },
    { id: 'draw', label: lang === 'id' ? 'Coret' : 'Draw', icon: Pen },
    { id: 'rect', label: lang === 'id' ? 'Kotak' : 'Box', icon: Square },
    { id: 'line', label: lang === 'id' ? 'Garis' : 'Line', icon: Minus },
    { id: 'sign', label: lang === 'id' ? 'TTD' : 'Sign', icon: PenTool },
  ];

  const editedPageCount = edits.filter(
    (p) => p.rotation !== 0 || !isFullCrop(p.crop) || p.annotations.length > 0
  ).length;
  const pageWasDeleted = edits.length < pageCount;

  if (!currentPage) return null;

  return (
    <div className="space-y-3">
      {/* Main Horizontal Toolbar */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        {toolButtons.map((btn) => {
          const Icon = btn.icon;
          const active = btn.id !== 'sign' && tool === btn.id;
          return (
            <button
              key={btn.id}
              type="button"
              onClick={() => {
                if (btn.id === 'sign') {
                  setShowSignPad(true);
                  setHasSignStroke(false);
                } else {
                  setTool(btn.id);
                  if (btn.id === 'crop') setSelectedAnnId(null);
                }
              }}
              className={`shrink-0 min-h-[38px] px-2.5 rounded-xl flex items-center gap-1.5 text-[11px] font-semibold transition-all border ${
                active
                  ? 'bg-sky-600 text-white border-sky-600 shadow-sm shadow-sky-600/25'
                  : 'bg-white/85 dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 border-slate-200/80 dark:border-slate-700 hover:border-sky-400'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{btn.label}</span>
            </button>
          );
        })}
      </div>

      {/* Page Navigation + Quick Rotate + Undo/Redo */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded-2xl bg-slate-100/80 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60">
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={safeIdx <= 0}
            onClick={() => {
              setSelectedAnnId(null);
              setActiveIdx((i) => Math.max(0, i - 1));
            }}
            className="min-h-[34px] min-w-[34px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center disabled:opacity-35"
            aria-label={lang === 'id' ? 'Halaman sebelumnya' : 'Previous page'}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="px-2 text-xs font-bold text-slate-800 dark:text-slate-100 tabular-nums">
            {lang === 'id' ? 'Hal' : 'Page'} {safeIdx + 1}/{edits.length}
          </span>
          <button
            type="button"
            disabled={safeIdx >= edits.length - 1}
            onClick={() => {
              setSelectedAnnId(null);
              setActiveIdx((i) => Math.min(edits.length - 1, i + 1));
            }}
            className="min-h-[34px] min-w-[34px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center disabled:opacity-35"
            aria-label={lang === 'id' ? 'Halaman berikutnya' : 'Next page'}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => handleRotatePage(-90)}
            title={lang === 'id' ? 'Putar kiri 90°' : 'Rotate left 90°'}
            className="min-h-[34px] min-w-[34px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center hover:border-sky-400"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleRotatePage(90)}
            title={lang === 'id' ? 'Putar kanan 90°' : 'Rotate right 90°'}
            className="min-h-[34px] min-w-[34px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center hover:border-sky-400"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={past.length === 0}
            onClick={handleUndo}
            title="Undo"
            className="min-h-[34px] min-w-[34px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center disabled:opacity-35"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={future.length === 0}
            onClick={handleRedo}
            title="Redo"
            className="min-h-[34px] min-w-[34px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center disabled:opacity-35"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          {edits.length > 1 && (
            <button
              type="button"
              onClick={handleDeleteCurrentPage}
              title={lang === 'id' ? 'Hapus halaman ini' : 'Delete page'}
              className="min-h-[34px] min-w-[34px] rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 flex items-center justify-center"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Contextual Hint / Controls Bar */}
      {tool === 'crop' && (
        <div className="p-2.5 rounded-2xl bg-sky-500/10 border border-sky-500/25 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-sky-800 dark:text-sky-200">
              {lang === 'id'
                ? 'Geser sudut biru untuk memotong area halaman.'
                : 'Drag corners to crop the page.'}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCropInset(0.05)}
                className="min-h-[30px] px-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold"
              >
                5%
              </button>
              <button
                type="button"
                onClick={() => setCropInset(0.1)}
                className="min-h-[30px] px-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold"
              >
                10%
              </button>
              <button
                type="button"
                onClick={() => setCropInset(0)}
                className="min-h-[30px] px-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold"
              >
                Reset
              </button>
              {edits.length > 1 && (
                <button
                  type="button"
                  onClick={handleApplyCropToAll}
                  className="min-h-[30px] px-2.5 rounded-lg bg-sky-600 text-white text-[11px] font-semibold"
                >
                  {lang === 'id' ? 'Terapkan Semua' : 'Apply All'}
                </button>
              )}
              {edits.length > 1 && (
                <button
                  type="button"
                  onClick={() => handleRotateAll(90)}
                  className="min-h-[30px] px-2.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-[11px] font-semibold"
                >
                  {lang === 'id' ? 'Putar Semua 90°' : 'Rotate All 90°'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tool Drawing Defaults Bar (when drawing / highlighting / adding shapes or whiteout) */}
      {(tool === 'draw' || tool === 'rect' || tool === 'line' || tool === 'highlight' || tool === 'whiteout') && (
        <div className="p-2.5 rounded-2xl bg-white/80 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 flex flex-wrap items-center gap-3">
          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            {tool === 'whiteout'
              ? lang === 'id'
                ? 'Seret kotak di atas teks lama untuk menutup & menggantinya.'
                : 'Drag a box over old text to cover & replace it.'
              : tool === 'highlight'
              ? lang === 'id'
                ? 'Seret di atas teks:'
                : 'Highlight color:'
              : lang === 'id'
              ? 'Warna & tebal:'
              : 'Color & width:'}
          </span>
          {tool === 'highlight' && (
            <div className="flex items-center gap-1.5">
              {HIGHLIGHT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setHighlightColor(c)}
                  className={`w-6 h-6 rounded-full border-2 ${
                    highlightColor === c ? 'border-slate-900 dark:border-white scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          )}
          {(tool === 'draw' || tool === 'rect' || tool === 'line') && (
            <>
              <div className="flex items-center gap-1.5">
                {INK_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setInkColor(c)}
                    className={`w-6 h-6 rounded-full border-2 ${
                      inkColor === c
                        ? 'border-sky-500 scale-110'
                        : 'border-slate-300 dark:border-slate-600'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
              <input
                type="range"
                min={1}
                max={8}
                step={0.5}
                value={strokeWidth}
                onChange={(e) => setStrokeWidth(parseFloat(e.target.value))}
                className="w-24 accent-sky-600"
              />
            </>
          )}
          {tool === 'whiteout' && (
            <div className="flex items-center gap-1.5">
              {FILL_COLORS.filter((c) => c !== 'transparent').map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setFillColor(c)}
                  className={`w-6 h-6 rounded-full border-2 ${
                    fillColor === c
                      ? 'border-sky-500 scale-110'
                      : 'border-slate-300 dark:border-slate-600'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {tool === 'text' && (
        <div className="px-3 py-2 rounded-xl bg-sky-500/10 border border-sky-500/20 text-[11px] font-semibold text-sky-800 dark:text-sky-200">
          {lang === 'id'
            ? 'Ketuk area mana saja di halaman untuk menambahkan kotak teks.'
            : 'Tap anywhere on the page to place a text box.'}
        </div>
      )}

      {/* Selected Annotation Properties Editor */}
      {selectedAnn && (
        <div className="p-3 rounded-2xl bg-sky-50/90 dark:bg-slate-800 border border-sky-200 dark:border-sky-700/50 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-sky-800 dark:text-sky-200">
              {selectedAnn.kind === 'text' && (lang === 'id' ? 'Edit Teks' : 'Edit Text')}
              {selectedAnn.kind === 'whiteout' && (lang === 'id' ? 'Blok Penutup & Teks Pengganti' : 'Whiteout & Replace')}
              {selectedAnn.kind === 'highlight' && 'Highlight'}
              {selectedAnn.kind === 'rect' && (lang === 'id' ? 'Kotak' : 'Rectangle')}
              {selectedAnn.kind === 'line' && (lang === 'id' ? 'Garis' : 'Line')}
              {selectedAnn.kind === 'draw' && (lang === 'id' ? 'Coretan' : 'Drawing')}
              {selectedAnn.kind === 'signature' && (lang === 'id' ? 'Tanda Tangan' : 'Signature')}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleDuplicateSelected}
                className="min-h-[30px] px-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold flex items-center gap-1"
              >
                <Copy className="w-3 h-3" />
                <span>{lang === 'id' ? 'Duplikat' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={handleDeleteSelected}
                className="min-h-[30px] px-2 rounded-lg bg-rose-500/15 text-rose-700 dark:text-rose-300 text-[11px] font-semibold flex items-center gap-1"
              >
                <Trash2 className="w-3 h-3" />
                <span>{lang === 'id' ? 'Hapus' : 'Delete'}</span>
              </button>
            </div>
          </div>

          {(selectedAnn.kind === 'text' || selectedAnn.kind === 'whiteout') && (
            <>
              <textarea
                ref={textInputRef}
                rows={2}
                value={selectedAnn.text || ''}
                onChange={(e) => updateSelectedAnn({ text: e.target.value }, false)}
                placeholder={
                  selectedAnn.kind === 'whiteout'
                    ? lang === 'id'
                      ? 'Opsional: ketik teks pengganti di atas blok penutup...'
                      : 'Optional replacement text...'
                    : lang === 'id'
                    ? 'Ketik teks...'
                    : 'Enter text...'
                }
                className="w-full p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    {lang === 'id' ? 'Ukuran' : 'Size'}
                  </span>
                  <input
                    type="number"
                    min={8}
                    max={48}
                    value={selectedAnn.fontSize ?? 14}
                    onChange={(e) => {
                      const val = Math.max(8, Math.min(48, Number(e.target.value) || 12));
                      setFontSize(val);
                      updateSelectedAnn({ fontSize: val });
                    }}
                    className="w-14 min-h-[32px] px-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs tabular-nums"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const nextBold = !selectedAnn.bold;
                    setFontBold(nextBold);
                    updateSelectedAnn({ bold: nextBold });
                  }}
                  className={`min-h-[32px] min-w-[32px] rounded-lg border flex items-center justify-center ${
                    selectedAnn.bold
                      ? 'bg-sky-600 text-white border-sky-600'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                  }`}
                  title="Bold"
                >
                  <Bold className="w-3.5 h-3.5" />
                </button>
                <div className="flex items-center gap-1">
                  <span className="text-[10px] font-semibold text-slate-500 mr-0.5">
                    {lang === 'id' ? 'Teks:' : 'Ink:'}
                  </span>
                  {INK_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => updateSelectedAnn({ color: c })}
                      className={`w-5 h-5 rounded-full border-2 ${
                        selectedAnn.color === c
                          ? 'border-sky-500 scale-110'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-[10px] font-semibold text-slate-500 mr-0.5">
                    {lang === 'id' ? 'Latar:' : 'BG:'}
                  </span>
                  {FILL_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => updateSelectedAnn({ fillColor: c })}
                      className={`w-5 h-5 rounded-full border-2 flex items-center justify-center text-[9px] font-bold ${
                        (selectedAnn.fillColor || 'transparent') === c
                          ? 'border-sky-500 scale-110'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}
                      style={{
                        backgroundColor: c === 'transparent' ? 'transparent' : c,
                        backgroundImage:
                          c === 'transparent'
                            ? 'linear-gradient(135deg, transparent 45%, #ef4444 45%, #ef4444 55%, transparent 55%)'
                            : undefined,
                      }}
                      title={c === 'transparent' ? 'Transparan' : c}
                    />
                  ))}
                </div>
              </div>
            </>
          )}

          {(selectedAnn.kind === 'rect' || selectedAnn.kind === 'line' || selectedAnn.kind === 'draw') && (
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1">
                {INK_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => updateSelectedAnn({ color: c })}
                    className={`w-5 h-5 rounded-full border-2 ${
                      selectedAnn.color === c
                        ? 'border-sky-500 scale-110'
                        : 'border-slate-300 dark:border-slate-600'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
              <input
                type="range"
                min={1}
                max={8}
                step={0.5}
                value={selectedAnn.strokeWidth ?? 2.2}
                onChange={(e) =>
                  updateSelectedAnn({ strokeWidth: parseFloat(e.target.value) }, false)
                }
                className="w-24 accent-sky-600"
              />
            </div>
          )}

          {selectedAnn.kind === 'highlight' && (
            <div className="flex items-center gap-1.5">
              {HIGHLIGHT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => updateSelectedAnn({ fillColor: c })}
                  className={`w-6 h-6 rounded-full border-2 ${
                    selectedAnn.fillColor === c
                      ? 'border-slate-900 dark:border-white scale-110'
                      : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Interactive PDF Page Canvas */}
      <div className="rounded-2xl bg-slate-200/80 dark:bg-slate-950/70 p-2 sm:p-4 flex items-center justify-center border border-slate-300/60 dark:border-slate-800 min-h-[280px]">
        {loadingPage && !currentPreview ? (
          <div className="text-xs font-semibold text-slate-500">
            {lang === 'id' ? 'Memuat halaman...' : 'Rendering page...'}
          </div>
        ) : (
          <div
            ref={stageRef}
            onPointerDown={handleStagePointerDown}
            onPointerMove={handleStagePointerMove}
            onPointerUp={handleStagePointerUp}
            onPointerCancel={handleStagePointerUp}
            className={`relative w-full max-w-[540px] select-none bg-white shadow-xl rounded-sm overflow-hidden ${
              tool === 'select' ? 'cursor-default' : 'cursor-crosshair touch-none'
            }`}
            style={{
              aspectRatio: currentPreview
                ? `${currentPreview.widthPt} / ${currentPreview.heightPt}`
                : '210 / 297',
            }}
          >
            {currentPreview && (
              <img
                src={currentPreview.dataUrl}
                alt={`Page ${safeIdx + 1}`}
                draggable={false}
                className="w-full h-full object-fill pointer-events-none block"
              />
            )}

            {/* Vector SVG Layer for Freehand Draw & Straight Lines */}
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="absolute inset-0 w-full h-full pointer-events-none"
            >
              {currentPage.annotations.map((ann) => {
                if (ann.kind === 'line') {
                  return (
                    <line
                      key={ann.id}
                      x1={ann.x * 100}
                      y1={ann.y * 100}
                      x2={(ann.x2 ?? ann.x + ann.w) * 100}
                      y2={(ann.y2 ?? ann.y + ann.h) * 100}
                      stroke={ann.color || '#0F172A'}
                      strokeWidth={Math.max(0.25, ((ann.strokeWidth ?? 2.2) / Math.max(1, currentPreview?.widthPt || 595)) * 100)}
                      strokeLinecap="round"
                    />
                  );
                }
                if (ann.kind === 'draw' && ann.points && ann.points.length > 1) {
                  const dStr = ann.points
                    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x * 100} ${p.y * 100}`)
                    .join(' ');
                  return (
                    <path
                      key={ann.id}
                      d={dStr}
                      fill="none"
                      stroke={ann.color || '#0F172A'}
                      strokeWidth={Math.max(0.25, ((ann.strokeWidth ?? 2.2) / Math.max(1, currentPreview?.widthPt || 595)) * 100)}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  );
                }
                return null;
              })}
            </svg>

            {/* Interactive Annotation Boxes Layer */}
            {currentPage.annotations.map((ann) => {
              const isSelected = ann.id === selectedAnnId && tool === 'select';
              const displayFontSize = Math.max(
                8,
                (ann.fontSize ?? (ann.kind === 'whiteout' ? 12 : 14)) * pxPerPt
              );

              if (ann.kind === 'draw' || ann.kind === 'line') {
                const hitLeft = ann.kind === 'line' ? Math.min(ann.x, ann.x2 ?? ann.x) : ann.x;
                const hitTop = ann.kind === 'line' ? Math.min(ann.y, ann.y2 ?? ann.y) : ann.y;
                const hitW =
                  ann.kind === 'line'
                    ? Math.max(0.04, Math.abs((ann.x2 ?? ann.x) - ann.x))
                    : Math.max(0.04, ann.w);
                const hitH =
                  ann.kind === 'line'
                    ? Math.max(0.04, Math.abs((ann.y2 ?? ann.y) - ann.y))
                    : Math.max(0.04, ann.h);
                return (
                  <div
                    key={ann.id}
                    onPointerDown={(e) => startAnnMove(e, ann)}
                    style={{
                      left: `${hitLeft * 100}%`,
                      top: `${hitTop * 100}%`,
                      width: `${hitW * 100}%`,
                      height: `${hitH * 100}%`,
                    }}
                    className={`absolute ${tool === 'select' ? 'touch-none cursor-move' : 'pointer-events-none'} ${
                      isSelected ? 'ring-2 ring-sky-500 ring-dashed rounded-sm' : ''
                    }`}
                  />
                );
              }

              return (
                <div
                  key={ann.id}
                  onPointerDown={(e) => startAnnMove(e, ann)}
                  style={{
                    left: `${ann.x * 100}%`,
                    top: `${ann.y * 100}%`,
                    width: `${ann.w * 100}%`,
                    height: ann.kind === 'text' ? 'auto' : `${ann.h * 100}%`,
                    minHeight: ann.kind === 'text' ? `${Math.max(4, ann.h * 100)}%` : undefined,
                    backgroundColor:
                      ann.kind === 'highlight'
                        ? ann.fillColor || '#FACC15'
                        : ann.kind === 'whiteout'
                        ? ann.fillColor && ann.fillColor !== 'transparent'
                          ? ann.fillColor
                          : '#FFFFFF'
                        : ann.fillColor && ann.fillColor !== 'transparent'
                        ? ann.fillColor
                        : 'transparent',
                    opacity: ann.kind === 'highlight' ? ann.opacity ?? 0.36 : 1,
                    border:
                      ann.kind === 'rect'
                        ? `${Math.max(1.2, (ann.strokeWidth ?? 2.2) * pxPerPt)}px solid ${ann.color || '#0284C7'}`
                        : isSelected
                        ? '1.5px dashed #0284C7'
                        : ann.kind === 'whiteout' && !ann.text
                        ? '1px dashed rgba(148,163,184,0.45)'
                        : undefined,
                  }}
                  className={`absolute box-border ${
                    tool === 'select' ? 'touch-none cursor-move' : 'pointer-events-none'
                  } ${isSelected ? 'z-20 shadow-sm' : 'z-10'}`}
                >
                  {(ann.kind === 'text' || ann.kind === 'whiteout') && ann.text && (
                    <div
                      style={{
                        fontSize: `${displayFontSize}px`,
                        lineHeight: 1.25,
                        color: ann.color || '#0F172A',
                        fontWeight: ann.bold ? 700 : 400,
                        padding: `${Math.max(1, 3 * pxPerPt)}px`,
                      }}
                      className="whitespace-pre-wrap break-words pointer-events-none"
                    >
                      {ann.text}
                    </div>
                  )}

                  {ann.kind === 'signature' && ann.dataUrl && (
                    <img
                      src={ann.dataUrl}
                      alt="Signature"
                      draggable={false}
                      className="w-full h-full object-contain pointer-events-none"
                    />
                  )}

                  {/* Resize Corner Handle */}
                  {isSelected && (
                    <div
                      onPointerDown={(e) => startAnnResize(e, ann)}
                      className="absolute -right-2.5 -bottom-2.5 w-5 h-5 rounded-full bg-sky-600 border-2 border-white shadow cursor-se-resize touch-none"
                    />
                  )}
                </div>
              );
            })}

            {/* Crop Overlay (Dimmed mask + Rule-of-Thirds + 4 corner handles) */}
            {(tool === 'crop' || !isFullCrop(currentPage.crop)) && (
              <>
                {(() => {
                  const c = currentPage.crop;
                  const interactive = tool === 'crop';
                  return (
                    <>
                      {/* Dim outside crop region */}
                      <div
                        className="absolute bg-slate-950/45 pointer-events-none"
                        style={{ left: 0, top: 0, right: 0, height: `${c.y * 100}%` }}
                      />
                      <div
                        className="absolute bg-slate-950/45 pointer-events-none"
                        style={{
                          left: 0,
                          top: `${(c.y + c.h) * 100}%`,
                          right: 0,
                          bottom: 0,
                        }}
                      />
                      <div
                        className="absolute bg-slate-950/45 pointer-events-none"
                        style={{
                          left: 0,
                          top: `${c.y * 100}%`,
                          width: `${c.x * 100}%`,
                          height: `${c.h * 100}%`,
                        }}
                      />
                      <div
                        className="absolute bg-slate-950/45 pointer-events-none"
                        style={{
                          left: `${(c.x + c.w) * 100}%`,
                          top: `${c.y * 100}%`,
                          right: 0,
                          height: `${c.h * 100}%`,
                        }}
                      />

                      {/* Active Crop Box */}
                      <div
                        onPointerDown={interactive ? (e) => startCropDrag(e, 'move') : undefined}
                        style={{
                          left: `${c.x * 100}%`,
                          top: `${c.y * 100}%`,
                          width: `${c.w * 100}%`,
                          height: `${c.h * 100}%`,
                        }}
                        className={`absolute border-2 border-sky-500 ${
                          interactive ? 'cursor-move touch-none z-30' : 'pointer-events-none z-20 border-dashed'
                        }`}
                      >
                        {interactive && (
                          <>
                            <div className="absolute inset-0 grid grid-cols-3 grid-rows-3 pointer-events-none">
                              {Array.from({ length: 9 }).map((_, idx) => (
                                <div key={idx} className="border border-sky-400/35" />
                              ))}
                            </div>
                            {(['nw', 'ne', 'sw', 'se'] as const).map((h) => (
                              <div
                                key={h}
                                onPointerDown={(e) => startCropDrag(e, h)}
                                className={`absolute w-5 h-5 rounded-full bg-sky-600 border-2 border-white shadow touch-none ${
                                  h === 'nw' ? '-left-2.5 -top-2.5 cursor-nw-resize' : ''
                                } ${h === 'ne' ? '-right-2.5 -top-2.5 cursor-ne-resize' : ''} ${
                                  h === 'sw' ? '-left-2.5 -bottom-2.5 cursor-sw-resize' : ''
                                } ${h === 'se' ? '-right-2.5 -bottom-2.5 cursor-se-resize' : ''}`}
                              />
                            ))}
                          </>
                        )}
                      </div>
                    </>
                  );
                })()}
              </>
            )}
          </div>
        )}
      </div>

      {/* Page Pills & Edit Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 max-w-full">
          {edits.map((p, idx) => {
            const dirty = p.rotation !== 0 || !isFullCrop(p.crop) || p.annotations.length > 0;
            return (
              <button
                key={`${p.pageNumber}-${idx}`}
                type="button"
                onClick={() => {
                  setSelectedAnnId(null);
                  setActiveIdx(idx);
                }}
                className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-bold tabular-nums shrink-0 border transition-all ${
                  idx === safeIdx
                    ? 'bg-sky-600 text-white border-sky-600'
                    : dirty
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35'
                    : 'bg-white/80 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                {idx + 1}
                {dirty ? ' •' : ''}
              </button>
            );
          })}
        </div>
        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
          {editedPageCount > 0 || pageWasDeleted
            ? lang === 'id'
              ? `${editedPageCount} halaman diedit${pageWasDeleted ? ` • ${pageCount - edits.length} dihapus` : ''}`
              : `${editedPageCount} edited${pageWasDeleted ? ` • ${pageCount - edits.length} deleted` : ''}`
            : lang === 'id'
            ? 'Belum ada perubahan'
            : 'No edits yet'}
        </span>
      </div>

      {/* Signature Pad Inline Modal */}
      {showSignPad && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-3xl softglass-elevated border border-white/60 dark:border-slate-700/60 p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {lang === 'id' ? 'Buat Tanda Tangan' : 'Draw Signature'}
              </h3>
              <button
                type="button"
                onClick={() => setShowSignPad(false)}
                className="min-h-[34px] min-w-[34px] rounded-full flex items-center justify-center hover:bg-slate-200/70 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center gap-2">
              {['#0F172A', '#0A58CA', '#DC2626'].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setSignColor(c)}
                  className={`w-6 h-6 rounded-full border-2 ${
                    signColor === c ? 'border-sky-500 scale-110' : 'border-slate-300'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
              <button
                type="button"
                onClick={clearSignPad}
                className="ml-auto min-h-[30px] px-2.5 rounded-lg bg-slate-200/80 dark:bg-slate-800 text-[11px] font-semibold"
              >
                {lang === 'id' ? 'Bersihkan' : 'Clear'}
              </button>
            </div>
            <canvas
              ref={signCanvasRef}
              width={640}
              height={260}
              onPointerDown={handleSignDown}
              onPointerMove={handleSignMove}
              onPointerUp={handleSignUp}
              onPointerCancel={handleSignUp}
              className="w-full h-44 bg-white rounded-2xl border border-slate-300 touch-none cursor-crosshair"
            />
            <button
              type="button"
              disabled={!hasSignStroke}
              onClick={insertSignature}
              className="w-full min-h-[42px] rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold disabled:opacity-40"
            >
              {lang === 'id' ? 'Pasang ke Halaman' : 'Insert Signature'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
