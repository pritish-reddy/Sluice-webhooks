import type { MetadataRoute } from "next";
import { articles, docUrl } from "@/features/docs/articles";
export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", ...articles.map((a) => docUrl(a.slug))].map((path) => ({
    url: new URL(path, process.env.SITE_URL || "http://localhost:3000").href,
  }));
}
