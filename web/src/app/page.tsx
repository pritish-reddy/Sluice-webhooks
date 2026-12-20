import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { clerkConfigured } from "@/lib/clerk-config";

export default async function Home() {
  const signedIn = clerkConfigured() && (await auth()).isAuthenticated;
  return (
    <section className="mx-auto mt-24 max-w-xl text-center">
      <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Your webhook workspaces</h1>
      <p className="mt-5 text-lg text-slate-600">Create a workspace for your team or open one you already belong to.</p>
      <div className="mt-8 flex items-center justify-center gap-6">
        {signedIn ? (
          <Link className="action" href="/dashboard">Open dashboard →</Link>
        ) : (
          <>
            <Link className="action" href="/sign-in">Sign in</Link>
            <Link className="link" href="/sign-up">Create account</Link>
          </>
        )}
      </div>
    </section>
  );
}
