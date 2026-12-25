"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { motion, useReducedMotion } from "motion/react";
import { Snowflake, Sparkles } from "lucide-react";

type HolidayModeValue = {
  enabled: boolean;
  toggle: () => void;
};

const HolidayModeContext = createContext<HolidayModeValue | null>(null);

function subscribeHolidayMode(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-holiday"],
  });
  return () => observer.disconnect();
}

function getHolidayModeSnapshot() {
  return document.documentElement.dataset.holiday === "true";
}

function getServerHolidayModeSnapshot() {
  return false;
}

export function HolidayModeProvider({ children }: { children: ReactNode }) {
  const enabled = useSyncExternalStore(
    subscribeHolidayMode,
    getHolidayModeSnapshot,
    getServerHolidayModeSnapshot,
  );

  const toggle = useCallback(() => {
    const root = document.documentElement;
    const next = root.dataset.holiday !== "true";
    root.dataset.holiday = String(next);
    try {
      localStorage.setItem("sluice:holiday", String(next));
    } catch (error) {
      console.error("Could not save the holiday mode preference.", error);
    }
  }, []);

  const value = useMemo(() => ({ enabled, toggle }), [enabled, toggle]);
  return (
    <HolidayModeContext.Provider value={value}>
      {children}
    </HolidayModeContext.Provider>
  );
}

export function useHolidayMode() {
  const value = useContext(HolidayModeContext);
  if (!value) {
    throw new Error("useHolidayMode must be used within HolidayModeProvider.");
  }
  return value;
}

export function HolidayToggle() {
  const { enabled, toggle } = useHolidayMode();
  const reduce = useReducedMotion();
  const Icon = enabled ? Sparkles : Snowflake;

  return (
    <motion.button
      type="button"
      className="holidayToggle"
      aria-label="Toggle Holiday Mode"
      aria-pressed={enabled}
      title={enabled ? "Turn Holiday Mode off" : "Turn Holiday Mode on"}
      onClick={toggle}
      whileHover={reduce ? undefined : { y: -1 }}
      whileTap={reduce ? undefined : { scale: 0.92 }}
      transition={{ type: "spring", stiffness: 420, damping: 23, mass: 0.65 }}
    >
      <Icon size={17} aria-hidden="true" />
    </motion.button>
  );
}
