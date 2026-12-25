"use client";

import dynamic from "next/dynamic";
import { Component, useSyncExternalStore, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useHolidayMode } from "./holiday-mode";

const HolidayCanvas = dynamic(() => import("./holiday-canvas"), {
  ssr: false,
});

function subscribeTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  return () => observer.disconnect();
}

function getIsDark() {
  return document.documentElement.dataset.theme === "dark";
}

function getServerIsDark() {
  return true;
}

class SceneErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    // Graceful silent fallback when WebGL is unavailable.
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function HolidayScene() {
  const { enabled } = useHolidayMode();
  const reducedMotion = Boolean(useReducedMotion());
  const isDark = useSyncExternalStore(
    subscribeTheme,
    getIsDark,
    getServerIsDark,
  );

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
          transition={{ duration: reducedMotion ? 0 : 0.45, ease: "easeOut" }}
        >
          <SceneErrorBoundary>
            <HolidayCanvas reducedMotion={reducedMotion} isDark={isDark} />
          </SceneErrorBoundary>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
