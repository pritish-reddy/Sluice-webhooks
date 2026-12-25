"use client";
import { useState } from "react";
import {
  Boxes,
  ChevronRight,
  KeyRound,
  LayoutDashboard,
  Radio,
  Send,
  Webhook,
  LockKeyhole,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useHolidayMode } from "./holiday-mode";
import { BrandMark } from "../ui/brand";
import {
  deliveries,
  Outcome,
  eventId,
  ExampleLabel,
  type Delivery,
} from "./examples";
import "./showcase.css";

function Sidebar() {
  return (
    <div className="previewRail" aria-hidden="true">
      <BrandMark />
      <b>SignFlow</b>
      <span>
        <LayoutDashboard />
        Overview
      </span>
      <span>
        <Boxes />
        Applications
      </span>
      <span>
        <Webhook />
        Endpoints
      </span>
      <span>
        <Radio />
        Events
      </span>
      <span className="railCurrent">
        <Send />
        Deliveries
      </span>
      <span>
        <KeyRound />
        API keys
      </span>
    </div>
  );
}
function Receipt({ item }: { item: Delivery }) {
  return (
    <div className="receipt">
      <div className="receiptLine">
        <strong>Attempt 01</strong>
        <code title={item.id}>{item.id.slice(0, 8)}…</code>
        <Outcome item={item} />
      </div>
      <div className="miniTimeline">
        <span>Signed</span>
        <span>POST {item.path}</span>
        <span>{item.http ? "HTTP " + item.http : "Timed out"}</span>
      </div>
    </div>
  );
}
function Readout({ item }: { item: Delivery }) {
  return (
    <div
      className="readouts"
      aria-live="polite"
      aria-atomic="true"
      data-tone={item.tone}
    >
      <div>
        <h3>HTTP response</h3>
        <strong key={item.id} className={item.http ? "" : "longValue"}>
          {item.http ?? "Timeout"}
        </strong>
        <span className="statusText">
          {item.http === 503
            ? "Service Unavailable"
            : item.http === 204
              ? "No Content"
              : "No response observed"}
        </span>
        <p>
          {item.http === 503
            ? "The receiver is unavailable. Check its health before an owner replays this delivery."
            : item.result}
        </p>
      </div>
      <div>
        <h3>Attempt duration</h3>
        <strong key={item.id}>
          {item.duration.toLocaleString("en-US")} <small>ms</small>
        </strong>
        <div className="durationTrack" aria-hidden="true">
          <span style={{ width: (item.duration / 5000) * 100 + "%" }} />
        </div>
        <p>
          {item.timing} <span className="limitNote">Example limit · 5 s</span>
        </p>
      </div>
    </div>
  );
}
export function Showcase() {
  const [current, select] = useState(1);
  const item = deliveries[current];
  const reduced = useReducedMotion();
  const { enabled: holiday } = useHolidayMode();
  return (
    <div className="showcase">
      <motion.div
        className="consoleBackdrop"
        initial={holiday && !reduced ? { opacity: 0.82, y: 14 } : false}
        whileInView={
          holiday && !reduced
            ? {
                opacity: 1,
                y: 0,
                boxShadow: "0 0 28px var(--holiday-glow)",
              }
            : undefined
        }
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.55, ease: "easeOut" }}
      >
        <div className="browserFrame">
          <div className="chromeBar">
            <span aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <LockKeyhole size={13} /> SignFlow / Deliveries
          </div>
          <div className="browserPage">
            <Sidebar />
            <div className="previewMain">
              <div className="sampleHeading">
                <h3>Delivery history</h3>
                <ExampleLabel>Example</ExampleLabel>
              </div>
              <div className="sampleEvent">
                <code>document.completed</code>{" "}
                <span>
                  Event <code title={eventId}>{eventId.slice(0, 8)}…</code>
                </span>
              </div>
              <div
                className="deliveryTable"
                role="group"
                aria-label="Inspect an example delivery"
              >
                <div className="deliveryCols" aria-hidden>
                  <span>Destination</span>
                  <span>Result</span>
                  <span>Duration</span>
                </div>
                {deliveries.map((d, i) => (
                  <motion.button
                    key={d.id}
                    initial={false}
                    whileInView={
                      reduced
                        ? undefined
                        : {
                            opacity: [i === 0 ? 0.25 : 0.86, 1],
                            y: [i === 0 ? -18 : -12, 0],
                          }
                    }
                    viewport={{ once: true, amount: 0.6 }}
                    transition={{
                      duration: reduced ? 0 : 0.46,
                      delay: reduced ? 0 : i * 0.065,
                      ease: "easeOut",
                    }}
                    className="deliveryCols"
                    aria-pressed={i === current}
                    onClick={() => select(i)}
                  >
                    <span>{d.name}</span>
                    <Outcome item={d} />
                    <span>{d.duration.toLocaleString("en-US")} ms</span>
                    <ChevronRight size={16} />
                  </motion.button>
                ))}
              </div>
              <Receipt key={item.id} item={item} />
            </div>
          </div>
        </div>
      </motion.div>
      <Readout item={item} />
    </div>
  );
}
