"use client";
import { useEffect, useRef } from "react";
import { useSimulation } from "./examples";
import { initial } from "./simulation";
import { mountFlow } from "./flow.mjs";

export default function SluiceFlow({ className }: { className: string }) {
  const { eventId } = useSimulation();
  const pulse = useRef<number | null>(null);
  useEffect(() => {
    pulse.current = eventId === initial.eventId ? null : performance.now();
  }, [eventId]);
  const ref = useRef<HTMLCanvasElement>(null);
  const mark = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = mark.current!,
      flow = ref.current!,
      hero = flow.closest("section")!;
    const pointer = { x: 0, y: 0 };
    const unmount = mountFlow(flow, pointer, pulse);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let renderer: ReturnType<typeof import("./mark").mountMark>;
    let active = false,
      lost = false,
      stopped = false,
      loading = false;
    let x = 0,
      y = 0,
      frame = 0;
    function paint() {
      cancelAnimationFrame(frame);
      if (!active || document.hidden || lost || reduced.matches || !renderer)
        return;
      pointer.x += (x - pointer.x) * 0.12;
      pointer.y += (y - pointer.y) * 0.12;
      renderer.draw(pointer.x, pointer.y);
      canvas.dataset.ready = "true";
      if (Math.abs(x - pointer.x) + Math.abs(y - pointer.y) > 0.002)
        frame = requestAnimationFrame(paint);
    }
    function sync() {
      if (reduced.matches || lost) delete canvas.dataset.ready;
      if (!active || document.hidden || lost || reduced.matches) return;
      if (renderer) return paint();
      if (loading) return;
      loading = true;
      import("./mark")
        .then(({ mountMark }) => {
          if (!stopped && !lost && !reduced.matches)
            renderer = mountMark(canvas);
          paint();
        })
        .catch(() => {
          delete canvas.dataset.ready;
        })
        .finally(() => {
          loading = false;
        });
    }
    function move(e: PointerEvent) {
      if (e.pointerType !== "mouse" || reduced.matches) return;
      const box = hero.getBoundingClientRect();
      x = ((e.clientX - box.left) * 2) / box.width - 1;
      y = ((e.clientY - box.top) * 2) / box.height - 1;
      paint();
    }
    function leave() {
      x = y = 0;
      paint();
    }
    function fallback() {
      lost = true;
      sync();
    }
    const io = new IntersectionObserver(([entry]) => {
      active = entry.isIntersecting;
      sync();
    });
    const ro = new ResizeObserver(sync);
    const mo = new MutationObserver(sync);
    io.observe(canvas);
    ro.observe(canvas);
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    document.addEventListener("visibilitychange", sync);
    reduced.addEventListener("change", sync);
    canvas.addEventListener("webglcontextlost", fallback);
    hero.addEventListener("pointermove", move);
    hero.addEventListener("pointerleave", leave);
    return () => {
      stopped = true;
      active = false;
      unmount();
      cancelAnimationFrame(frame);
      renderer?.dispose();
      io.disconnect();
      ro.disconnect();
      mo.disconnect();
      document.removeEventListener("visibilitychange", sync);
      reduced.removeEventListener("change", sync);
      canvas.removeEventListener("webglcontextlost", fallback);
      hero.removeEventListener("pointermove", move);
      hero.removeEventListener("pointerleave", leave);
    };
  }, []);
  return (
    <div className="heroArt" aria-hidden>
      <canvas className={className} ref={ref} />
      <div className="heroMark">
        <canvas ref={mark} />
      </div>
    </div>
  );
}
