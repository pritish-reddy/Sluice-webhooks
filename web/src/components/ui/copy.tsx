"use client";
import { Check, Copy } from "lucide-react";
import { useState, useEffect } from "react";
export function CopyButton({
  value,
  label = "Copy",
  compact = false,
}: {
  value: string;
  label?: string;
  compact?: boolean;
}) {
  const [state, set] = useState("");
  useEffect(() => {
    if (state) {
      const timer = setTimeout(() => set(""), 1800);
      return () => clearTimeout(timer);
    }
  }, [state]);
  return (
    <button
      type="button"
      className="iconBtn"
      aria-label={state || label}
      title={state || label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          set("Copied");
        } catch {
          set("Select and copy manually");
        }
      }}
    >
      {state === "Copied" ? <Check size={15} /> : <Copy size={15} />}
      <span aria-live="polite" className={compact && !state ? "sr-only" : ""}>
        {state || label}
      </span>
    </button>
  );
}
