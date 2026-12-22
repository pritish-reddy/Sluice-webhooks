"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Moon, Sun } from "lucide-react";

type Theme = "light" | "dark";
type ThemeContextValue = {
  theme: Theme;
  ready: boolean;
  toggle: () => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

function subscribeTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  return () => observer.disconnect();
}

function getThemeSnapshot(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function getServerThemeSnapshot(): Theme {
  return "light";
}

function subscribeReady() {
  return () => {};
}

function getReadySnapshot() {
  return true;
}

function getServerReadySnapshot() {
  return false;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const theme = useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    getServerThemeSnapshot,
  );
  const ready = useSyncExternalStore(
    subscribeReady,
    getReadySnapshot,
    getServerReadySnapshot,
  );
  const stopFollowingSystem = useRef<(() => void) | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    let stored: string | null;
    try {
      stored = localStorage.getItem("sluice:theme");
    } catch (error) {
      console.error("Could not read the saved theme preference.", error);
      stored = null;
    }

    if (stored === "dark" || stored === "light") return;
    const updateSystemTheme = () => {
      const next = media.matches ? "dark" : "light";
      root.dataset.theme = next;
    };
    media.addEventListener("change", updateSystemTheme);
    const stop = () => media.removeEventListener("change", updateSystemTheme);
    stopFollowingSystem.current = stop;
    return () => {
      stop();
      stopFollowingSystem.current = null;
    };
  }, []);

  const toggle = useCallback(() => {
    const root = document.documentElement;
    const next = root.dataset.theme === "dark" ? "light" : "dark";
    stopFollowingSystem.current?.();
    stopFollowingSystem.current = null;
    root.dataset.theme = next;
    try {
      localStorage.setItem("sluice:theme", next);
    } catch (error) {
      console.error("Could not save the theme preference.", error);
    }
  }, []);

  const value = useMemo(() => ({ theme, ready, toggle }), [theme, ready, toggle]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("useTheme must be used within ThemeProvider.");
  return value;
}

export function ThemeToggle({
  compact = false,
  className = "",
}: {
  compact?: boolean;
  className?: string;
}) {
  const { theme, ready, toggle } = useTheme();
  const reduce = useReducedMotion();
  const classes = ["themeToggle", compact && "themeToggleCompact", className]
    .filter(Boolean)
    .join(" ");
  const Icon = theme === "dark" ? Sun : Moon;

  return (
    <motion.button
      type="button"
      className={classes}
      aria-label="Toggle theme"
      aria-pressed={ready && theme === "dark"}
      title={
        ready
          ? `Switch to ${theme === "dark" ? "light" : "dark"} theme`
          : "Toggle theme"
      }
      onClick={toggle}
      whileHover={reduce ? undefined : { y: -1 }}
      whileTap={reduce ? undefined : { scale: 0.92, rotateX: 9 }}
      transition={{ type: "spring", stiffness: 420, damping: 23, mass: 0.65 }}
    >
      <AnimatePresence mode="wait" initial={false}>
        {ready && (
          <motion.span
            key={theme}
            className="themeToggleIcon"
            initial={{
              opacity: 0,
              scale: 0.55,
              rotate: theme === "dark" ? -80 : 80,
              rotateX: 55,
            }}
            animate={{ opacity: 1, scale: 1, rotate: 0, rotateX: 0 }}
            exit={{
              opacity: 0,
              scale: 0.55,
              rotate: theme === "dark" ? 80 : -80,
              rotateX: -55,
            }}
            transition={
              reduce
                ? { duration: 0 }
                : { type: "spring", stiffness: 390, damping: 22, mass: 0.7 }
            }
          >
            <Icon size={18} aria-hidden="true" />
          </motion.span>
        )}
      </AnimatePresence>
    </motion.button>
  );
}
