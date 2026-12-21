export const canonical = "https://sluice.site";
export const siteUrl = process.env.SITE_URL ||
  (process.env.NODE_ENV === "development" ? "http://localhost:3000" : canonical);

// Validate at build time, before Next inlines public values. Never put a value in the error.
export function validateDeployment(env: Record<string, string | undefined>) {
  const publishable = env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  const secret = env.CLERK_SECRET_KEY;
  if (env.VERCEL_ENV === "preview" &&
      (publishable?.startsWith("pk_live_") || secret?.startsWith("sk_live_"))) {
    throw new Error("Production Clerk keys cannot be used in previews");
  }
  if (env.VERCEL_ENV !== "production" && env.SITE_URL !== canonical &&
      !publishable?.startsWith("pk_live_") && !secret?.startsWith("sk_live_")) return;
  if (env.SITE_URL !== canonical) throw new Error("Invalid production SITE_URL");
  const base = env.NEXT_PUBLIC_API_BASE_URL ?? "";
  if (!/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(base) ||
      /\.(localhost|internal|local|vercel\.app)$/.test(base)) {
    throw new Error("Expected the public Railway HTTPS origin in NEXT_PUBLIC_API_BASE_URL");
  }
  if (!/^pk_live_\S+$/.test(publishable ?? "") || !/^sk_live_\S+$/.test(secret ?? "")) {
    throw new Error("Production requires both Clerk production keys");
  }
}
