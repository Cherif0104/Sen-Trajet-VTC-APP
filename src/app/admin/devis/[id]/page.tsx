import { notFound } from "next/navigation";
import { and, asc, desc, eq, inArray, like, ne, or } from "drizzle-orm";
import { QuoteForm } from "@/components/app/quote-form";
import { ConfirmActionButton } from "@/components/app/confirm-action";
import { Card, KeyValues, PageHeader, StatusBadge } from "@/components/app/ui";
import { ButtonLink } from "@/components/ui/button-link";
import { NextStep } from "@/components/app/next-step";
import { accessReminder, autoSpaceAccess } from "@/server/access";
import { requirePermission } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { agentOptions } from "@/server/queries/admin";
import { AgentRequest } from "@/components/app/agent-request";
import { deleteQuote, duplicateQuote, saveQuoteNotes, sendQuote, setQuoteStatus } from "@/server/actions/admin-commercial";
import { DocNotesForm, DocTotals, RevisionsCard } from "@/components/app/doc-extras";
import { QUOTE_STATUSES, approvalKindLabel } from "@/lib/domain";
import { fcfa, fdate, fdatetime } from "@/lib/format";
import { can } from "@/lib/permissions";
import { FileActions } from "@/components/app/file-actions";
import { QuoteDeposit } from "@/components/app/quote-deposit";
import { WhatsAppComposer } from "@/components/app/whatsapp-composer";
import { getSettings } from "@/server/settings";
import { quoteTemplates } from "@/lib/whatsapp";
import { SITE_URL } from "@/lib/site";
import { NegotiationCard, NegotiationThread } from "@/components/app/negotiation";
import { PaymentRequestsCard } from "@/components/app/payment-requests";
import { dueOf } from "@/server/payments";
import { paymentRequestsFor } from "@/server/queries/payments";

