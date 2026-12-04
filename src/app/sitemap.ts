import type { MetadataRoute } from "next";
import { SERVICES } from "@/lib/domain";
import { SITE_URL } from "@/lib/site";
import { categoryTree, listPublishedVehicles } from "@/server/queries/catalog";
import { listPublishedDestinations, listPublishedPosts } from "@/server/queries/publications";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const staticPaths = ["", "/prestations", "/vehicules", "/reservation", "/devenir-proprietaire", "/a-propos", "/destinations", "/actualites", "/partenaires", "/faq", "/contact", "/mentions-legales", "/confidentialite", "/cgv"];
  let vehicles: { slug: string; categorySlug: string | null; familySlug: string | null }[] = [];
  let tree: Awaited<ReturnType<typeof categoryTree>> = [];
  let destinations: { slug: string; updatedAt: Date }[] = [];
  let posts: { slug: string; updatedAt: Date }[] = [];
  try {
    [vehicles, destinations, posts, tree] = await Promise.all([listPublishedVehicles(), listPublishedDestinations(), listPublishedPosts({ limit: 500 }), categoryTree()]);
  } catch {}
  return [
    ...staticPaths.map((p) => ({ url: `${SITE_URL}${p}`, lastModified: now, changeFrequency: "weekly" as const, priority: p === "" ? 1 : 0.7 })),
    ...SERVICES.map((s) => ({ url: `${SITE_URL}/prestations/${s.slug}`, lastModified: now, changeFrequency: "monthly" as const, priority: 0.8 })),
    // Familles toujours (pages éditorialisées), sous-catégories seulement quand elles contiennent un véhicule publié.
    ...tree.flatMap((f) => [f, ...f.children.filter((c) => vehicles.some((v) => v.categorySlug === c.slug))]).map((c) => ({ url: `${SITE_URL}/vehicules/categorie/${c.slug}`, lastModified: now, changeFrequency: "weekly" as const, priority: 0.8 })),
    ...vehicles.map((v) => ({ url: `${SITE_URL}/vehicules/${v.slug}`, lastModified: now, changeFrequency: "weekly" as const, priority: 0.8 })),
    ...destinations.map((d) => ({ url: `${SITE_URL}/destinations/${d.slug}`, lastModified: d.updatedAt, changeFrequency: "monthly" as const, priority: 0.9 })),
    ...posts.map((p) => ({ url: `${SITE_URL}/actualites/${p.slug}`, lastModified: p.updatedAt, changeFrequency: "monthly" as const, priority: 0.6 })),
  ];
}
