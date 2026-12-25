"use client";

import dynamic from "next/dynamic";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useHolidayMode } from "./holiday-mode";

const HolidayCanvas = dynamic(() => import("./holiday-canvas"), {
  ssr: false,
});

export function HolidayScene() {
  const { enabled } = useHolidayMode();
  const reducedMotion = Boolean(useReducedMotion());

  return (
    <AnimatePresence>
      {enabled && (
        <motion.div
          key="holiday-scene"
          className="holidayScene"
          aria-hidden="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reducedMotion ? 0 : 0.4, ease: "easeOut" }}
        >
          <HolidayCanvas reducedMotion={reducedMotion} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
