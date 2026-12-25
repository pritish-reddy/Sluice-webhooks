"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Snowflake, Sparkles } from "lucide-react";
import { useHolidayMode } from "./holiday-mode";

const BULB_COUNT = 16;
const BULB_COLORS = [
  { fill: "#ffd37a", glow: "rgba(255, 211, 122, 0.85)" },
  { fill: "#7be8ff", glow: "rgba(123, 232, 255, 0.82)" },
  { fill: "#ff6b81", glow: "rgba(255, 107, 129, 0.8)" },
  { fill: "#6effc0", glow: "rgba(110, 255, 192, 0.8)" },
];

export function HolidayStringLights() {
  const { enabled } = useHolidayMode();
  const reducedMotion = Boolean(useReducedMotion());
  const [hovered, setHovered] = useState<number | null>(null);

  if (!enabled) return null;

  const bulbs = Array.from({ length: BULB_COUNT }, (_, i) => {
    const t = (i + 0.5) / BULB_COUNT;
    const x = 4 + t * 92; // percentage inside nav width
    // Gentle double-scallop catenary drape along bottom edge
    const scallop = Math.sin(((i % 8) + 0.5) / 8 * Math.PI);
    const y = 3 + scallop * 9;
    const palette = BULB_COLORS[i % BULB_COLORS.length];
    return { i, x, y, palette, delay: (i * 0.27) % 2.4 };
  });

  // Build SVG wire path in 0..1000 x 0..22 viewBox
  const wirePoints = Array.from({ length: 49 }, (_, step) => {
    const u = step / 48;
    const x = 20 + u * 960;
    const seg = (u * 2) % 1;
    const y = 1 + Math.sin(seg * Math.PI) * 10;
    return `${step === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");

  return (
    <div className="holidayLights" aria-hidden="true">
      <svg
        className="holidayWire"
        viewBox="0 0 1000 22"
        preserveAspectRatio="none"
      >
        <path d={wirePoints} />
      </svg>
      <div className="holidayBulbs">
        {bulbs.map(({ i, x, y, palette, delay }) => {
          const isLit = hovered === i;
          return (
            <motion.span
              key={i}
              className="holidayBulb"
              style={
                {
                  left: `${x}%`,
                  top: `${y}px`,
                  "--bulb-color": palette.fill,
                  "--bulb-glow": palette.glow,
                } as React.CSSProperties
              }
              onPointerEnter={() => setHovered(i)}
              onPointerLeave={() => setHovered((cur) => (cur === i ? null : cur))}
              animate={
                reducedMotion
                  ? undefined
                  : isLit
                    ? { scale: 1.55, y: 2, rotate: [0, -14, 10, 0] }
                    : {
                        opacity: [0.76, 1, 0.82],
                        rotate: [-3, 3, -3],
                      }
              }
              transition={
                isLit
                  ? { type: "spring", stiffness: 460, damping: 16 }
                  : {
                      duration: 2.8 + (i % 3) * 0.55,
                      repeat: Infinity,
                      ease: "easeInOut",
                      delay,
                    }
              }
            >
              <i className="holidayBulbCap" />
              <i className="holidayBulbGlass" />
            </motion.span>
          );
        })}
      </div>
    </div>
  );
}

type BurstParticle = {
  id: number;
  dx: number;
  dy: number;
  rot: number;
  scale: number;
  kind: "snow" | "spark";
  color: string;
};

const BURST_COLORS = ["#b8f2ff", "#ffd884", "#8effd2", "#ffffff"];

export function HolidayActionBurst({
  children,
  className = "",
  snowCap = true,
}: {
  children: ReactNode;
  className?: string;
  snowCap?: boolean;
}) {
  const { enabled } = useHolidayMode();
  const reducedMotion = Boolean(useReducedMotion());
  const [particles, setParticles] = useState<BurstParticle[]>([]);
  const seq = useRef(0);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    const active = timers.current;
    return () => {
      for (const id of active) window.clearTimeout(id);
    };
  }, []);

  const emitBurst = useCallback(
    (count: number) => {
      if (!enabled || reducedMotion) return;
      const batch: BurstParticle[] = Array.from({ length: count }, (_, idx) => {
        const angle = (Math.PI * 2 * idx) / count + (Math.random() - 0.5) * 0.45;
        const dist = 26 + Math.random() * 34;
        return {
          id: ++seq.current,
          dx: Math.cos(angle) * dist,
          dy: Math.sin(angle) * dist - 14,
          rot: (Math.random() - 0.5) * 180,
          scale: 0.72 + Math.random() * 0.55,
          kind: idx % 2 === 0 ? "snow" : "spark",
          color: BURST_COLORS[idx % BURST_COLORS.length],
        };
      });
      setParticles((prev) => [...prev.slice(-14), ...batch]);
      const timer = window.setTimeout(() => {
        const ids = new Set(batch.map((p) => p.id));
        setParticles((prev) => prev.filter((p) => !ids.has(p.id)));
      }, 680);
      timers.current.push(timer);
    },
    [enabled, reducedMotion],
  );

  if (!enabled) {
    return <>{children}</>;
  }

  return (
    <span
      className={`holidayActionWrap ${snowCap ? "hasSnowCap" : ""} ${className}`}
      onPointerEnter={() => emitBurst(6)}
      onClick={() => emitBurst(10)}
    >
      {snowCap && <span className="snowCapTrim" aria-hidden="true" />}
      {children}
      <span className="snowBurstLayer" aria-hidden="true">
        <AnimatePresence>
          {particles.map((p) => {
            const Icon = p.kind === "snow" ? Snowflake : Sparkles;
            return (
              <motion.span
                key={p.id}
                className="snowBurstParticle"
                style={{ color: p.color }}
                initial={{ opacity: 0.95, x: 0, y: 0, scale: 0.35, rotate: 0 }}
                animate={{
                  opacity: 0,
                  x: p.dx,
                  y: p.dy,
                  scale: p.scale,
                  rotate: p.rot,
                }}
                exit={{ opacity: 0 }}
                transition={{
                  type: "spring",
                  stiffness: 220,
                  damping: 20,
                  mass: 0.6,
                }}
              >
                <Icon size={13} strokeWidth={2.2} />
              </motion.span>
            );
          })}
        </AnimatePresence>
      </span>
    </span>
  );
}
