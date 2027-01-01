"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
type Entry = { title: string; href: string; group: string; text: string };
export function DocsNavigation({
  rows,
  operations,
}: {
  rows: Entry[];
  operations: Entry[];
}) {
  const search = useRef<HTMLInputElement>(null);
  const [term, set] = useState("");
  const [expanded, toggle] = useState(false);
  const current = usePathname();
  const query = term.trim().toLowerCase();
  const results = (query ? [...operations, ...rows] : rows).filter((row) =>
    row.text.includes(query),
  );
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.altKey ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      )
        return;
      if (
        (e.key === "/" && !e.metaKey && !e.ctrlKey) ||
        ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k")
      ) {
        e.preventDefault();
        search.current?.focus();
        search.current?.select();
        search.current?.scrollIntoView({ block: "center" });
      }
    }
    function openOperation() {
      const target = document.getElementById(location.hash.slice(1));
      if (
        target instanceof HTMLDetailsElement &&
        target.classList.contains("operation")
      ) {
        target.open = true;
        target.scrollIntoView({ block: "start" });
        target.querySelector("summary")?.focus({ preventScroll: true });
      }
    }
    openOperation();
    window.addEventListener("hashchange", openOperation);
    window.addEventListener("keydown", shortcut);
    return () => {
      window.removeEventListener("keydown", shortcut);
      window.removeEventListener("hashchange", openOperation);
    };
  }, [current]);
  return (
    <nav
      aria-label="Documentation"
      className="docsNav"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          set("");
          toggle(false);
          search.current?.focus();
        }
        if (e.key === "Enter" && e.target === search.current && query) {
          e.preventDefault();
          document.querySelector<HTMLAnchorElement>("#guide-list a")?.click();
        }
      }}
    >
      <label>
        <Search size={16} />
        <input
          ref={search}
          type="search"
          aria-keyshortcuts="/ Control+k Meta+k"
          aria-label="Search documentation"
          placeholder="Search docs…"
          value={term}
          onChange={(e) => set(e.target.value)}
        />
        <kbd aria-hidden>/</kbd>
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
        {!results.length && (
          <p role="status">
            No matching guides. Try a method like POST or a path like /events.
          </p>
        )}
        {query && results.length > 0 && (
          <p role="status">{results.length} matches</p>
        )}
        {results.map(({ title, group, href }, i) => (
          <div key={href}>
            {results[i - 1]?.group !== group && <strong>{group}</strong>}
            <Link
              href={href}
              className={group === "Operations" ? "operationHit" : undefined}
              onClick={() => {
                set("");
                toggle(false);
                if (href.includes("#") && current === "/docs/reference") {
                  const target = document.getElementById(href.split("#")[1]);
                  if (target instanceof HTMLDetailsElement) {
                    target.open = true;
                    requestAnimationFrame(() => {
                      target.scrollIntoView();
                      target
                        .querySelector("summary")
                        ?.focus({ preventScroll: true });
                    });
                  }
                }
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
