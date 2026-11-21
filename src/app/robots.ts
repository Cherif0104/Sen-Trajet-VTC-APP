import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/espace", "/proprietaire", "/chauffeur", "/api", "/connexion", "/inscription", "/f/"] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
