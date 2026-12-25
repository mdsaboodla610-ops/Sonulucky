import React, { useEffect, useRef, useState } from 'react';
import { Check, Move, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';

interface DpCropperProps {
  imageSrc: string;
  saving?: boolean;
  onCancel: () => void;
  onConfirm: (croppedBlob: Blob) => Promise<void> | void;
}

const VIEWPORT = 264;
const OUTPUT_SIZE = 512;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3.5;

export default function DpCropper({ imageSrc, saving, onCancel, onConfirm }: DpCropperProps) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);

  const dragStateRef = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  }>({ pointerId: null, startX: 0, startY: 0, originX: 0, originY: 0 });

  const pinchStateRef = useRef<{
    active: boolean;
    startDist: number;
    startZoom: number;
  }>({ active: false, startDist: 0, startZoom: 1 });

  useEffect(() => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setNaturalSize(null);
  }, [imageSrc]);

  const baseScale = naturalSize
    ? Math.max(VIEWPORT / naturalSize.w, VIEWPORT / naturalSize.h)
    : 1;
  const renderedW = naturalSize ? naturalSize.w * baseScale * zoom : VIEWPORT;
  const renderedH = naturalSize ? naturalSize.h * baseScale * zoom : VIEWPORT;

  const clampOffset = (x: number, y: number, targetZoom = zoom) => {
    if (!naturalSize) return { x: 0, y: 0 };
    const w = naturalSize.w * baseScale * targetZoom;
    const h = naturalSize.h * baseScale * targetZoom;
    const maxX = Math.max(0, (w - VIEWPORT) / 2);
    const maxY = Math.max(0, (h - VIEWPORT) / 2);
    return {
      x: Math.min(maxX, Math.max(-maxX, x)),
      y: Math.min(maxY, Math.max(-maxY, y)),
    };
  };

  const handleZoomChange = (nextZoomRaw: number) => {
    const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(nextZoomRaw.toFixed(2))));
    setZoom(nextZoom);
    setOffset((prev) => clampOffset(prev.x, prev.y, nextZoom));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pinchStateRef.current.active) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: offset.x,
      originY: offset.y,
    };
    setDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pinchStateRef.current.active) return;
    if (dragStateRef.current.pointerId !== e.pointerId) return;
    const dx = e.clientX - dragStateRef.current.startX;
    const dy = e.clientY - dragStateRef.current.startY;
    setOffset(clampOffset(dragStateRef.current.originX + dx, dragStateRef.current.originY + dy));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStateRef.current.pointerId === e.pointerId) {
      dragStateRef.current.pointerId = null;
      setDragging(false);
    }
  };

  const getTouchDist = (t1: React.Touch, t2: React.Touch) =>
    Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      dragStateRef.current.pointerId = null;
      setDragging(false);
      pinchStateRef.current = {
        active: true,
        startDist: getTouchDist(e.touches[0], e.touches[1]),
        startZoom: zoom,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchStateRef.current.active) {
      const dist = getTouchDist(e.touches[0], e.touches[1]);
      if (pinchStateRef.current.startDist > 0) {
        handleZoomChange(pinchStateRef.current.startZoom * (dist / pinchStateRef.current.startDist));
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2) {
      pinchStateRef.current.active = false;
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.15 : -0.15;
    handleZoomChange(zoom + delta);
  };

  const handleApply = async () => {
    const img = imgRef.current;
    if (!img || !naturalSize) return;

    const canvas = document.createElement('canvas');
    canvas.width = OUTPUT_SIZE;
    canvas.height = OUTPUT_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#090F1A';
    ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);

    const ratio = OUTPUT_SIZE / VIEWPORT;
    const drawX = (VIEWPORT / 2 + offset.x - renderedW / 2) * ratio;
    const drawY = (VIEWPORT / 2 + offset.y - renderedH / 2) * ratio;
    const drawW = renderedW * ratio;
    const drawH = renderedH * ratio;

    ctx.drawImage(img, drawX, drawY, drawW, drawH);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.92)
    );
    if (blob) {
      await onConfirm(blob);
    }
  };

  return (
    <div className="space-y-4">
      <div className="text-center space-y-1">
        <p className="text-sm font-semibold text-white flex items-center justify-center gap-1.5">
          <Move className="w-4 h-4 text-emerald-400" />
          <span>Adjust &amp; Zoom Your DP Photo</span>
        </p>
        <p className="text-xs text-slate-400">
          Drag with your finger to reposition and pinch or slide to zoom
        </p>
      </div>

      {/* Interactive Touch & Pointer Cropper Frame */}
      <div className="flex justify-center">
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onWheel={handleWheel}
          style={{ width: VIEWPORT, height: VIEWPORT }}
          className={`relative rounded-3xl overflow-hidden bg-[#080E18] border-2 border-emerald-500/50 shadow-xl shadow-black/60 touch-none select-none ${
            dragging ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          <img
            ref={imgRef}
            src={imageSrc}
            alt="DP Crop Preview"
            draggable={false}
            onLoad={(e) => {
              const target = e.currentTarget;
              setNaturalSize({ w: target.naturalWidth, h: target.naturalHeight });
            }}
            style={
              naturalSize
                ? {
                    width: `${renderedW}px`,
                    height: `${renderedH}px`,
                    left: `${VIEWPORT / 2 + offset.x - renderedW / 2}px`,
                    top: `${VIEWPORT / 2 + offset.y - renderedH / 2}px`,
                  }
                : undefined
            }
            className="absolute max-w-none pointer-events-none select-none"
          />

          {/* Circular DP Framing Overlay */}
          <div
            className="pointer-events-none absolute inset-0 rounded-3xl"
            style={{
              boxShadow: 'inset 0 0 0 9999px rgba(7, 11, 20, 0.35)',
            }}
          />
          <div className="pointer-events-none absolute inset-2 rounded-full border-2 border-dashed border-emerald-400/75" />
        </div>
      </div>

      {/* Zoom Controls */}
      <div className="rounded-2xl bg-[#131C2E] border border-slate-800 px-3.5 py-2.5 flex items-center gap-3">
        <button
          type="button"
          onClick={() => handleZoomChange(zoom - 0.2)}
          disabled={zoom <= MIN_ZOOM}
          className="w-8 h-8 rounded-lg bg-[#1A253A] hover:bg-slate-700 disabled:opacity-40 text-slate-200 flex items-center justify-center cursor-pointer"
          aria-label="Zoom out"
        >
          <ZoomOut className="w-4 h-4" />
        </button>

        <input
          type="range"
          min={MIN_ZOOM}
          max={MAX_ZOOM}
          step={0.05}
          value={zoom}
          onChange={(e) => handleZoomChange(parseFloat(e.target.value))}
          aria-label="Zoom level"
          className="flex-1 accent-emerald-500 cursor-pointer"
        />

        <button
          type="button"
          onClick={() => handleZoomChange(zoom + 0.2)}
          disabled={zoom >= MAX_ZOOM}
          className="w-8 h-8 rounded-lg bg-[#1A253A] hover:bg-slate-700 disabled:opacity-40 text-slate-200 flex items-center justify-center cursor-pointer"
          aria-label="Zoom in"
        >
          <ZoomIn className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => {
            setZoom(1);
            setOffset({ x: 0, y: 0 });
          }}
          className="w-8 h-8 rounded-lg bg-[#1A253A] hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer"
          title="Reset position & zoom"
          aria-label="Reset position and zoom"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <X className="w-4 h-4" />
          <span>Cancel</span>
        </button>
        <button
          type="button"
          onClick={() => void handleApply()}
          disabled={saving || !naturalSize}
          className="min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Check className="w-4 h-4 stroke-[2.5]" />
          <span>{saving ? 'Uploading...' : 'Set DP Photo'}</span>
        </button>
      </div>
    </div>
  );
}
