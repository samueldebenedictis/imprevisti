"use client";

import { type ReactNode, useLayoutEffect, useRef, useState } from "react";

type FitToScreenProps = {
  children: ReactNode;
  /** Ingrandimento massimo oltre la dimensione naturale (schermi grandi). */
  maxScale?: number;
  /** Margine lasciato sotto il tabellone, in px. */
  bottomGap?: number;
};

// Larghezza disponibile nel contenitore: quella del genitore meno padding,
// gli altri elementi in flusso e i gap (overlay fixed/absolute esclusi).
function availableWidth(outer: HTMLElement): number {
  const parent = outer.parentElement;
  if (!parent) return outer.clientWidth;
  const style = getComputedStyle(parent);
  let width =
    parent.clientWidth -
    Number.parseFloat(style.paddingLeft) -
    Number.parseFloat(style.paddingRight);
  const gap = Number.parseFloat(style.columnGap) || 0;
  let inFlow = 0;
  for (const child of Array.from(parent.children)) {
    const position = getComputedStyle(child).position;
    if (position === "fixed" || position === "absolute") continue;
    inFlow++;
    if (child !== outer) width -= (child as HTMLElement).offsetWidth;
  }
  return width - gap * Math.max(0, inFlow - 1);
}

// Scala il contenuto (il tabellone, pedine comprese) perché stia per intero
// nello spazio visibile: larghezza lasciata libera nella riga che lo contiene
// e altezza della finestra sotto la sua posizione. Si ricalcola a ogni
// ridimensionamento. Il resto dell'interfaccia scala già col font radice
// (globals.css). Niente elementi position: fixed nel contenuto: il
// transform li ancorerebbe al blocco scalato invece che alla finestra.
export default function FitToScreen({
  children,
  maxScale = 1.5,
  bottomGap = 16,
}: FitToScreenProps) {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<{
    scale: number;
    width: number;
    height: number;
  } | null>(null);

  useLayoutEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;

    const update = () => {
      // offsetWidth/offsetHeight ignorano il transform: dimensione naturale
      const naturalW = inner.offsetWidth;
      const naturalH = inner.offsetHeight;
      if (!naturalW || !naturalH) return;

      const availW = availableWidth(outer);
      const top = outer.getBoundingClientRect().top + window.scrollY;
      const availH = window.innerHeight - top - bottomGap;

      const scale = Math.max(
        0.1,
        Math.min(maxScale, availW / naturalW, availH / naturalH),
      );
      setFit((prev) =>
        prev &&
        Math.abs(prev.scale - scale) < 0.001 &&
        prev.width === naturalW &&
        prev.height === naturalH
          ? prev
          : { scale, width: naturalW, height: naturalH },
      );
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(inner);
    const parent = outer.parentElement;
    if (parent) {
      observer.observe(parent);
      for (const sibling of Array.from(parent.children)) {
        if (sibling !== outer) observer.observe(sibling);
      }
    }
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [maxScale, bottomGap]);

  const scale = fit?.scale ?? 1;

  return (
    <div
      ref={outerRef}
      className="flex-shrink-0"
      style={
        fit
          ? { width: fit.width * scale, height: fit.height * scale }
          : { width: 0, height: 0, visibility: "hidden" }
      }
    >
      <div
        ref={innerRef}
        className="w-max origin-top-left"
        style={{ transform: `scale(${scale})` }}
      >
        {children}
      </div>
    </div>
  );
}
