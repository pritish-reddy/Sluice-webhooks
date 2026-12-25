"use client";
import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { RotateCcw, RefreshCw, LoaderCircle } from "lucide-react";
import { deliveries, ExampleLabel, Outcome } from "./examples";
import { useHolidayMode } from "./holiday-mode";
import { HolidayActionBurst } from "./holiday-ui";

export function Replay() {
  const [phase, change] = useState<"ready" | "sending" | "complete">("ready");
  const reduce = useReducedMotion();
  const { enabled: holiday } = useHolidayMode();
  const sending = phase === "sending",
    done = phase === "complete";
  useEffect(() => {
    if (!sending) return;
    const timer = window.setTimeout(
      () => change("complete"),
      reduce ? 400 : 1300,
    );
    return () => window.clearTimeout(timer);
  }, [sending, reduce]);
  return (
    <motion.div
      className="retryDemo"
      initial={holiday && !reduce ? { opacity: 0.84, y: 12 } : false}
      whileInView={
        holiday && !reduce
          ? {
              opacity: 1,
              y: 0,
              boxShadow: "0 0 24px var(--holiday-glow)",
            }
          : undefined
      }
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.5, ease: "easeOut" }}
    >
      <div className="retryTop">
        <ExampleLabel>Manual replay demo</ExampleLabel>
        <button disabled={phase === "ready"} onClick={() => change("ready")}>
          <RotateCcw size={16} /> Reset
        </button>
      </div>
      <div className="idStrip">
        Delivery ID <code>{deliveries[1].id}</code>
      </div>
      <ol aria-live="polite" aria-label="Example attempt history">
        <li>
          <span>Attempt 01</span>
          <code>HTTP 503</code>
          <Outcome item={deliveries[1]} />
        </li>
        <motion.li
          className={done ? "resolved" : ""}
          initial={false}
          animate={{ y: done && !reduce ? [10, 0] : 0 }}
          transition={{ duration: 0.35 }}
        >
          {done ? (
            <>
              <span>Attempt 02</span>
              <code>HTTP 204</code>
              <Outcome item={deliveries[0]} />
            </>
          ) : (
            <p>
              {sending
                ? "Sending the signed request…"
                : "Receiver restored. Ready for an owner replay."}
            </p>
          )}
        </motion.li>
      </ol>
      <div className="retryBottom">
        <HolidayActionBurst>
          <button
            className="btn primary"
            onClick={() => change("sending")}
            disabled={sending || done}
          >
            {sending ? (
              <LoaderCircle className="motion-safe:animate-spin" size={17} />
            ) : (
              <RefreshCw size={17} />
            )}
            {done
              ? "Replay complete"
              : sending
                ? "Replaying…"
                : "Replay delivery"}
          </button>
        </HolidayActionBurst>
        <small>
          {done
            ? "Same delivery ID, new attempt."
            : "Simulation only. No request is sent."}
        </small>
      </div>
    </motion.div>
  );
}
