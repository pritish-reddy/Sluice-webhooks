"use client";
import { useState } from "react";
import Link from "next/link";
import * as Tabs from "@radix-ui/react-tabs";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  Boxes,
  Check,
  FileKey2,
  KeyRound,
  RotateCcw,
  ScanSearch,
  Webhook,
  ChevronRight,
  ShieldCheck,
  ShieldAlert,
} from "lucide-react";
import { ExampleLabel, deliveries, Outcome } from "./examples";
import { Replay } from "./replay";
import { useHolidayMode } from "./holiday-mode";
import "./explorer.css";

function Keys() {
  const [revoked, revoke] = useState(false);
  return (
    <>
      <div className="sampleHeading">
        <h4>Publisher keys</h4>
        <KeyRound />
      </div>
      <div className="settingRow">
        <span>
          Document service<small>SignFlow · Production</small>
        </span>
        <span data-tone={revoked ? "red" : "green"}>
          {revoked ? "Revoked" : "Active"}
        </span>
      </div>
      <div className="settingRow">
        <span>
          Integration tests<small>SignFlow · Staging</small>
        </span>
        <span data-tone="green">Active</span>
      </div>
      <div className="settingFoot">
        <button className="btn" onClick={() => revoke(!revoked)}>
          {revoked ? "Reset example" : "Revoke example key"}
        </button>
        <small role="status">
          {revoked
            ? "New publications with this key return 401."
            : "Full keys are shown only at creation."}
        </small>
      </div>
    </>
  );
}
function Applications() {
  const [current, set] = useState(0);
  return (
    <>
      <h4>Choose a recipient</h4>
      {["HireStack", "LegalFlow"].map((name, i) => (
        <button
          key={name}
          className="settingRow"
          onClick={() => set(i)}
          aria-pressed={i === current}
        >
          <span>
            {name}
            <small>cus_100{i + 1}</small>
          </span>
          {i === current ? <Check /> : <ChevronRight />}
        </button>
      ))}
      <div className="settingFoot">
        <code>document.completed</code>
        <span aria-live="polite">
          {current ? "LegalFlow only" : "HireStack only"}
        </span>
      </div>
    </>
  );
}
function Subscriptions() {
  const [active, toggle] = useState(["document.completed", "document.signed"]);
  return (
    <>
      <h4>Event subscriptions</h4>
      <p>HireStack · /audit</p>
      {["document.completed", "document.signed", "document.voided"].map(
        (name) => (
          <label className="settingRow" key={name}>
            <code>{name}</code>
            <input
              type="checkbox"
              checked={active.includes(name)}
              onChange={(e) =>
                toggle(
                  e.target.checked
                    ? [...active, name]
                    : active.filter((v) => v !== name),
                )
              }
            />
          </label>
        ),
      )}
      <div className="settingFoot" aria-live="polite">
        {active.length} of 3 event types selected
      </div>
    </>
  );
}
function Signatures() {
  const [edited, set] = useState(false);
  return (
    <>
      <h4>Verify a signed request</h4>
      <p>Receiver · /audit</p>
      <div className="payloadExample">
        <code>
          webhook-id &nbsp; {deliveries[1].id.slice(0, 8)}…<br />
          webhook-signature &nbsp; v1,••••
        </code>
        <code>
          {'{"document_id": "' + (edited ? "doc_124" : "doc_123") + '"}'}
        </code>
      </div>
      <div className="settingFoot">
        <button className="btn" onClick={() => set(!edited)}>
          {edited ? "Restore bytes" : "Change body"}
        </button>
        <span role="status" data-tone={edited ? "red" : "green"}>
          {edited ? (
            <>
              <ShieldAlert />
              Rejected
            </>
          ) : (
            <>
              <ShieldCheck />
              Signature valid
            </>
          )}
        </span>
      </div>
    </>
  );
}
function Attempts() {
  const [i, select] = useState(2);
  const d = deliveries[i];
  return (
    <>
      <h4>Inspect attempt 01</h4>
      <label className="inspectChoice">
        Destination
        <select value={i} onChange={(e) => select(Number(e.target.value))}>
          {deliveries.map((row, n) => (
            <option key={row.id} value={n}>
              {row.name}
            </option>
          ))}
        </select>
      </label>
      <div className="settingRow">
        Outcome <Outcome item={d} />
      </div>
      <div className="settingRow">
        Response <code>{d.http ? "HTTP " + d.http : "No response"}</code>
      </div>
      <div className="settingRow">
        Duration <code>{d.duration} ms</code>
      </div>
    </>
  );
}
const features = [
  {
    key: "keys",
    title: "Publisher API keys",
    icon: KeyRound,
    Preview: Keys,
    text: "Give each publishing service its own workspace key. Revoke access without interrupting other publishers.",
    guide: "keys",
  },
  {
    key: "applications",
    title: "Customer applications",
    icon: Boxes,
    Preview: Applications,
    text: "Select one recipient by application ID, even when two customers subscribe to the same event.",
    guide: "applications",
  },
  {
    key: "subscriptions",
    title: "Endpoint subscriptions",
    icon: Webhook,
    Preview: Subscriptions,
    text: "Choose exactly which event names reach each approved HTTPS destination.",
    guide: "subscriptions",
  },
  {
    key: "secrets",
    title: "Signing secrets",
    icon: FileKey2,
    Preview: Signatures,
    text: "Each endpoint has its own secret. Verify the timestamp and original body before accepting the delivery.",
    guide: "signatures",
  },
  {
    key: "inspection",
    title: "Delivery inspection",
    icon: ScanSearch,
    Preview: Attempts,
    text: "See the duration, response code and outcome of each attempt. Receiver response bodies stay private.",
    guide: "history",
  },
  {
    key: "replay",
    title: "Manual replay",
    icon: RotateCcw,
    Preview: Replay,
    text: "An owner can replay a failed or unknown delivery after checking the receiver. No automatic retries run.",
    guide: "replay",
  },
];

