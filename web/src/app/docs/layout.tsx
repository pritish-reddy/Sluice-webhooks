import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Brand, repo } from "@/components/ui/brand";
import { articles, docUrl, operationId } from "@/features/docs/articles";
import operations from "@/features/docs/reference.json";
import { DocsNavigation } from "@/features/docs/navigation";
import { ThemeToggle } from "@/components/ui/theme";
import "@/features/docs/docs.css";

const rows = articles.map((item) => ({
  title: item.title,
  group: item.group,
  href: docUrl(item.slug),
  text: [
    item.title,
    item.intro,
    ...item.sections.flat(),
    item.slug === "reference"
      ? operations
          .map((operation) => operation.method + " " + operation.path)
          .join(" ")
      : "",
  ]
    .join(" ")
    .toLowerCase(),
}));

export default function DocsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="docsSite">
      <header>
        <Brand />
        <Link href="/docs">Docs</Link>
        <Link className="referenceLink" href="/docs/reference">
          API reference
        </Link>
        <ThemeToggle className="ml-auto" />
        <a href={repo}>GitHub</a>
        <Link className="btn primary" href="/dashboard">
          Dashboard <ArrowUpRight size={16} />
        </Link>
      </header>
      <div className="docsLayout">
        <DocsNavigation
          rows={rows}
          operations={operations.map(({ method, path }) => ({
            href: "/docs/reference#" + operationId(method, path),
            title: method + " " + path,
            group: "Operations",
            text: (method + " " + path).toLowerCase(),
          }))}
        />
        {children}
      </div>
    </div>
  );
}
