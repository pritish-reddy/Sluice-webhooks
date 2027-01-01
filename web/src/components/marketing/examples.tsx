"use client";
import { createContext, useContext, useEffect, useReducer } from "react";
import { initial, simulation } from "./simulation";
import { useReducedMotion } from "motion/react";
import { CircleCheck, CircleX, Timer, Play } from "lucide-react";

const receivers = [
  {
    name: "People ops",
    path: "/hires",
    scenario: "Success",
    state: "Delivered",
    icon: CircleCheck,
    tone: "green",
    result:
      "The receiver acknowledged the webhook. No further action is needed.",
    timing: "Time from the start of the attempt to the receiver’s reply.",
  },
  {
    name: "Audit trail",
    path: "/audit",
    scenario: "Failed response",
    state: "Failed",
    icon: CircleX,
    tone: "red",
    result:
      "Check receiver health. Once it recovers, an owner can replay this delivery.",
    timing: "A response arrived, but the receiver reported a service outage.",
  },
  {
    name: "Reporting",
    path: "/reports",
    scenario: "Timeout",
    state: "Unknown",
    icon: Timer,
    tone: "amber",
    result:
      "The receiver may have saved the event. Reconcile its inbox by webhook ID before replaying.",
    timing: "Sluice reached the example timeout without a response.",
  },
] as const;

function useScenario() {
  const [state, dispatch] = useReducer(simulation, initial);
  const { pending, generation } = state;
  const reduce = useReducedMotion();
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(
      () => dispatch({ type: "complete", generation }),
      reduce ? 0 : 950,
    );
    return () => clearTimeout(timer);
  }, [pending, generation, reduce]);
  const deliveries = state.deliveries.map((item, index) => {
    const latest = item.attempts.at(-1)!;
    const recovered = item.attempts.length > 1;
    return {
      ...receivers[index],
      ...item,
      ...latest,
      ...(recovered
        ? {
            state: "Delivered",
            scenario: "Recovered",
            icon: CircleCheck,
            tone: "green",
            timing: "Duration of the second attempt after recovery.",
            result:
              "Audit trail acknowledged the replay. Neither sibling received another request.",
          }
        : {}),
    };
  });
  return {
    ...state,
    deliveries,
    dispatch,
    select: (index: number) => dispatch({ type: "select", index }),
  };
}
type Scenario = ReturnType<typeof useScenario>;
export type Delivery = Scenario["deliveries"][number];
const Context = createContext<Scenario | null>(null);
export function Simulation({ children }: { children: React.ReactNode }) {
  const value = useScenario();
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useSimulation() {
  const value = useContext(Context);
  if (!value) throw new Error("Missing simulation");
  return value;
}
export function DemoAction() {
  const { eventId, dispatch } = useSimulation();
  const sent = eventId !== initial.eventId;
  return (
    <div className="demoAction">
      <button type="button" onClick={() => dispatch({ type: "publish" })}>
        <Play aria-hidden size={14} fill="currentColor" /> Send test event
      </button>
      <a href="#trace" aria-live="polite">
        {sent
          ? "Simulation · 201 · View trace →"
          : "Simulation · No requests sent"}
      </a>
    </div>
  );
}

export function Outcome({ item }: { item: Delivery }) {
  return (
    <span className="demoOutcome" data-tone={item.tone}>
      <item.icon aria-hidden size={17} />
      {item.state}
    </span>
  );
}
export function ExampleLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="exampleLabel">
      <span aria-hidden /> {children}
    </span>
  );
}
