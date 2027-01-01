import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { ArrowRight, ArrowUpRight, GitBranch } from "lucide-react";
import { Showcase } from "@/components/marketing/showcase";
import { Explorer } from "@/components/marketing/explorer";
import { Replay } from "@/components/marketing/replay";
import { Publisher } from "@/components/marketing/publisher";
import { Questions } from "@/components/marketing/faq";
import { ClosingArt } from "@/components/marketing/closing-art";
import { clerkConfigured } from "@/lib/clerk-config";
import { Brand, repo } from "@/components/ui/brand";
import { Navigation } from "@/components/marketing/nav";
import { Trace } from "@/components/marketing/trace";
import { Simulation, DemoAction } from "@/components/marketing/examples";
import SluiceFlow from "@/components/marketing/SluiceFlow";

import "@/components/marketing/site.css";
export const metadata = {
  alternates: { canonical: "/" },
  openGraph: { type: "website", siteName: "Sluice", url: "/" },
};

const faq = [
  [
    "What does a 201 response mean?",
    "Sluice saved your event and the list of matching destinations. Even when no subscription matches, you get an event ID. Check the delivery list to see each receiver’s response.",
  ],
  [
    "Which destinations can I use?",
    "Public HTTPS receivers are accepted by default. Sluice checks every DNS answer on registration and before sending, rejects private addresses and never follows redirects. Operators can optionally restrict destinations by hostname. Use synthetic data for demos.",
  ],
  [
    "How do I know a webhook came from Sluice?",
    "Verify the signature over the original bytes, delivery ID and timestamp with the endpoint secret. Reject stale requests and deduplicate the delivery ID before applying the business change.",
  ],
  [
    "Will Sluice retry a timeout?",
    "There are no automatic retries. A timeout leaves the outcome unknown. Check the receiver first. Owners can replay an eligible delivery with the same webhook ID.",
  ],
  [
    "Can I safely publish the same event twice?",
    "Each submission creates a separate event. Look up the original publication before resending. Publisher idempotency keys aren’t supported.",
  ],
];
export default async function Home() {
  const signed = clerkConfigured() && (await auth()).isAuthenticated;
  const action = (
    <Link className="btn primary" href={signed ? "/dashboard" : "/sign-up"}>
      {signed ? "Open dashboard" : "Get started"} <ArrowRight size={18} />
    </Link>
  );
  return (
    <div className="marketing">
      <Simulation>
        <main>
          <section id="top" className="hero">
            <SluiceFlow className="flow" />
            <Navigation signed={signed} />
            <div className="headline">
              <h1>
                Signed webhooks.
                <br />
                Every attempt in view.
              </h1>
              <p>
                Send events to your customers, see what each endpoint returned,
                and replay failed deliveries.
              </p>
              <div className="heroActions">
                {action}
                <Link href="/docs">
                  Read the docs <ArrowUpRight size={18} />
                </Link>
              </div>
              <DemoAction />
            </div>
          </section>

          <div className="productStories">
            <section tabIndex={-1} id="trace" className="story">
              <div className="editorial">
                <h2>One event. Three delivery records.</h2>
                <p className="lead">
                  A <code>201</code> means Sluice accepted your event. Each
                  subscribed endpoint gets a separate signed request and its own
                  delivery record.
                </p>
              </div>
              <Trace />
            </section>
            <section tabIndex={-1} id="showcase" className="story">
              <div className="editorial">
                <h2>Inspect the selected delivery.</h2>
                <p className="lead">
                  Compare response codes and timings. Select any destination to
                  follow its signed request and attempt history.
                </p>
              </div>
              <Showcase />
            </section>
            <section tabIndex={-1} id="features" className="story">
              <Explorer />
            </section>
          </div>
          <section tabIndex={-1} id="publish">
            <div className="publisherLayout">
              <div className="editorCopy">
                <code className="methodLine">POST /events</code>
                <h2>Publish from your backend.</h2>
                <p>
                  Choose a language, set <code>SLUICE_API_KEY</code> on your
                  server and replace the example application ID with your
                  recipient’s UUID.
                </p>
                <p>
                  Each request creates a new event. Check history before
                  resending.
                </p>
                <Link className="link" href="/docs/quickstart">
                  Follow the quickstart <ArrowRight size={18} />
                </Link>
              </div>
              <Publisher />
            </div>
          </section>
          <div className="productStories">
            <section tabIndex={-1} id="inspect" className="story debugStory">
              <div>
                <h2>Retry just the delivery that failed.</h2>
                <p className="lead">
                  The audit service is back online. Replay its delivery without
                  sending the event to anyone else.
                </p>
                <p>
                  An owner can replay a failed or unknown outcome. Check the
                  receiver first. Each replay uses a fresh signature and keeps
                  the original delivery ID.
                </p>
                <Link className="link" href="/docs/replay">
                  Review the replay rules <ArrowRight size={18} />
                </Link>
              </div>
              <Replay />
            </section>
            <section className="source">
              <GitBranch size={30} />
              <div>
                <h2>Open source, down to the signature.</h2>
                <p>
                  Follow one POST from the signing call to the receiver’s
                  duplicate check.
                </p>
                <div className="sourceLinks">
                  <a
                    href={
                      repo + "/blob/main/src/sluice/webhooks/transport.py#L238"
                    }
                  >
                    transport.py ↗
                  </a>
                  <a href={repo + "/blob/main/src/sluice/webhooks/receiver.py"}>
                    receiver.py ↗
                  </a>
                </div>
              </div>
              <a className="btn" href={repo}>
                Explore GitHub <ArrowUpRight size={18} />
              </a>
            </section>
            <section className="story questions">
              <div>
                <h2>Delivery questions</h2>
                <Link className="link" href="/docs">
                  Browse the guides <ArrowRight size={18} />
                </Link>
              </div>
              <Questions items={faq} />
            </section>
          </div>
          <section className="finalPitch">
            <ClosingArt />
            <h2>Trace your first webhook.</h2>
            <p>Start with a workspace and a receiver you control.</p>
            <div className="heroActions">
              {action}
              <Link href="/docs/quickstart">
                Read the quickstart <ArrowUpRight size={18} />
              </Link>
            </div>
          </section>
        </main>
      </Simulation>
      <footer>
        <div className="footerGrid">
          <div>
            <Brand dark />
            <p>
              Signed webhooks.
              <br />
              Every attempt in view.
            </p>
          </div>
          <div>
            <strong>Product</strong>
            <a href="#showcase">Dashboard preview</a>
            <a href="#trace">Direct delivery</a>
            <a href="#features">Routing and security</a>
            <a href="#inspect">Attempt history</a>
          </div>
          <div>
            <strong>Developers</strong>
            <Link href="/docs">Documentation</Link>
            <Link href="/docs/reference">API reference</Link>
            <Link href="/docs/signatures">Verify a signature</Link>
            <a href="#publish">Publisher examples</a>
          </div>
          <div>
            <strong>Project</strong>
            <a href={repo}>GitHub ↗</a>
            <Link href="/docs/limitations">MVP limits</Link>
            <Link href="/dashboard">Dashboard</Link>
            <a href="#top">Back to top ↑</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
