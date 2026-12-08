import Link from "next/link";
import { notFound } from "next/navigation";
import { Phone } from "lucide-react";
import { and, desc, eq, sql } from "drizzle-orm";
import { EntityDocuments } from "@/components/app/entity-documents";
import { PersonAvatar } from "@/components/app/person-avatar";
import { PhotoUploadForm } from "@/components/app/photo-upload-form";
import { CustomerForm } from "@/components/app/customer-form";
import { Card, PageHeader, StatCard, StatusBadge } from "@/components/app/ui";
import { ButtonLink } from "@/components/ui/button-link";
import { AccessQuickSend, SpaceAccess } from "@/components/app/space-access";
import { spaceAccessProps } from "@/server/access";
import { requirePermission } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { CONTRACT_STATUSES, CUSTOMER_STATUSES, DOC_TYPES, INVOICE_STATUSES, MESSAGE_STATUSES, MISSION_STATUSES, QUOTE_STATUSES, REQUEST_STATUSES, contractTypeLabel, serviceLabel } from "@/lib/domain";
import { OFFICIAL_KINDS, type OfficialKind } from "@/lib/official-documents";
import { OFFICIAL_STATUS_LIST } from "@/lib/official-status";
import { fcfa, fdate } from "@/lib/format";
import { can } from "@/lib/permissions";
import { paymentRequestsOfCustomers, paymentsOfCustomers } from "@/server/queries/payments";
import { PAYMENT_REQUEST_STATUSES, paymentCategoryLabel, paymentMethodLabel, paymentRequestKindLabel } from "@/lib/domain";

const CUSTOMER_DOCS = DOC_TYPES.filter((d) => ["piece_identite", "contrat", "attestation", "facture", "autre"].includes(d.value));

