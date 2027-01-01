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
        <ExampleLabel>Audit trail · Replay</ExampleLabel>
        <button onClick={() => dispatch({ type: "reset" })}>
          <RotateCcw size={16} /> Reset
        </button>
      </div>
      <div className="idStrip">
        Original delivery ID <code>{deliveries[1].id}</code>
      </div>
      <ol aria-live="polite" aria-label="Example attempt history">
        <li>
          <span>Attempt 01</span>
          <code>HTTP 503</code>{" "}
          <small>{deliveries[1].attempts[0].duration} ms</small>
          <span className="demoOutcome" data-tone="red">
            Failed
          </span>
        </li>
        <li className="restored">
          <p>Receiver restored · {done || sending ? "Owner replay requested" : "Ready for owner replay"}</p>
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
              <code>HTTP 204</code> <small>{deliveries[1].duration} ms</small>
              <Outcome item={deliveries[1]} />
            </>
          ) : (
            <p>
              {sending
                ? "Sending the signed request…"
                : "Waiting for your replay. Only /audit will receive it."}
            </p>
          )}
        </motion.li>
      </ol>
      <div className="retryBottom">
        <button
          className="btn primary"
          onClick={() => {
            if (!sending && !done) dispatch({ type: "replay" });
          }}
          aria-disabled={sending || done}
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
            ? "Same ID. No other delivery changed."
            : "Simulation only. No request is sent."}
        </small>
      </div>
    </div>
  );
}
