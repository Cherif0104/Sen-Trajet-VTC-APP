import type { Metadata } from "next";
import Link from "next/link";
import { CtaBand, PageHero } from "@/components/site/blocks";
import { POST_KINDS, postKindLabel } from "@/lib/domain";
import { fdate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { listPublishedPosts } from "@/server/queries/publications";

export const metadata: Metadata = {
  title: "Actualités, missions et offres",
  description: "Les actualités de SENTRAJET PREMIUM : missions réalisées, offres du moment, guides pratiques et annonces de nos partenaires.",
  alternates: { canonical: "/actualites" },
};

export default async function NewsPage({ searchParams }: PageProps<"/actualites">) {
  const sp = await searchParams;
  const kind = typeof sp.type === "string" && POST_KINDS.some((k) => k.value === sp.type) ? sp.type : undefined;
  const posts = await listPublishedPosts({ kind });
  const tabs = [{ value: "", label: "Tout" }, ...POST_KINDS];
  return (
    <>
      <PageHero eyebrow="Actualités" title="Nos actualités, missions et offres" intro="Suivez nos missions sur le terrain, nos offres du moment et nos conseils pour bien préparer vos déplacements." image="/images/interurbain.webp" />
      <section className="bg-white py-12 md:py-16">
        <div className="container-page space-y-8">
          <nav className="flex flex-wrap gap-2" aria-label="Filtrer par type">
            {tabs.map((t) => {
              const active = (kind ?? "") === t.value;
              return (
                <Link
                  key={t.value || "all"}
                  href={t.value ? `/actualites?type=${t.value}` : "/actualites"}
                  className={cn("rounded-full border px-4 py-2 text-sm font-medium transition-colors", active ? "border-ink bg-ink text-white" : "border-border hover:border-gold")}
                  aria-current={active ? "page" : undefined}
                >
                  {t.label}
                </Link>
              );
            })}
          </nav>
          {posts.length === 0 ? (
            <div className="mx-auto max-w-xl rounded-2xl border border-dashed border-border p-10 text-center">
              <p className="font-semibold">Aucune publication pour le moment.</p>
              <p className="mt-2 text-sm text-muted-foreground">Nos prochaines actualités et offres seront publiées ici.</p>
            </div>
          ) : (
            <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {posts.map((p) => (
                <li key={p.id}>
                  <Link href={`/actualites/${p.slug}`} className="group flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-white transition-shadow hover:shadow-lg">
                    <span className="relative block aspect-[16/9] bg-mist">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.coverUrl ?? "/images/hero-sentrajet.webp"} alt="" className="absolute inset-0 size-full object-cover" loading="lazy" />
                    </span>
                    <span className="flex flex-1 flex-col gap-2 p-5">
                      <span className="text-xs font-semibold tracking-[0.2em] text-gold uppercase">
                        {p.kind === "annonce" ? `Annonce · ${p.sponsor}` : postKindLabel(p.kind)}
                      </span>
                      <span className="font-display text-xl font-semibold group-hover:text-gold">{p.title}</span>
                      <span className="line-clamp-3 text-sm text-muted-foreground">{p.excerpt}</span>
                      {p.publishedAt && <span className="mt-auto pt-2 text-xs text-muted-foreground">{fdate(p.publishedAt)}</span>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
      <CtaBand />
    </>
  );
}
