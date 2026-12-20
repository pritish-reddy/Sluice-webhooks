import type { MetadataRoute } from "next";
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/dashboard", "/sign-in", "/sign-up"],
    },
    sitemap: new URL(
      "/sitemap.xml",
      process.env.SITE_URL || "http://localhost:3000",
    ).href,
  };
}