export default async function CustomerDetail({ params }: PageProps<"/admin/clients/[id]">) {
  const user = await requirePermission("customers.manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = await getDb();
  const [c] = await db.select().from(schema.customers).where(eq(schema.customers.id, id)).limit(1);
  if (!c) notFound();
  const [access, docs, requests, quotes, invoices, missions, totals] = await Promise.all([
    spaceAccessProps("client", c),
    db.select().from(schema.documents).where(and(eq(schema.documents.entityType, "customer"), eq(schema.documents.entityId, id))).orderBy(desc(schema.documents.createdAt)),
    db.select().from(schema.requests).where(eq(schema.requests.customerId, id)).orderBy(desc(schema.requests.createdAt)).limit(50),
    db.select().from(schema.quotes).where(eq(schema.quotes.customerId, id)).orderBy(desc(schema.quotes.createdAt)).limit(50),
    db.select().from(schema.invoices).where(eq(schema.invoices.customerId, id)).orderBy(desc(schema.invoices.createdAt)).limit(50),
    db.select().from(schema.missions).where(eq(schema.missions.customerId, id)).orderBy(desc(schema.missions.startAt)).limit(50),
    db
      .select({
        billed: sql<number>`coalesce(sum(case when ${schema.invoices.status} <> 'annulee' and ${schema.invoices.status} <> 'brouillon' then ${schema.invoices.total} end), 0)::int`,
        paid: sql<number>`coalesce(sum(case when ${schema.invoices.status} <> 'annulee' then ${schema.invoices.amountPaid} end), 0)::int`,
      })
      .from(schema.invoices)
      .where(eq(schema.invoices.customerId, id)),
  ]);
  const t = totals[0] ?? { billed: 0, paid: 0 };
  const canContracts = can(user.role, "contracts.manage");
  const [contracts, officials, messages] = await Promise.all([
    canContracts ? db.select().from(schema.contracts).where(eq(schema.contracts.customerId, id)).orderBy(desc(schema.contracts.createdAt)).limit(30) : [],
    canContracts ? db.select().from(schema.officialDocuments).where(eq(schema.officialDocuments.customerId, id)).orderBy(desc(schema.officialDocuments.createdAt)).limit(30) : [],
    can(user.role, "messages.manage") ? db.select().from(schema.messages).where(eq(schema.messages.customerId, id)).orderBy(desc(schema.messages.createdAt)).limit(20) : [],
  ]);
  const canMoney = can(user.role, "invoices.manage") || can(user.role, "quotes.manage");
  const [payRequests, payments] = canMoney ? await Promise.all([paymentRequestsOfCustomers([c.id]), paymentsOfCustomers([c.id])]) : [[], []];
  const docHref = (x: { quoteId: string | null; invoiceId: string | null }) => (x.invoiceId ? `/admin/factures/${x.invoiceId}` : `/admin/devis/${x.quoteId}`);
  return (
    <>
      <PageHeader
        back={{ href: "/admin/clients", label: "Clients" }}
        title={c.companyName ?? c.fullName}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge list={CUSTOMER_STATUSES} value={c.status} />
            {c.status === "prospect" && "devient client dès qu'un devis est accepté · "}
            {c.userId ? "Dispose d'un compte sur l'espace client" : "Pas de compte sur l'espace client"}
          </span>
        }
        actions={
          <>
            {access && <AccessQuickSend {...access} />}
            {c.phone && (
              <ButtonLink href={`tel:${c.phone.replace(/\s/g, "")}`} variant="outline">
                <Phone className="size-4" /> Appeler
              </ButtonLink>
            )}
            {can(user.role, "missions.manage") && (
              <ButtonLink href={`/admin/missions/nouvelle?client=${c.id}`} variant="outline">
                Planifier une mission
              </ButtonLink>
            )}
            {canContracts && (
              <ButtonLink href={`/admin/documents/nouveau?client=${c.id}`} variant="outline">
                Document officiel
              </ButtonLink>
            )}
            {can(user.role, "quotes.manage") && <ButtonLink href={`/admin/devis/nouveau?client=${c.id}`}>Créer un devis</ButtonLink>}
          </>
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-3 md:gap-4 md:grid-cols-3 max-md:[&>*:last-child:nth-child(odd)]:col-span-2">
        <StatCard label="Missions" value={missions.length} />
        <StatCard label="Facturé TTC" value={fcfa(t.billed)} />
        <StatCard label="Reste à payer" value={fcfa(Math.max(0, t.billed - t.paid))} />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
        <div className="order-last min-w-0 space-y-6 xl:order-none">
          <Card title="Fiche">
            <div className="mb-5 flex items-center gap-4">
              <PersonAvatar name={c.companyName ?? c.fullName} fileId={c.photoFileId} size="lg" />
              <div className="min-w-0 flex-1">
                <PhotoUploadForm target="customer" id={c.id} />
              </div>
            </div>
            <CustomerForm customer={c} />
          </Card>
          <EntityDocuments entityType="customer" entityId={c.id} docs={docs} docTypes={CUSTOMER_DOCS} canEdit title="Documents du client" />
        </div>
        <div className="min-w-0 space-y-6">
          <Card title="Accès à l'espace client">
            <SpaceAccess {...access} />
          </Card>
          <Card title="Demandes">
            <SimpleList
              empty="Aucune demande."
              items={requests.map((r) => ({ id: r.id, href: `/admin/demandes/${r.id}`, title: `${r.reference} · ${serviceLabel(r.serviceType)}`, meta: fdate(r.createdAt), badge: <StatusBadge list={REQUEST_STATUSES} value={r.status} /> }))}
            />
          </Card>
          <Card title="Devis">
            <SimpleList
              empty="Aucun devis."
              items={quotes.map((q) => ({ id: q.id, href: `/admin/devis/${q.id}`, title: q.number, meta: fcfa(q.total), badge: <StatusBadge list={QUOTE_STATUSES} value={q.status} /> }))}
            />
          </Card>
          <Card title="Missions">
            <SimpleList
              empty="Aucune mission."
              items={missions.map((m) => ({ id: m.id, href: `/admin/missions/${m.id}`, title: `${fdate(m.startAt)} · ${[m.pickup, m.destination].filter(Boolean).join(" → ") || m.reference}`, meta: m.reference, badge: <StatusBadge list={MISSION_STATUSES} value={m.status} /> }))}
            />
          </Card>
          {canMoney && (
            <Card title="Paiements">
              {payRequests.some((x) => x.r.status === "declaree" || x.r.status === "demandee") && (
                <ul className="mb-4 space-y-2 text-sm">
                  {payRequests
                    .filter((x) => x.r.status === "declaree" || x.r.status === "demandee")
                    .map(({ r, quoteNumber, invoiceNumber }) => (
                      <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-mist px-3 py-2">
                        <Link href={docHref(r)} className="hover:text-gold">
                          {paymentRequestKindLabel(r.kind)} {fcfa(r.declaredAmount ?? r.amount)} · <span className="font-mono text-xs">{invoiceNumber ?? quoteNumber}</span>
                        </Link>
                        <StatusBadge list={PAYMENT_REQUEST_STATUSES} value={r.status} />
                      </li>
                    ))}
                </ul>
              )}
              {payments.length ? (
                <ul className="-my-2 divide-y divide-border text-sm">
                  {payments.slice(0, 20).map(({ p, quoteNumber, invoiceNumber }) => (
                    <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span>
                        {fdate(p.paidAt)} · {paymentCategoryLabel(p.category) || "Règlement"} · {paymentMethodLabel(p.method)}
                        <Link href={docHref(p)} className="ml-1 font-mono text-xs text-muted-foreground hover:text-gold">
                          {invoiceNumber ?? quoteNumber}
                        </Link>
                      </span>
                      <span className="flex items-center gap-3">
                        <span className="font-medium">{fcfa(p.amount)}</span>
                        <a href={`/api/recu/${p.id}`} target="_blank" rel="noreferrer" className="text-xs text-gold hover:underline">
                          Reçu
                        </a>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Aucun encaissement pour ce client.</p>
              )}
            </Card>
          )}
          <Card title="Factures">
            <SimpleList
              empty="Aucune facture."
              items={invoices.map((i) => ({ id: i.id, href: `/admin/factures/${i.id}`, title: i.number, meta: i.status === "emise" || i.status === "partielle" ? `reste ${fcfa(i.total - i.amountPaid)}` : fcfa(i.total), badge: <StatusBadge list={INVOICE_STATUSES} value={i.status} /> }))}
            />
          </Card>
          {canContracts && (
            <Card title="Contrats">
              <SimpleList
                empty="Aucun contrat."
                items={contracts.map((k) => ({ id: k.id, href: `/admin/contrats/${k.id}`, title: `${k.number} · ${contractTypeLabel(k.type)}`, meta: k.endDate ? `jusqu'au ${fdate(k.endDate)}` : "", badge: <StatusBadge list={CONTRACT_STATUSES} value={k.status} /> }))}
              />
            </Card>
          )}
          {canContracts && (
            <Card title="Documents officiels">
              <SimpleList
                empty="Aucun document officiel."
                items={officials.map((o) => ({ id: o.id, href: `/admin/documents/${o.id}`, title: `${o.number} · ${OFFICIAL_KINDS[o.kind as OfficialKind]?.short ?? o.kind}`, meta: fdate(o.documentDate), badge: <StatusBadge list={OFFICIAL_STATUS_LIST} value={o.status} /> }))}
              />
            </Card>
          )}
          {messages.length > 0 && (
            <Card title="Messages reçus">
              <SimpleList
                empty="Aucun message."
                items={messages.map((m) => ({ id: m.id, href: "/admin/messages", title: m.subject, meta: fdate(m.createdAt), badge: <StatusBadge list={MESSAGE_STATUSES} value={m.status} /> }))}
              />
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

function SimpleList({ items, empty }: { items: { id: string; href: string; title: string; meta: string; badge: React.ReactNode }[]; empty: string }) {
  if (items.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="-my-2 divide-y divide-border text-sm">
      {items.map((i) => (
        <li key={i.id}>
          <Link href={i.href} className="flex items-center justify-between gap-2 py-3 hover:text-gold">
            <span className="min-w-0 truncate">{i.title}</span>
            <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
              {i.meta} {i.badge}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
