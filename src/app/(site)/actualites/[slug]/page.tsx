import { jsonLdHtml } from "@/lib/json-ld";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CtaBand, PageHero } from "@/components/site/blocks";
import { Paragraphs } from "@/components/site/paragraphs";
import { ButtonLink } from "@/components/ui/button-link";
import { postKindLabel } from "@/lib/domain";
import { fdate } from "@/lib/format";
import { SITE_URL } from "@/lib/site";
import { getPublishedPost } from "@/server/queries/publications";

// Pages préparées à la première visite puis mises en cache (régénérées toutes les 10 minutes ou à chaque modification).
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: PageProps<"/actualites/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const p = await getPublishedPost(slug);
  if (!p) return {};
  return {
    title: p.title,
    description: p.excerpt,
    alternates: { canonical: `/actualites/${p.slug}` },
    openGraph: { type: "article", title: p.title, description: p.excerpt, images: [{ url: p.coverUrl ?? "/images/hero-sentrajet.webp" }] },
  };
}

export default async function PostPage({ params }: PageProps<"/actualites/[slug]">) {
  const { slug } = await params;
  const p = await getPublishedPost(slug);
  if (!p) notFound();
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": p.kind === "actualite" || p.kind === "mission" ? "NewsArticle" : "Article",
    headline: p.title,
    description: p.excerpt,
    image: [p.coverUrl ? `${SITE_URL}${p.coverUrl}` : `${SITE_URL}/images/hero-sentrajet.webp`],
    datePublished: p.publishedAt?.toISOString(),
    dateModified: p.updatedAt.toISOString(),
    author: { "@type": "Organization", name: "SENTRAJET PREMIUM" },
    publisher: { "@type": "Organization", name: "SENTRAJET PREMIUM", logo: { "@type": "ImageObject", url: `${SITE_URL}/brand/logo-sentrajet.png` } },
    mainEntityOfPage: `${SITE_URL}/actualites/${p.slug}`,
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(jsonLd) }} />
      <PageHero
        eyebrow={p.kind === "annonce" ? `Annonce · ${p.sponsor}` : postKindLabel(p.kind)}
        title={p.title}
        intro={p.excerpt}
        image={p.coverUrl ?? "/images/interurbain.webp"}
      />
      <article className="bg-white py-14 md:py-20">
        <div className="container-page max-w-3xl space-y-8">
          {p.publishedAt && <p className="text-sm text-muted-foreground">Publié le {fdate(p.publishedAt)}</p>}
          {p.kind === "annonce" && (
            <p className="rounded-xl border border-border bg-mist p-4 text-sm text-muted-foreground">
              Contenu proposé par {p.sponsor}. SENTRAJET PREMIUM le publie avec l&apos;accord de l&apos;annonceur.
            </p>
          )}
          <Paragraphs text={p.body} />
          {p.ctaHref && (
            <ButtonLink href={p.ctaHref} className="h-12 px-6 text-base font-semibold" {...(p.ctaHref.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
              {p.ctaLabel ?? "En savoir plus"}
            </ButtonLink>
          )}
        </div>
      </article>
      <CtaBand />
    </>
  );
}
