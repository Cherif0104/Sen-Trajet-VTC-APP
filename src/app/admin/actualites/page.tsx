import { desc, eq } from "drizzle-orm";
import { PostForm } from "@/components/app/post-form";
import { Badge, Card, DataTable, EmptyState, FilterBar, FilterSelect, PageHeader, StatusBadge } from "@/components/app/ui";
import { requirePermission } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { qOf } from "@/server/queries/admin";
import { POST_KINDS } from "@/lib/domain";
import { fdate } from "@/lib/format";

export const metadata = { title: "Actualités & annonces" };

export default async function PostsAdminPage({ searchParams }: PageProps<"/admin/actualites">) {
  await requirePermission("content.manage");
  const sp = await searchParams;
  const kind = qOf(sp, "type");
  const db = await getDb();
  const rows = await db
    .select()
    .from(schema.posts)
    .where(kind ? eq(schema.posts.kind, kind) : undefined)
    .orderBy(desc(schema.posts.createdAt))
    .limit(300);
  return (
    <>
      <PageHeader
        title="Actualités & annonces"
        description="Actualités, missions réalisées, offres et annonces partenaires publiées sur la page « Actualités » et, si mises en avant, sur l'accueil."
      />
      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <div className="space-y-4">
          <FilterBar action="/admin/actualites" placeholder="">
            <FilterSelect name="type" value={kind} options={POST_KINDS} placeholder="Tous les types" />
          </FilterBar>
          <DataTable
            columns={[
              { key: "t", label: "Publication" },
              { key: "k", label: "Type" },
              { key: "s", label: "Statut" },
            ]}
            rows={rows.map((p) => ({
              key: p.id,
              href: `/admin/actualites/${p.id}`,
              cells: {
                t: (
                  <span>
                    <span className="block font-medium">{p.title}</span>
                    <span className="text-xs text-muted-foreground">{p.publishedAt ? `Publié le ${fdate(p.publishedAt)}` : `Créé le ${fdate(p.createdAt)}`}</span>
                  </span>
                ),
                k: <StatusBadge list={POST_KINDS} value={p.kind} />,
                s: (
                  <span className="flex flex-wrap gap-1">
                    {p.isPublished ? <Badge tone="success">En ligne</Badge> : <Badge>Brouillon</Badge>}
                    {p.isFeatured && <Badge tone="gold">Accueil</Badge>}
                  </span>
                ),
              },
            }))}
            empty={<EmptyState title="Aucune publication" text="Annoncez une offre, racontez une mission ou partagez une actualité." />}
          />
        </div>
        <Card title="Nouvelle publication" className="h-fit">
          <PostForm />
        </Card>
      </div>
    </>
  );
}
