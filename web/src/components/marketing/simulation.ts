const initialId = "301ba785-7134-48e3-a937-9b371bceaa21";
type Attempt = { http: number | null; duration: number };
const original: { id: string; attempts: Attempt[] }[] = [
  {
    id: "6d64102c-8dd6-47ab-8295-e70c13a269c3",
    attempts: [{ http: 204, duration: 86 }],
  },
  {
    id: "8ed465b1-c075-42c3-8334-fec0de3642ca",
    attempts: [{ http: 503, duration: 312 }],
  },
  {
    id: "ac90b21a-9eef-472e-b8c0-249045c94932",
    attempts: [{ http: null, duration: 5000 }],
  },
];

export const initial = {
  eventId: initialId,
  deliveries: original,
  selected: 1,
  generation: 0,
  pending: false,
  documentId: "doc_123",
};

type Action =
  | { type: "select"; index: number }
  | { type: "publish"; documentId?: string }
  | { type: "reset" | "replay" }
  | { type: "complete"; generation: number };

export function simulation(
  state: typeof initial,
  action: Action,
): typeof initial {
  const generation = state.generation + 1;
  switch (action.type) {
    case "select":
      return state.deliveries[action.index]
        ? { ...state, selected: action.index }
        : state;
    case "publish": {
      // Deterministic, visibly distinct public IDs without a network or clock.
      const fresh = (id: string, index = 0) =>
        (generation * 4 + index).toString(16).padStart(8, "0") + id.slice(8);
      return {
        ...initial,
        generation,
        eventId: fresh(initialId),
        documentId: action.documentId ?? initial.documentId,
        deliveries: original.map((row, index) => ({
          ...row,
          id: fresh(row.id, index + 1),
        })),
      };
    }
    case "reset":
      return { ...initial, generation };
    case "replay":
      if (state.pending || state.deliveries[1].attempts.length !== 1)
        return state;
      return { ...state, selected: 1, pending: true, generation };
    case "complete":
      if (!state.pending || action.generation !== state.generation)
        return state;
      return {
        ...state,
        pending: false,
        deliveries: state.deliveries.map((d, i) =>
          i === 1
            ? { ...d, attempts: [...d.attempts, { http: 204, duration: 103 }] }
            : d,
        ),
      };
  }
}
