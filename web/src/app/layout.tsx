import type { Metadata } from "next";
import localFont from "next/font/local";
import { ClerkProvider } from "@clerk/nextjs";
import { clerkConfigured } from "@/lib/clerk-config";
import "./globals.css";
const inter = localFont({
  src: "./fonts/inter.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-inter",
});
export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL || "http://localhost:3000"),
  title: {
    default: "Sluice · Signed webhooks. Every attempt in view.",
    template: "%s · Sluice",
  },
  description:
    "Send signed webhooks to approved destinations, inspect every delivery attempt and replay eligible failures.",
  openGraph: { type: "website", siteName: "Sluice" },
  twitter: { card: "summary_large_image" },
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={inter.variable}>
      <body>
        {clerkConfigured() ? (
          <ClerkProvider
            signInUrl="/sign-in"
            signUpUrl="/sign-up"
            afterSignOutUrl="/"
            signInFallbackRedirectUrl="/dashboard"
            signUpFallbackRedirectUrl="/dashboard"
            appearance={{
              variables: {
                colorPrimary: "#5048FA",
                fontFamily: "var(--font-inter),sans-serif",
                borderRadius: "0.65rem",
              },
              elements: {
                cardBox: "shadow-lg border border-slate-200",
                formButtonPrimary: "font-semibold",
              },
            }}
          >
            {children}
          </ClerkProvider>
        ) : (
          children
        )}
      </body>
    </html>
  );
}
