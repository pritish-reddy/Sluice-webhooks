"use client";
import { useRef } from "react";
import {
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from "motion/react";

export function ClosingArt() {
  const target = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target,
    offset: ["start end", "end start"],
  });
  const y = useTransform(scrollYProgress, [0, 1], [24, -24]);
  return (
    <div ref={target} className="closingArt" aria-hidden>
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 1440 360"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="close-ink">
            <stop stopColor="#29abff" />
            <stop offset="0.38" stopColor="#29abff" stopOpacity="0" />
            <stop offset="0.62" stopColor="#5048fa" stopOpacity="0" />
            <stop offset="1" stopColor="#5048fa" />
          </linearGradient>
        </defs>
        <motion.g
          style={{ y: reduce ? 0 : y }}
          fill="none"
          stroke="url(#close-ink)"
          strokeOpacity=".42"
        >
          {Array.from({ length: 54 }, (_, i) => (
            <path
              key={i}
              d={`M-100 ${185 + i * 5} C190 ${500 - i * 7} 215 ${60 + i * 7} 580 380 S1250 ${450 - i * 8} 1540 ${-90 + 6 * i}`}
            />
          ))}
        </motion.g>
      </svg>
    </div>
  );
}
