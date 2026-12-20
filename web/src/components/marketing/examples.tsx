import { CircleCheck, CircleX, Timer } from "lucide-react";

export const eventId = "301ba785-7134-48e3-a937-9b371bceaa21";

export const deliveries = [
  {
    name: "People ops",
    path: "/hires",
    id: "6d64102c-8dd6-47ab-8295-e70c13a269c3",
    scenario: "Success",
    state: "Delivered",
    http: 204,
    duration: 86,
    icon: CircleCheck,
    tone: "green",
    result:
      "The receiver acknowledged the webhook. No further action is needed.",
    timing: "Time from the start of the attempt to the receiver’s reply.",
  },
  {
    name: "Audit trail",
    path: "/audit",
    id: "8ed465b1-c075-42c3-8334-fec0de3642ca",
    scenario: "Failed response",
    state: "Failed",
    http: 503,
    duration: 312,
    icon: CircleX,
    tone: "red",
    result:
      "Check receiver health. Once it recovers, an owner can replay this delivery.",
    timing: "A response arrived, but the receiver reported a service outage.",
  },
  {
    name: "Reporting",
    path: "/reports",
    id: "ac90b21a-9eef-472e-b8c0-249045c94932",
    scenario: "Timeout",
    state: "Unknown",
    http: null,
    duration: 5000,
    icon: Timer,
    tone: "amber",
    result:
      "The receiver may have saved the event. Reconcile its inbox by webhook ID before replaying.",
    timing: "Sluice reached the example timeout without a response.",
  },
] as const;
export type Delivery = (typeof deliveries)[number];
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