export function Explorer() {
  const [active, set] = useState(features[0].key);
  const reduce = useReducedMotion();
  const { enabled: holiday } = useHolidayMode();
  const feature = features.find((f) => f.key === active)!;
  return (
    <Tabs.Root
      orientation="vertical"
      value={active}
      onValueChange={set}
      className="featureExplorer"
    >
      <div>
        <h2>Decide what goes where.</h2>
        <p className="lead">
          Keep customers separate, from the publisher key to the last attempt.
        </p>
        <Tabs.List
          onKeyDown={(event) => {
            if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
            const buttons = Array.from(
              event.currentTarget.querySelectorAll<HTMLButtonElement>(
                '[role="tab"]',
              ),
            );
            const index = buttons.findIndex(
              (button) => button === event.target,
            );
            if (index < 0) return;
            event.preventDefault();
            buttons[
              (index + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) %
                buttons.length
            ].focus();
          }}
          aria-label="Explore Sluice features"
          className="featureList"
        >
          {features.map(({ key, title, icon: Icon, text }) => (
            <Tabs.Trigger key={key} value={key} aria-label={title}>
              {key === active && (
                <motion.span
                  className="activeMark"
                  layoutId={reduce ? undefined : "selected-feature"}
                  transition={{ type: "spring", stiffness: 370, damping: 38 }}
                />
              )}
              <Icon size={21} />
              <span>{title}</span>
              <ChevronRight size={18} />
              <span className="tabDescription" aria-hidden={key !== active}>
                <span>{text}</span>
              </span>
            </Tabs.Trigger>
          ))}
        </Tabs.List>
      </div>
      <motion.div
        className="featureStage"
        initial={holiday && !reduce ? { opacity: 0.84, y: 14 } : false}
        whileInView={
          holiday && !reduce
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
        <ExampleLabel>Interactive example</ExampleLabel>
        <AnimatePresence initial={false} mode="popLayout">
          <Tabs.Content asChild key={active} value={active} forceMount>
            <motion.div
              className="featurePanel"
              initial={{ opacity: 0, y: reduce ? 0 : 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: reduce ? 0 : -10 }}
              transition={{ duration: reduce ? 0 : 0.25, ease: "easeOut" }}
            >
              <p className="mobileDescription">{feature.text}</p>
              <div className="settingsWindow">
                <feature.Preview />
              </div>
              <Link href={"/docs/" + feature.guide} className="link">
                Read about {feature.title.toLowerCase()}{" "}
                <ArrowRight size={17} />
              </Link>
            </motion.div>
          </Tabs.Content>
        </AnimatePresence>
      </motion.div>
    </Tabs.Root>
  );
}
