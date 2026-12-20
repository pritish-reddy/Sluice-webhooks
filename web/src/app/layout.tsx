import type { Metadata } from "next";
import Link from "next/link";
import { ClerkProvider } from "@clerk/nextjs";
import { clerkConfigured } from "@/lib/clerk-config";
import "./globals.css";

export const metadata: Metadata = {
  title: "Sluice · Workspaces",
  description: "Manage your team's outbound webhook workspaces.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const content = (
    <div className="mx-auto max-w-4xl px-6 pb-16">
      <header className="flex h-20 items-center border-b border-slate-200">
        <Link href="/" className="flex items-center gap-2 text-xl font-bold tracking-tight">
          <svg aria-hidden="true" width="30" height="30" viewBox="0 0 30 30">
            <rect width="30" height="30" fill="#115e59" rx="8" />
            <path d="M7 10h16M7 15h10M7 20h16" stroke="white" strokeWidth="3" />
          </svg>
          Sluice
        </Link>
      </header>
      <main>{children}</main>
    </div>
  );

  return (
    <html lang="en">
      <body>
        {clerkConfigured() ? (
          <ClerkProvider
            signInUrl="/sign-in"
            signUpUrl="/sign-up"
            afterSignOutUrl="/"
            signInFallbackRedirectUrl="/dashboard"
            signUpFallbackRedirectUrl="/dashboard"
          >
            {content}
          </ClerkProvider>
        ) : content}
      </body>
    </html>
  );
}
