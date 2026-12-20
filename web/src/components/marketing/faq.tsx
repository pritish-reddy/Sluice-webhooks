"use client";
import { useState, useId } from "react";
import { Plus } from "lucide-react";
export function Questions({ items }: { items: string[][] }) {
  const [active, set] = useState(-1);
  const id = useId();
  return (
    <div className="questionList">
      {items.map(([q, a], i) => (
        <div key={q} className="question">
          <h3>
            <button
              id={id + "-q" + i}
              aria-expanded={active === i}
              aria-controls={id + "-a" + i}
              onClick={() => set(active === i ? -1 : i)}
            >
              {q}
              <Plus aria-hidden size={21} />
            </button>
          </h3>
          <div
            id={id + "-a" + i}
            role="region"
            aria-labelledby={id + "-q" + i}
            aria-hidden={active !== i}
            className="answer"
          >
            <div>
              <p>{a}</p>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