export default async function QuoteDetail({ params }: PageProps<"/admin/devis/[id]">) {
  const user = await requirePermission("quotes.manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = await getDb();
  const [q] = await db.select().from(schema.quotes).where(eq(schema.quotes.id, id)).limit(1);
  if (!q) notFound();
  const [customer, request, invoice, mission, deposits] = await Promise.all([
    q.customerId ? db.select().from(schema.customers).where(eq(schema.customers.id, q.customerId)).then((r) => r[0]) : undefined,
    q.requestId ? db.select().from(schema.requests).where(eq(schema.requests.id, q.requestId)).then((r) => r[0]) : undefined,
    db
      .select({ id: schema.invoices.id, number: schema.invoices.number })
      .from(schema.invoices)
      .where(and(eq(schema.invoices.quoteId, q.id), ne(schema.invoices.status, "annulee")))
      .then((r) => r[0]),
    db
      .select({ id: schema.missions.id, reference: schema.missions.reference })
      .from(schema.missions)
      .where(or(eq(schema.missions.quoteId, q.id), q.requestId ? eq(schema.missions.requestId, q.requestId) : and(eq(schema.missions.customerId, q.customerId ?? q.id), like(schema.missions.notes, `Selon devis ${q.number}%`))))
      .then((r) => r[0]),
    db.select().from(schema.payments).where(eq(schema.payments.quoteId, q.id)).orderBy(asc(schema.payments.paidAt)),
  ]);
  const [due, payRequests] = await Promise.all([dueOf(db, { quoteId: q.id }), paymentRequestsFor({ quoteId: q.id, alsoInvoiceId: invoice?.id })]);
  const paymentCard = <PaymentRequestsCard due={due} rows={payRequests} docRef={due?.doc === "facture" ? { invoiceId: due.id } : { quoteId: q.id }} canRequest={can(user.role, "quotes.manage") || (due?.doc === "facture" && can(user.role, "invoices.manage"))} canConfirm={can(user.role, "invoices.manage")} />;
  const depositCard = (
    <QuoteDeposit quoteId={q.id} total={q.total} pct={q.depositPct} amount={q.depositAmount} deposits={deposits} canRecord={can(user.role, "invoices.manage")} invoiceNumber={invoice?.number ?? null} />
  );
  const [settings, quoteAgents, billingAgents, agentAsks] = await Promise.all([
    getSettings(),
    agentOptions("quotes.manage"),
    agentOptions("invoices.manage"),
    db
      .select({ a: schema.approvals, decider: schema.users.fullName })
      .from(schema.approvals)
      .leftJoin(schema.users, eq(schema.users.id, schema.approvals.decidedBy))
      .where(and(eq(schema.approvals.entityId, q.id), inArray(schema.approvals.kind, ["quote_validation", "billing_request"])))
      .orderBy(desc(schema.approvals.createdAt)),
  ]);
  const pendingAsk = (kind: string) => agentAsks.some(({ a }) => a.kind === kind && a.status === "en_attente");
  const agentKinds = [
    ...(!invoice && !q.validatedAt && !pendingAsk("quote_validation") ? [{ value: "quote_validation", label: "Valider le devis" }] : []),
    ...(q.status === "accepte" && !invoice && !pendingAsk("billing_request") ? [{ value: "billing_request", label: "Établir la facture" }] : []),
  ];
  const others = (list: { value: string; label: string }[]) => list.filter((o) => o.value !== user.id);
  const validator = q.validatedBy ? (await db.select({ n: schema.users.fullName }).from(schema.users).where(eq(schema.users.id, q.validatedBy)))[0]?.n : null;
  const agentCard = (
    <Card title="Confier à un agent">
      {q.validatedAt && (
        <p className="mb-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Devis validé{validator ? ` par ${validator}` : ""} le {fdatetime(q.validatedAt)}.
        </p>
      )}
      {agentAsks.length > 0 && (
        <ul className="mb-3 space-y-1 text-sm">
          {agentAsks.map(({ a, decider }) => (
            <li key={a.id} className="flex flex-wrap justify-between gap-2">
              <span>{approvalKindLabel(a.kind)}</span>
              <span className={a.status === "en_attente" ? "text-amber-700" : a.status === "approuve" ? "text-emerald-700" : "text-destructive"}>
                {a.status === "en_attente" ? `chez ${a.approverLabel}` : `${a.status === "approuve" ? "fait" : "refusé"} par ${decider ?? "—"}${a.comment ? ` : ${a.comment}` : ""}`}
              </span>
            </li>
          ))}
        </ul>
      )}
      {agentKinds.length ? (
        <AgentRequest quoteId={q.id} kinds={agentKinds} agents={{ quote_validation: others(quoteAgents), billing_request: others(billingAgents) }} />
      ) : (
        <p className="text-sm text-muted-foreground">
          {invoice ? "Ce devis est facturé : les étapes suivantes se gèrent depuis la facture." : "Demande en cours : l'agent est notifié. Une fois le devis accepté, vous pourrez confier l'établissement de la facture."}
        </p>
      )}
    </Card>
  );
  const received = deposits.reduce((sum, d) => sum + d.amount, 0);
  const access = customer ? await accessReminder(customer.userId ?? (await autoSpaceAccess("client", customer.id, user.id))) : null;
  const waTemplates =
    q.shareToken && !["refuse", "expire"].includes(q.status)
      ? quoteTemplates({
          name: customer?.fullName ?? request?.contactName,
          number: q.number,
          total: q.total,
          url: `${SITE_URL}/d/${q.shareToken}`,
          validUntil: q.validUntil,
          depositAmount: q.depositAmount,
          depositReceived: received,
          waveLink: settings.finance.waveLink,
          access,
        })
      : null;
  const express = (q.pricing as { mode?: string } | null)?.mode === "express" ? (q.pricing as Express) : null;
  const circuit = (q.pricing as { mode?: string } | null)?.mode === "circuit" ? (q.pricing as Circuit) : null;
  const sim = circuit ? null : (q.pricing as { vehicle?: string; days?: number; km?: number; marginPct?: number; result?: { totalCost: number; margin: number; marginPct: number; includedKm: number; extraKm: number } } | null);
  const draft = q.status === "brouillon";
  const expired = !!q.validUntil && q.validUntil < new Date().toISOString().slice(0, 10);

  return (
    <>
      <PageHeader
        back={request ? { href: `/admin/demandes/${request.id}`, label: `Demande ${request.reference}` } : { href: "/admin/devis", label: "Devis" }}
        title={`Devis ${q.number}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge list={QUOTE_STATUSES} value={q.status} />
            {q.sentAt && `Envoyé le ${fdatetime(q.sentAt)}`}
            {q.respondedAt && ` · Réponse le ${fdatetime(q.respondedAt)}`}
          </span>
        }
        actions={
          <>
            <FileActions src={`/api/pdf/devis/${q.id}`} title={`Devis ${q.number}`} viewLabel="Voir le PDF" />
            {waTemplates && (
              <WhatsAppComposer kind="devis" id={q.id} phone={customer?.phone ?? request?.phone ?? null} templates={waTemplates} initial={q.status === "accepte" ? "acompte" : "devis"} label={draft ? "Envoyer par WhatsApp" : "WhatsApp"} variant={draft ? "default" : "outline"} />
            )}
            {draft && (
              <ConfirmActionButton
                action={sendQuote}
                fields={{ id: q.id }}
                confirm={
                  customer?.email || request?.email
                    ? `Envoyer le devis ${q.number} (${fcfa(q.total)} TTC) au client par e-mail ?`
                    : `Le client n'a pas d'e-mail. Marquer le devis ${q.number} comme envoyé ? Transmettez-lui ensuite le PDF par WhatsApp ou en main propre.`
                }
              >
                {customer?.email || request?.email ? "Envoyer au client" : "Marquer comme envoyé"}
              </ConfirmActionButton>
            )}
            {q.status === "envoye" && (
              <ConfirmActionButton action={sendQuote} fields={{ id: q.id }} variant="outline" confirm={customer?.email || request?.email ? `Renvoyer le devis ${q.number} (${fcfa(q.total)} TTC) au client par e-mail ?` : `Le client n'a pas d'e-mail : transmettez-lui le PDF à jour par WhatsApp.`}>
                Renvoyer au client
              </ConfirmActionButton>
            )}
            {q.status === "accepte" && can(user.role, "invoices.manage") && !invoice && <ButtonLink href={`/admin/factures/nouvelle?devis=${q.id}`}>Générer la facture</ButtonLink>}
            {q.status === "accepte" && can(user.role, "missions.manage") && !mission && (
              <ButtonLink href={`/admin/missions/nouvelle?devis=${q.id}`} variant="outline">
                Planifier la mission
              </ButtonLink>
            )}
            {mission && (
              <ButtonLink href={`/admin/missions/${mission.id}`} variant="outline">
                Mission {mission.reference}
              </ButtonLink>
            )}
            {invoice && (
              <ButtonLink href={`/admin/factures/${invoice.id}`} variant="outline">
                Facture {invoice.number}
              </ButtonLink>
            )}
          </>
        }
      />
      <NextStep user={user} id={q.id} self={`/admin/devis/${q.id}`} />

      {draft ? (
        <div className="space-y-4">
          {sim?.result && <SimulationCard sim={sim} />}
          {express && <ExpressCard p={express} />}
          {circuit && <CircuitCard p={circuit} />}
          <Card title="Modifier le brouillon">
            <QuoteForm quote={q} defaults={{ taxRate: q.taxRate, validUntil: q.validUntil ?? "" }} />
          </Card>
          {depositCard}
          {agentCard}
          <div className="flex justify-end">
            <ConfirmActionButton action={deleteQuote} fields={{ id: q.id }} confirm="Supprimer définitivement ce brouillon ?" variant="ghost" className="text-destructive">
              Supprimer le brouillon
            </ConfirmActionButton>
          </div>
        </div>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
          <Card title="Détail">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="pb-2 font-medium">Désignation</th>
                  <th className="pb-2 text-right font-medium">Qté</th>
                  <th className="pb-2 text-right font-medium">PU HT</th>
                  <th className="pb-2 text-right font-medium">Total HT</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {q.items.map((it, i) => (
                  <tr key={i}>
                    <td className="py-2">{it.label}</td>
                    <td className="py-2 text-right">{it.quantity}</td>
                    <td className="py-2 text-right">{fcfa(it.unitPrice)}</td>
                    <td className="py-2 text-right">{fcfa(it.quantity * it.unitPrice)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <DocTotals d={q}>
              {q.depositAmount > 0 && (
                <p className="flex justify-between text-muted-foreground">
                  <span>Acompte à la commande{q.depositPct ? ` (${String(q.depositPct).replace(".", ",")} %)` : ""}</span>
                  <span>{fcfa(q.depositAmount)}</span>
                </p>
              )}
              {deposits.length > 0 && (
                <p className="flex justify-between text-emerald-700">
                  <span>Acompte reçu</span>
                  <span>{fcfa(deposits.reduce((s, d) => s + d.amount, 0))}</span>
                </p>
              )}
            </DocTotals>
            {invoice ? (
              <p className="mt-4 text-sm text-muted-foreground">La facture {invoice.number} a été établie à partir de ce devis : les montants se modifient sur la facture.</p>
            ) : (
              <details className="mt-5 rounded-xl border border-border p-3 open:pb-4">
                <summary className="cursor-pointer text-sm font-semibold">Modifier le devis (lignes, remise, client, validité)</summary>
                <p className="mt-2 mb-4 text-xs text-muted-foreground">La version précédente est gardée dans l&apos;historique. Renvoyez ensuite le devis pour que le client reçoive la nouvelle version.</p>
                <QuoteForm quote={q} defaults={{ taxRate: q.taxRate, validUntil: q.validUntil ?? "" }} />
              </details>
            )}
          </Card>
          <div className="space-y-6">
            <Card title={q.status === "negociation" ? "Négociation en cours" : "Réponse du client"}>
              {q.status === "negociation" ? (
                <NegotiationCard quote={q} expired={expired} validityDays={settings.finance.quoteValidityDays} />
              ) : q.status === "envoye" ? (
                <>
                  <p className="mb-3 text-sm text-muted-foreground">
                    {expired ? "La date de validité est dépassée : le devis ne peut plus être accepté. Dupliquez-le pour envoyer une offre à jour." : "Le client peut répondre depuis son espace. Si la réponse arrive par téléphone ou e-mail, enregistrez-la ici."}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {!expired && (
                      <ConfirmActionButton action={setQuoteStatus} fields={{ id: q.id, status: "accepte" }} confirm="Marquer ce devis comme accepté par le client ?" success="Devis marqué comme accepté.">
                        Accepté
                      </ConfirmActionButton>
                    )}
                    <ConfirmActionButton action={setQuoteStatus} fields={{ id: q.id, status: "refuse" }} confirm="Marquer ce devis comme refusé ?" variant="outline" success="Devis marqué comme refusé.">
                      Refusé
                    </ConfirmActionButton>
                    <ConfirmActionButton action={setQuoteStatus} fields={{ id: q.id, status: "expire" }} confirm="Marquer ce devis comme expiré ?" variant="outline" success="Devis marqué comme expiré.">
                      Expiré
                    </ConfirmActionButton>
                  </div>
                  <div className="mt-4">
                    <NegotiationCard quote={q} expired={expired} validityDays={settings.finance.quoteValidityDays} />
                  </div>
                </>
              ) : (
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">
                    Réponse enregistrée{q.respondedAt ? ` le ${fdatetime(q.respondedAt)}` : ""}. Vous pouvez encore modifier le devis ci-contre, ou le dupliquer en nouveau brouillon.
                  </p>
                  <NegotiationThread steps={q.negotiation} />
                </div>
              )}
              <div className="mt-4 border-t border-border pt-4">
                <ConfirmActionButton action={duplicateQuote} fields={{ id: q.id }} confirm="Créer un nouveau brouillon à partir de ce devis ?" variant="ghost">
                  Dupliquer en nouveau brouillon
                </ConfirmActionButton>
                {!invoice && (
                  <ConfirmActionButton action={deleteQuote} fields={{ id: q.id }} confirm={`Supprimer définitivement le devis ${q.number} ? Il disparaîtra aussi de l'espace du client.`} variant="ghost" className="text-destructive">
                    Supprimer le devis
                  </ConfirmActionButton>
                )}
              </div>
            </Card>
            {sim?.result && <SimulationCard sim={sim} />}
            {express && <ExpressCard p={express} />}
            {circuit && <CircuitCard p={circuit} />}
            {depositCard}
            {q.status !== "refuse" && q.status !== "expire" && paymentCard}
            {agentCard}
            <DocNotesForm action={saveQuoteNotes} id={q.id} notes={q.notes} title="Conditions et remarques" hint="Modifiables à tout moment : le PDF du devis est mis à jour dès l'enregistrement." />
            <RevisionsCard revisions={q.revisions} />
            <Card title="Client">
              <KeyValues
                className="sm:grid-cols-1"
                items={[
                  ["Client", customer ? <a key="c" href={`/admin/clients/${customer.id}`} className="text-gold hover:underline">{customer.companyName ?? customer.fullName}</a> : "—"],
                  ["E-mail", customer?.email ?? request?.email],
                  ["Validité", q.validUntil ? fdate(q.validUntil) : null],
                ]}
              />
            </Card>
          </div>
        </div>
      )}
    </>
  );
}

