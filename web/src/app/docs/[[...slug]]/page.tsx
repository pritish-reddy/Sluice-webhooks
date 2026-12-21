import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, ArrowUpRight } from "lucide-react";
import { articles, docUrl } from "@/features/docs/articles";
import figures from "@/features/docs/figures.json";
import operations from "@/features/docs/reference.json";
import { DocsNavigation } from "@/features/docs/navigation";
import { Brand, repo } from "@/components/ui/brand";
import { Code, PublisherCode } from "@/components/ui/code";
import { apiBase } from "@/lib/api";
import "@/features/docs/docs.css";
type Props = { params: Promise<{ slug?: string[] }> };
export function generateStaticParams() {
  return articles.map((a) => ({ slug: a.slug ? [a.slug] : [] }));
}
export const dynamicParams = false;
async function article(props: Props) {
  const { slug = [] } = await props.params;
  const a = articles.find((a) => a.slug === slug.join("/"));
  if (!a) notFound();
  return a;
}
export async function generateMetadata(props: Props) {
  const a = await article(props);
  return {
    title: a.title + " · Docs",
    description: a.intro,
    alternates: { canonical: docUrl(a.slug) },
    openGraph: {
      type: "article",
      siteName: "Sluice",
      url: docUrl(a.slug),
      title: a.title,
      description: a.intro,
      images: ["/opengraph-image.png"],
    },
  };
}
function Reference() {
  return operations.map(
    ({ method, path, status, workspace, input, output, query }) => (
      <details className="operation" key={method + path}>
        <summary>
          <b>{method}</b> <code>{path}</code> <span>{status}</span>
        </summary>
        <p>
          {!path.startsWith("/v1")
            ? "Public"
            : method === "POST" && path === "/v1/events"
              ? "Publisher bearer"
              : "Session bearer"}
          {workspace ? " + X-Workspace-Id" : ""}
        </p>
        {[
          ["Query", query],
          ["JSON body", input],
          ["Response", output],
        ].map(([label, fields]) =>
          Array.isArray(fields) && fields.length > 0 ? (
            <p key={String(label)}>
              {label} · <code>{fields.join(", ")}</code>
            </p>
          ) : null,
        )}
      </details>
    ),
  );
}
const verification = `import os
from standardwebhooks.webhooks import Webhook

def verify(raw_body: bytes, headers: dict):
    verifier = Webhook(os.environ["ENDPOINT_SIGNING_SECRET"])
    return verifier.verify(raw_body, headers)`;
export default async function Docs(props: Props) {
  const a = await article(props);
  const i = articles.indexOf(a);
  const images = figures[a.slug as keyof typeof figures] ?? [];
  const rows = articles.map((item) => ({
    title: item.title,
    group: item.group,
    href: docUrl(item.slug),
    text: [
      item.title,
      item.intro,
      ...item.sections.flat(),
      item.slug === "reference"
        ? operations.map((o) => o.method + " " + o.path).join(" ")
        : "",
    ]
      .join(" ")
      .toLowerCase(),
  }));
  return (
    <div className="docsSite">
      <header>
        <Brand />
        <Link href="/docs">Docs</Link>
        <a href={repo} className="ml-auto">
          GitHub
        </a>
        <Link className="btn primary" href="/dashboard">
          Dashboard <ArrowUpRight size={16} />
        </Link>
      </header>
      <div className="docsLayout">
        <DocsNavigation rows={rows} current={docUrl(a.slug)} />
        <main>
          <p className="eyebrow">{a.group}</p>
          <h1>{a.title}</h1>
          <p className="intro">{a.intro}</p>
          {a.slug === "reference" && (
            <p>
              API base <code>{apiBase()}</code>
            </p>
          )}
          {a.sections.map(([title, body, special], j) => (
            <section key={title} id={"section-" + j}>
              <h2>{title}</h2>
              <p>{body}</p>
              {special === "publish" ? (
                <PublisherCode />
              ) : special === "verify" ? (
                <Code language="python" value={verification} />
              ) : special === "reference" ? (
                <Reference />
              ) : special ? (
                <Code value={JSON.stringify(JSON.parse(special), null, 2)} />
              ) : null}
            </section>
          ))}
          {images.map(({ path, width, height, alt, caption }) => (
            <figure className="docFigure" key={path}>
              <Image
                src={`/docs-media/${path}`}
                width={width}
                height={height}
                alt={alt}
                unoptimized
              />
              <figcaption>{caption}</figcaption>
            </figure>
          ))}
          <div className="docsPager">
            {i > 0 && (
              <Link href={docUrl(articles[i - 1].slug)}>
                <ArrowLeft size={16} />
                {articles[i - 1].title}
              </Link>
            )}
            {i + 1 < articles.length && (
              <Link className="ml-auto" href={docUrl(articles[i + 1].slug)}>
                {articles[i + 1].title}
                <ArrowRight size={16} />
              </Link>
            )}
          </div>
        </main>
        <nav className="toc" aria-label="On this page">
          <strong>On this page</strong>
          {a.sections.map(([s], j) => (
            <a key={s} href={"#section-" + j}>
              {s}
            </a>
          ))}
        </nav>
      </div>
    </div>
  );
}
