"use client";
import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  Braces,
  Webhook,
  Fingerprint,
  Server,
  NotebookTabs,
} from "lucide-react";
const outcomes = [
  {
    label: "Success",
    response: "204 No Content",
    state: "Delivered",
    note: "The receiver acknowledged the webhook. This delivery needs no further action.",
  },
  {
    label: "Failed response",
    response: "503 Unavailable",
    state: "Failed",
    note: "Check receiver health. Once it recovers, an owner can replay this delivery.",
  },
  {
    label: "Timeout",
    response: "No response",
    state: "Unknown",
    note: "The receiver might have committed the change. Reconcile its inbox by webhook ID before replaying.",
  },
];
export function Trace() {
  const [index, set] = useState(0);
  const reduce = useReducedMotion();
  const item = outcomes[index];
  const steps = [
    { name: "Customer app", detail: "document.completed", icon: Braces },
    { name: "Sluice", detail: "201 Accepted", icon: Webhook },
    { name: "Signed webhook", detail: "HMAC-SHA256", icon: Fingerprint },
    { name: "Destination", detail: item.response, icon: Server },
    { name: "Attempt 01", detail: item.state, icon: NotebookTabs },
  ];
  return (
    <div className="traceBox">
      <div className="flex flex-wrap justify-between items-center gap-4">
        <span className="eyebrow">Illustrative example</span>
        <div role="group" aria-label="Simulate outcome" className="outcomes">
          {outcomes.map((s, i) => (
            <button key={i} aria-pressed={index === i} onClick={() => set(i)}>
              {s.label}
            </button>
          ))}
        </div>
      </div>
      <ol key={index}>
        {steps.map(({ name, detail, icon: Icon }, i) => (
          <motion.li
            key={name}
            initial={false}
            animate={reduce ? {} : { y: [0, -5, 0] }}
            transition={{ delay: i * 0.09, duration: 0.32 }}
          >
            <span>
              <Icon size={24} />
            </span>
            <strong>{name}</strong>
            <code>{detail}</code>
          </motion.li>
        ))}
      </ol>
      <div className="traceNote" aria-live="polite">
        <strong
          style={{ color: ["var(--ok)", "var(--bad)", "var(--warn)"][index] }}
        >
          {item.state}
        </strong>{" "}
        {item.note}
      </div>
    </div>
  );
}
