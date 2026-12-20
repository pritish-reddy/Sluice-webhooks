"use client";

import { useEffect, useRef } from "react";
import { mountFlow } from "./flow.mjs";

export default function SluiceFlow({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) return mountFlow(ref.current);
  }, []);
  return <canvas className={className} aria-hidden="true" ref={ref} />;
}
