import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import {
  ArrowRight,
  ArrowUpRight,
  KeyRound,
  Plus,
  CornerDownRight,
  ShieldCheck,
  RotateCcw,
  GitBranch,
} from "lucide-react";
import { clerkConfigured } from "@/lib/clerk-config";
import { Brand, repo } from "@/components/ui/brand";
import { Navigation } from "@/components/marketing/nav";
import { Trace } from "@/components/marketing/trace";
import SluiceFlow from "@/components/marketing/SluiceFlow";
import { PublisherCode } from "@/components/ui/code";
import "@/components/marketing/site.css";
const faq = [
  [
    "What does a 201 response mean?",
    "Sluice saved your event and the list of matching destinations. Even when no subscription matches, you get an event ID. Check the delivery list to see each receiver’s response.",
  ],
  [
    "Which destinations can I use?",
    "An operator must approve each exact public HTTPS URL. Sluice checks the address on registration and before sending, and refuses redirects. Use synthetic data for demos.",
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
      <main>
        <section className="hero">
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
          </div>
        </section>
        <section id="trace" className="story">
          <p className="eyebrow">01 / Direct delivery</p>
          <h2>From one event to a recorded attempt.</h2>
          <p>
            Switch the receiver’s response to see what changes. The event stays
            accepted in all three cases.
          </p>
          <Trace />
        </section>
        <section className="story split">
          <div className="studio">
            <div className="preview">
              <small>Example workspace / SignFlow</small>
              <h3>HireStack</h3>
              <p>
                <KeyRound /> Publisher key <strong>Active</strong>
              </p>
              <p>
                <ShieldCheck /> Signed endpoint <strong>Enabled</strong>
              </p>
              <code>https://receiver.example/hook</code>
              <p>
                <CornerDownRight /> document.completed
              </p>
            </div>
          </div>
          <div>
            <p className="eyebrow">02 / Routing</p>
            <h2>Choose who gets the event.</h2>
            <p>
              Keep keys and applications inside a workspace. Give each customer
              an application, then subscribe its approved endpoints to exact
              event names.
            </p>
            <p>
              Owners can expire or revoke publisher keys. Each endpoint has its
              own signing secret.
            </p>
            <Link className="link" href="/docs/subscriptions">
              Explore routing <ArrowRight size={17} />
            </Link>
          </div>
        </section>
        <section id="publish" className="story split">
          <div>
            <p className="eyebrow">03 / Publisher API</p>
            <h2>Start with a POST.</h2>
            <p>
              Set <code>SLUICE_API_KEY</code> on your server. Replace the sample
              application ID, choose a language and send your first event.
            </p>
            <p>
              Each request creates a new event. Check history before resending.
            </p>
            <Link className="link" href="/docs/quickstart">
              Follow the quickstart <ArrowRight size={17} />
            </Link>
          </div>
          <PublisherCode />
        </section>
        <section id="inspect" className="story split">
          <div className="studio historyArt">
            <div className="preview">
              <small>Example delivery / document.completed</small>
              <h3>Attempt history</h3>
              <p>
                <span className="failed">01</span> HTTP 503{" "}
                <strong className="failed">Failed</strong>
              </p>
              <p>
                <RotateCcw /> Owner replay
              </p>
              <p>
                <span>02</span> HTTP 204 <strong>Delivered</strong>
              </p>
            </div>
          </div>
          <div>
            <p className="eyebrow">04 / Recovery</p>
            <h2>Know when to try again.</h2>
            <p>
              Trace an event to the individual HTTP attempts. Check the response
              code, elapsed time and failure type before you decide to replay.
            </p>
            <p>
              An owner can resend the original signed payload with a fresh
              signature. The delivery ID stays the same so the receiver can spot
              duplicates.
            </p>
            <Link className="link" href="/docs/replay">
              Review the replay rules <ArrowRight size={17} />
            </Link>
          </div>
        </section>
        <section className="story source">
          <GitBranch size={36} />
          <div>
            <h2>Open source, down to the signature.</h2>
            <p>
              Read the transport, run the receiver tests and follow a delivery
              through the code.
            </p>
          </div>
          <a className="btn" href={repo}>
            Explore GitHub <ArrowUpRight size={17} />
          </a>
        </section>
        <section className="story split questions">
          <h2>Common questions</h2>
          <div>
            {faq.map(([q, a]) => (
              <details key={q}>
                <summary>
                  {q}
                  <Plus size={18} />
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>
        <section className="finalPitch">
          <h2>Trace your first webhook.</h2>
          {action}
        </section>
      </main>
      <footer>
        <Brand dark />
        <div>
          <strong>Product</strong>
          <a href="#trace">Direct delivery</a>
          <a href="#inspect">Attempt history</a>
          <Link href="/dashboard">Dashboard</Link>
        </div>
        <div>
          <strong>Developers</strong>
          <Link href="/docs">Documentation</Link>
          <Link href="/docs/reference">API reference</Link>
          <Link href="/docs/signatures">Verify a signature</Link>
        </div>
        <div>
          <strong>Project</strong>
          <a href={repo}>GitHub ↗</a>
          <Link href="/docs/limitations">MVP limits</Link>
        </div>
      </footer>
    </div>
  );
}
