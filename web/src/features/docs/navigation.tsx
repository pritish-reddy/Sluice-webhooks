"use client";
import Link from "next/link";
import { useState } from "react";
import { Search } from "lucide-react";
export function DocsNavigation({
  rows,
  current,
}: {
  rows: { title: string; href: string; group: string; text: string }[];
  current: string;
}) {
  const [term, set] = useState("");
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
      <div className="docsResults">
        {!results.length && <p role="status">No matching guides.</p>}
        {results.map(({ title, group, href }, i) => (
          <div key={href}>
            {results[i - 1]?.group !== group && <strong>{group}</strong>}
            <Link
              href={href}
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
