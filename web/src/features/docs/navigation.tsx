"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ChevronDown, Search } from "lucide-react";
export function DocsNavigation({
  rows,
}: {
  rows: { title: string; href: string; group: string; text: string }[];
}) {
  const [term, set] = useState("");
  const [expanded, toggle] = useState(false);
  const current = usePathname();
  const results = rows.filter((r) =>
    r.text.includes(term.trim().toLowerCase()),
  );
  return (
    <nav aria-label="Documentation" className="docsNav">
      <label>
        <Search size={16} />
        <input
          type="search"
          aria-label="Search documentation"
          placeholder="Search docs…"
          value={term}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <button
        type="button"
        aria-expanded={expanded || !!term}
        aria-controls="guide-list"
        className="guidePicker btn"
        onClick={() => {
          if (term) set("");
          toggle(!term && !expanded);
        }}
      >
        {term
          ? "Clear search"
          : expanded
            ? "Close guides"
            : rows.find((row) => row.href === current)?.title}
        <ChevronDown size={16} />
      </button>
      <div
        id="guide-list"
        className="docsResults"
        data-open={expanded || !!term}
      >
        {!results.length && <p role="status">No matching guides.</p>}
        {results.map(({ title, group, href }, i) => (
          <div key={href}>
            {results[i - 1]?.group !== group && <strong>{group}</strong>}
            <Link
              href={href}
              onClick={() => {
                set("");
                toggle(false);
              }}
              aria-current={href === current ? "page" : undefined}
            >
              {title}
            </Link>
          </div>
        ))}
      </div>
    </nav>
  );
}
