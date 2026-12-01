"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { placeCard } from "./place-card";

const OPEN_DELAY_MS = 300;
const CLOSE_DELAY_MS = 120;
const GAP = 8;
const MARGIN = 8;

/**
 * An information card for whatever you point at: hover (after a short delay), keyboard focus, and, where
 * `tap` is set, a tap on touch screens. It adds detail; nothing essential lives only in the card.
 * The card is a portal at the page level, so scrolling or `overflow: hidden` containers never clip it;
 * it flips above when there's no room below and stays inside the viewport. Escape and scrolling close it.
 *
 * The wrapper uses `display: contents`: it adds no box, so the layout of the child stays exactly as it was.
 */
export function HoverCard({
  content,
  children,
  tap = false,
  disabled = false,
  suppressed = false,
}: {
  content: ReactNode;
  children: ReactNode;
  /** Open on tap for touch pointers. Leave off when a tap already does something (a link, a button). */
  tap?: boolean;
  disabled?: boolean;
  /** Hide the card while something else (a window opened from the same trigger) is on screen. */
  suppressed?: boolean;
}) {
  const id = useId();
  const wrapper = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  const clear = () => clearTimeout(timer.current);
  const openSoon = useCallback((delay: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(true), delay);
  }, []);
  const closeSoon = useCallback((delay: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(false), delay);
  }, []);

  const anchor = () => wrapper.current?.firstElementChild as HTMLElement | null;

  // Place the card once it is rendered and measurable.
  useLayoutEffect(() => {
    const trigger = anchor();
    const el = card.current;
    if (!open || !trigger || !el) return;
    const t = trigger.getBoundingClientRect();
    setPos(
      placeCard(
        { top: t.top, left: t.left, width: t.width, height: t.height },
        { width: el.offsetWidth, height: el.offsetHeight },
        { width: window.innerWidth, height: window.innerHeight },
        GAP,
        MARGIN,
      ),
    );
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    // A tap or click anywhere else dismisses it (needed on touch, where there is no "mouse leave").
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!card.current?.contains(target) && !wrapper.current?.contains(target)) close();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  useEffect(() => () => clearTimeout(timer.current), []);

  if (disabled) return <>{children}</>;

  return (
    <>
      <div
        ref={wrapper}
        className="contents"
        aria-describedby={open ? id : undefined}
        onPointerEnter={(e) => e.pointerType === "mouse" && openSoon(OPEN_DELAY_MS)}
        onPointerLeave={(e) => e.pointerType === "mouse" && closeSoon(CLOSE_DELAY_MS)}
        onFocus={(e) => {
          // Keyboard focus only: a mouse click or tap also focuses, and must not pop the card up.
          if (!(e.target as HTMLElement).matches(":focus-visible")) return;
          clear();
          setOpen(true);
        }}
        onBlur={() => closeSoon(CLOSE_DELAY_MS)}
        onClick={() => {
          // Touch screens have no hover: a tap opens (and a second tap closes) the card.
          if (tap && window.matchMedia("(hover: none)").matches) setOpen((o) => !o);
        }}
      >
        {children}
      </div>
      {open &&
        !suppressed &&
        createPortal(
          <div
            ref={card}
            id={id}
            role="tooltip"
            onPointerEnter={clear}
            onPointerLeave={() => closeSoon(CLOSE_DELAY_MS)}
            style={{ top: pos?.top ?? 0, left: pos?.left ?? 0, visibility: pos ? "visible" : "hidden" }}
            className="fixed z-50 w-[min(20rem,calc(100vw-16px))] rounded-card border border-line bg-surface p-4 text-start shadow-[0_12px_32px_rgba(0,0,0,.14)]"
          >
            {content}
          </div>,
          document.body,
        )}
    </>
  );
}
