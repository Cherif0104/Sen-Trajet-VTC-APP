import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  // Les déploiements de prévisualisation Vercel ne doivent pas concurrencer le site principal.
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") return { rules: [{ userAgent: "*", disallow: "/" }] };
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/admin", "/espace", "/proprietaire", "/chauffeur", "/api", "/connexion", "/inscription", "/premiere-connexion", "/acces-refuse", "/reservation/confirmation", "/d/", "/f/", "/o/", "/dossier/"],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
