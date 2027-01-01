"use client";
import Image from "next/image";
import { useRef, useSyncExternalStore } from "react";
import { useInView, useReducedMotion } from "motion/react";
import { Braces, FileKey2, Server } from "lucide-react";
import { useSimulation, ExampleLabel, Outcome } from "./examples";
import "./trace.css";

function subscribe(onChange: () => void) {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

function Wires({ mobile, current }: { mobile: boolean; current: number }) {
  const start = mobile
    ? ["M165 80 H500", "M500 80 H835"]
    : ["M110 180 H333", "M333 180 H556"];
  const branches = mobile
    ? [165, 500, 835].map((x) => `M835 80 C835 237 ${x} 148 ${x} 285`)
    : [60, 180, 300].map((y) => `M556 180 C700 180 646 ${y} 822 ${y}`);
  return (
    <svg
      className={mobile ? "phoneWires" : "wideWires"}
      aria-hidden
      viewBox="0 0 1000 360"
      preserveAspectRatio="none"
    >
      {[...start, ...branches].map((d, i) => {
        const active = i < 2 || i === current + 2;
        return (
          <g key={i}>
            <path d={d} className={active ? "liveWire" : "wire"} />
            {active && (
              <path
                d={d}
                pathLength="1"
                className={"packet hop" + Math.min(i, 2)}
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}
export function Trace() {
  const { selected: index, select: set, deliveries } = useSimulation();
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref);
  const foreground = useSyncExternalStore(
    subscribe,
    () => !document.hidden,
    () => false,
  );
  const reduce = useReducedMotion();
  const item = deliveries[index];
  return (
    <div
      className="beamBox"
      ref={ref}
      data-running={visible && foreground && !reduce}
    >
      <div className="beamControls">
        <ExampleLabel>Illustrative event flow</ExampleLabel>
        <div className="segmented" role="group" aria-label="Simulate outcome">
          {deliveries.map((d, i) => (
            <button
              key={d.id}
              aria-pressed={i === index}
              onClick={() => set(i)}
            >
              {d.scenario}
            </button>
          ))}
        </div>
      </div>
      <div className="beamMap">
        <Wires key={"wide" + index} current={index} mobile={false} />
        <Wires key={"small" + index} current={index} mobile />
        <ol className="beamStart">
          <li>
            <span>
              <Braces size={32} />
            </span>
            <b>Customer app</b>
            <small>POST /events</small>
          </li>
          <li>
            <span>
              <Image
                src="/brand/sluice-icon-color.svg"
                alt=""
                width={44}
                height={44}
                unoptimized
              />
            </span>
            <b>Sluice</b>
            <small>201 Created</small>
          </li>
          <li>
            <span>
              <FileKey2 size={32} />
            </span>
            <b>Signed POST</b>
            <small>HMAC-SHA256</small>
          </li>
        </ol>
        <ul className="beamEnds" aria-label="Destination results">
          {deliveries.map((d, i) => (
            <li key={d.id}>
              <button
                aria-pressed={i === index}
                data-tone={d.tone}
                onClick={() => set(i)}
              >
                <Server size={23} />
                <span>
                  <b>{d.name}</b>
                  <small>{d.http ? "HTTP " + d.http : "No response"}</small>
                </span>
                <Outcome item={d} />
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="beamNote" aria-live="polite">
        <Outcome item={item} />
        <p key={index}>{item.result}</p>
      </div>
    </div>
  );
}