function SimulationCard({ sim }: { sim: { vehicle?: string; days?: number; km?: number; result?: { totalCost: number; margin: number; marginPct: number; includedKm: number; extraKm: number } } }) {
  const r = sim.result!;
  return (
    <Card title="Simulation (usage interne)">
      <KeyValues
        className="sm:grid-cols-2"
        items={[
          ["Véhicule", sim.vehicle],
          ["Durée et distance", `${sim.days} jour(s) · ${sim.km} km (${r.includedKm} inclus${r.extraKm ? `, ${r.extraKm} en supplément` : ""})`],
          ["Coût estimé", fcfa(r.totalCost)],
          ["Marge estimée", `${fcfa(r.margin)} (${String(r.marginPct).replace(".", ",")} %)`],
        ]}
      />
      <p className="mt-3 text-xs text-muted-foreground">Estimation faite avant la prestation. Les dépenses réelles de la mission apparaissent dans Rentabilité pour comparer.</p>
    </Card>
  );
}

type Circuit = {
  formula: string;
  stops: string[];
  routes?: { name: string; stops: string[]; km: number }[];
  km: number;
  people: number;
  input: { days: number; nights: number; fuelPricePerLiter: number; marginPct: number };
  option: { label: string; seats: number; source: string; consumptionL100: number | null };
  result: { total?: number; price?: number; cost?: number | { total: number }; margin?: number; unit?: number };
};

