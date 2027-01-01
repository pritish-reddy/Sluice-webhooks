import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { articles, docUrl, operationId } from "@/features/docs/articles";
import figures from "@/features/docs/figures.json";
import operations from "@/features/docs/reference.json";
import { Code, PublisherCode } from "@/components/ui/code";
import { apiBase } from "@/lib/api";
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
      <details
        className="operation"
        id={operationId(method, path)}
        data-method={method}
        key={method + path}
      >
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
        <dl>
          {[
            ["Query", query],
            ["JSON body", input],
            ["Response", output],
          ].map(([label, fields]) =>
            Array.isArray(fields) && fields.length > 0 ? (
              <div key={String(label)}>
                <dt>{label}</dt>
                <dd>
                  {fields.map((field) => (
                    <code key={field}>{field}</code>
                  ))}
                </dd>
              </div>
            ) : null,
          )}
        </dl>
        <a className="link" href={"#" + operationId(method, path)}>
          Link to operation
        </a>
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
  return (
    <>
      <main data-guide={a.slug}>
        <p className="guideCrumb">
          <Link href="/docs">Docs</Link> / {a.group}
        </p>
        <h1>{a.title}</h1>
        <p className="intro">{a.intro}</p>
        <details className="mobileOutline">
          <summary>On this page</summary>
          {a.sections.map(([title], j) => (
            <a key={title} href={"#section-" + j}>
              {title}
            </a>
          ))}
        </details>
        {a.slug === "reference" && (
          <p>
            API base <code>{apiBase()}</code>
          </p>
        )}
        {a.sections.map(([title, body, special], j) => (
          <section key={title} id={"section-" + j}>
            <h2>
              <a href={"#section-" + j}>
                {a.slug==="quickstart" ? <><b className="guideStep">{j+1}</b> {title.replace(/^\d+\. /,"")}</> : title}
                <span aria-hidden> #</span>
              </a>
            </h2>
            <p className={["Reconcile first","If the request times out","Outcome unknown","Store the one-time value","Preserve the original bytes"].includes(title) ? "guideNote" : undefined}>
              {body
                .split(
                  /(SLUICE_API_KEY|X-Workspace-Id|document\.completed|(?:GET|POST|PATCH|DELETE) \/[\w/{}-]+)/g,
                )
                .map((part, k) => (k % 2 ? <code key={k}>{part}</code> : part))}
            </p>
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
              <span>
                <small>Previous</small>
                {articles[i - 1].title}
              </span>
            </Link>
          )}
          {i + 1 < articles.length && (
            <Link className="ml-auto" href={docUrl(articles[i + 1].slug)}>
              <span>
                <small>Next</small>
                {articles[i + 1].title}
              </span>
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
    </>
  );
}
