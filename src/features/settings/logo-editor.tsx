"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type WheelEvent } from "react";

/** The square the logo is framed in on screen, and the side of the saved PNG. */
const FRAME = 280;
const OUT = 256;
const MAX_ZOOM = 5;

type View = { zoom: number; x: number; y: number };

/**
 * Crop and zoom a picked logo before it is uploaded (Settings › Clinic). The logo shows in a square, as it will in the
 * menu, on receipts and as the app icon. Drag (mouse or finger) or the arrow keys move it, the slider, wheel or +/−
 * zoom it. At zoom 1 the whole image fits, so a wide logo can keep its edges (the rest stays transparent).
 * Positions are in frame pixels from the frame's centre; the frame is `dir="ltr"` because this is geometry, not text.
 */
export function LogoEditor({
  image,
  onCancel,
  onDone,
}: {
  image: ImageBitmap;
  onCancel: () => void;
  onDone: (canvas: HTMLCanvasElement) => void;
}) {
  const t = useTranslations("Settings.clinic.logo");
  const dialog = useRef<HTMLDialogElement>(null);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState<View>({ zoom: 1, x: 0, y: 0 });
  const fit = FRAME / Math.max(image.width, image.height);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    const c = preview.current;
    if (!c) return;
    c.width = image.width;
    c.height = image.height;
    c.getContext("2d")?.drawImage(image, 0, 0);
  }, [image]);

  // Keeps the logo from being pushed out of the square: each axis may move by the gap between image and frame.
  const clamp = (v: View): View => {
    const s = fit * v.zoom;
    const limX = Math.abs(image.width * s - FRAME) / 2;
    const limY = Math.abs(image.height * s - FRAME) / 2;
    return { zoom: v.zoom, x: Math.max(-limX, Math.min(limX, v.x)), y: Math.max(-limY, Math.min(limY, v.y)) };
  };
  const update = (next: Partial<View>) => setView((v) => clamp({ ...v, ...next }));
  const zoomTo = (zoom: number) => update({ zoom: Math.max(1, Math.min(MAX_ZOOM, zoom)) });

  const scale = fit * view.zoom;
  const w = image.width * scale;
  const h = image.height * scale;
  const left = FRAME / 2 + view.x - w / 2;
  const top = FRAME / 2 + view.y - h / 2;

  function render() {
    const canvas = document.createElement("canvas");
    canvas.width = OUT;
    canvas.height = OUT;
    const k = OUT / FRAME;
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, left * k, top * k, w * k, h * k);
    return canvas;
  }

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    setView((v) => clamp({ ...v, x: v.x + dx, y: v.y + dy }));
  };
  const onPointerUp = () => {
    drag.current = null;
  };
  const onWheel = (e: WheelEvent<HTMLDivElement>) => zoomTo(view.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08));
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 24 : 6;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    if (moves[e.key]) {
      e.preventDefault();
      update({ x: view.x + moves[e.key][0], y: view.y + moves[e.key][1] });
    } else if (e.key === "+" || e.key === "=") zoomTo(view.zoom * 1.1);
    else if (e.key === "-") zoomTo(view.zoom / 1.1);
  };

  return (
    <dialog
      ref={dialog}
      aria-labelledby="logo-editor-title"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      className="m-auto w-full max-w-sm rounded-dialog border border-line bg-surface p-0 shadow-[0_24px_60px_rgba(0,0,0,.18)] backdrop:bg-black/30 max-sm:mb-0 max-sm:max-w-none max-sm:rounded-b-none"
    >
      <h2 id="logo-editor-title" className="border-b border-line px-6 py-4 text-[18px] font-semibold">
        {t("editTitle")}
      </h2>
      <div className="flex flex-col items-center gap-4 px-6 py-5">
        <div
          dir="ltr"
          role="img"
          tabIndex={0}
          aria-label={t("dragHint")}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onWheel={onWheel}
          onKeyDown={onKeyDown}
          style={{
            width: FRAME,
            height: FRAME,
            backgroundImage:
              "repeating-conic-gradient(var(--color-surface-2) 0 25%, var(--color-surface) 0 50%)",
            backgroundSize: "16px 16px",
          }}
          className="relative cursor-grab touch-none select-none overflow-hidden rounded-control border border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand active:cursor-grabbing"
        >
          <canvas
            aria-hidden
            ref={preview}
            style={{ width: w, height: h, transform: `translate(${left}px, ${top}px)` }}
            className="pointer-events-none absolute start-0 top-0 max-w-none"
          />
        </div>
        <p className="text-center text-[13px] text-muted">{t("dragHint")}</p>
        <label className="flex w-full items-center gap-3">
          <span className="text-[14px] font-medium">{t("zoom")}</span>
          <input
            type="range"
            min={1}
            max={MAX_ZOOM}
            step={0.01}
            value={view.zoom}
            onChange={(e) => zoomTo(Number(e.target.value))}
            className="flex-1 accent-[var(--color-brand)]"
          />
        </label>
      </div>
      <div className="flex justify-end gap-2 border-t border-line px-6 py-4">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-button px-4 py-2 font-medium text-ink-2 hover:bg-surface-2"
        >
          {t("cancel")}
        </button>
        <button
          type="button"
          onClick={() => onDone(render())}
          className="rounded-button bg-brand px-4 py-2 font-medium text-white hover:bg-brand-hover"
        >
          {t("use")}
        </button>
      </div>
    </dialog>
  );
}