function CircuitCard({ p }: { p: Circuit }) {
  const cost = typeof p.result.cost === "number" ? p.result.cost : p.result.cost?.total;
  return (
    <Card title="Chiffrage du circuit (usage interne)">
      <KeyValues
        className="sm:grid-cols-2"
        items={[
          [
            p.routes && p.routes.length > 1 ? "Itinéraires" : "Itinéraire",
            p.routes?.length ? (
              <span key="r" className="whitespace-pre-line">
                {p.routes.map((r) => `${r.name ? `${r.name} : ` : ""}${r.stops.join(" → ")} (${r.km.toLocaleString("fr-FR")} km)`).join("\n")}
              </span>
            ) : (
              p.stops.join(" → ")
            ),
          ],
          ["Kilométrage", `${p.km.toLocaleString("fr-FR")} km`],
          ["Durée", `${p.input.days} jour${p.input.days > 1 ? "s" : ""}, ${p.input.nights} nuit${p.input.nights > 1 ? "s" : ""}`],
          ["Véhicule", `${p.option.label} · ${p.option.seats} places${p.option.source === "partenaire" ? " (location partenaire)" : ""}`],
          ["Effectif", p.people ? `${p.people} personnes` : null],
          ["Carburant", p.formula === "seche" ? "À la charge du client" : `${p.input.fuelPricePerLiter ? `litre à ${fcfa(p.input.fuelPricePerLiter)}` : "coût au km du véhicule"}${p.option.consumptionL100 ? `, ${String(p.option.consumptionL100).replace(".", ",")} L/100 km` : ""}`],
          ["Coût estimé", cost !== undefined ? fcfa(cost) : null],
          ["Marge", p.result.margin !== undefined ? `${fcfa(p.result.margin)} (cible ${p.input.marginPct} %)` : null],
        ]}
      />
    </Card>
  );
}

type Express = { service: string; unitPrice: number; quantity: number; professional: boolean; discountPct: number; relayedBy: string | null; message: string | null };

function ExpressCard({ p }: { p: Express }) {
  return (
    <Card title="Demande d'origine (usage interne)">
      <KeyValues
        className="sm:grid-cols-2"
        items={[
          ["Transmise par", p.relayedBy],
          ["Tarif", p.professional && p.discountPct > 0 ? `Professionnel, remise de ${String(p.discountPct).replace(".", ",")} %` : "Standard"],
        ]}
      />
      {p.message && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-muted-foreground">Message collé</summary>
          <p className="mt-2 rounded-lg bg-mist p-3 whitespace-pre-line">{p.message}</p>
        </details>
      )}
    </Card>
  );
}
