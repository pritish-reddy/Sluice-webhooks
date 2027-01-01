"use client";

import { motion, useReducedMotion } from "motion/react";
import { RotateCcw, RefreshCw, LoaderCircle } from "lucide-react";
import { useSimulation, ExampleLabel, Outcome } from "./examples";

export function Replay() {
  const { pending: sending, dispatch, deliveries } = useSimulation();
  const done = deliveries[1].attempts.length > 1;
  const reduce = useReducedMotion();
  return (
    <div className="retryDemo">
      <div className="retryTop">
        <ExampleLabel>Manual replay demo</ExampleLabel>
        <button onClick={() => dispatch({ type: "reset" })}>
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
          <span className="demoOutcome" data-tone="red">
            Failed
          </span>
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
              <Outcome item={deliveries[1]} />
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
        <button
          className="btn primary"
          onClick={() => dispatch({ type: "replay" })}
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
        <small>
          {done
            ? "Same delivery ID, new attempt."
            : "Simulation only. No request is sent."}
        </small>
      </div>
    </div>
  );
}
