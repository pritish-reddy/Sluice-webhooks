import { siteUrl } from "@/lib/site";
import type { Metadata } from "next";
import localFont from "next/font/local";
import { ClerkProvider } from "@clerk/nextjs";
import { Analytics } from "@vercel/analytics/next";
import Script from "next/script";
import { ThemeProvider } from "@/components/ui/theme";
import { clerkConfigured } from "@/lib/clerk-config";
import "./globals.css";
const inter = localFont({
  src: "./fonts/inter.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-inter",
});
export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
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
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <body>
        <Script id="theme-init" strategy="beforeInteractive">
          {`(() => {
            let stored = null;
            try {
              stored = localStorage.getItem("sluice:theme");
            } catch (error) {
              console.error("Could not read the saved theme preference.", error);
            }
            const theme =
              stored === "dark" || stored === "light"
                ? stored
                : window.matchMedia("(prefers-color-scheme: dark)").matches
                  ? "dark"
                  : "light";
            document.documentElement.dataset.theme = theme;
          })();`}
        </Script>
        <ThemeProvider>
          {clerkConfigured() ? (
            <ClerkProvider
              signInUrl="/sign-in"
              signUpUrl="/sign-up"
              afterSignOutUrl="/"
              signInFallbackRedirectUrl="/dashboard"
              signUpFallbackRedirectUrl="/dashboard"
              appearance={{
                variables: {
                  colorBackground: "var(--paper)",
                  colorForeground: "var(--text)",
                  colorMuted: "var(--wash)",
                  colorMutedForeground: "var(--muted)",
                  colorNeutral: "var(--text)",
                  colorInput: "var(--wash)",
                  colorInputForeground: "var(--text)",
                  colorBorder: "var(--line)",
                  colorRing: "var(--focus)",
                  colorPrimary: "#5048fa",
                  colorDanger: "var(--bad)",
                  colorSuccess: "var(--ok)",
                  colorWarning: "var(--warn)",
                  fontFamily: "var(--font-inter),sans-serif",
                  borderRadius: "0.65rem",
                },
                elements: {
                  cardBox: "accountCard",
                  headerTitle: "tracking-tight",
                  formFieldInput: "rounded-lg",
                  socialButtonsBlockButton:"rounded-lg",
                  footerActionLink:"font-semibold",
                  formButtonPrimary: "font-semibold",
                },
              }}
            >
              {children}
            </ClerkProvider>
          ) : (
            children
          )}
        </ThemeProvider>
        {process.env.VERCEL === "1" && <Analytics />}
      </body>
    </html>
  );
}
