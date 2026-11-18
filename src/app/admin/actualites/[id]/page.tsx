import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { ExternalLink } from "lucide-react";
import { ConfirmActionButton } from "@/components/app/confirm-action";
import { PostForm } from "@/components/app/post-form";
import { Card, PageHeader, StatusBadge } from "@/components/app/ui";
import { ButtonLink } from "@/components/ui/button-link";
import { requirePermission } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { deletePost } from "@/server/actions/admin-publications";
import { POST_KINDS } from "@/lib/domain";

export default async function PostAdminDetail({ params }: PageProps<"/admin/actualites/[id]">) {
  await requirePermission("content.manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = await getDb();
  const [p] = await db.select().from(schema.posts).where(eq(schema.posts.id, id)).limit(1);
  if (!p) notFound();
  return (
    <>
      <PageHeader
        back={{ href: "/admin/actualites", label: "Actualités & annonces" }}
        title={p.title}
        description={<StatusBadge list={POST_KINDS} value={p.kind} />}
        actions={
          <div className="flex gap-2">
            {p.isPublished && (
              <ButtonLink href={`/actualites/${p.slug}`} target="_blank" variant="outline">
                <ExternalLink className="size-4" /> Voir sur le site
              </ButtonLink>
            )}
            <ConfirmActionButton action={deletePost} fields={{ id: p.id }} confirm={`Supprimer « ${p.title} » ?`} variant="ghost" className="text-destructive">
              Supprimer
            </ConfirmActionButton>
          </div>
        }
      />
      <Card className="max-w-3xl">
        <PostForm post={p} />
      </Card>
    </>
  );
}
