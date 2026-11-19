import { MessageCircle, Phone } from "lucide-react";
import { Badge, StatusBadge } from "@/components/app/ui";
import { ParcelStatusForm } from "@/components/app/parcel-forms";
import type { missionParcels } from "@/server/missions";
import { PARCEL_PAYMENT_STATUSES, PARCEL_STATUSES } from "@/lib/domain";
import { fcfa } from "@/lib/format";
import { whatsappHref } from "@/lib/phone";

type Parcel = Awaited<ReturnType<typeof missionParcels>>[number];

export function ParcelList({ parcels }: { parcels: Parcel[] }) {
  if (!parcels.length) return <p className="text-sm text-muted-foreground">Aucun colis sur ce départ.</p>;
  return (
    <ul className="divide-y divide-border">
      {parcels.map((p) => (
        <li key={p.id} className="flex gap-3 py-3">
          {p.photoFileId ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/api/files/${p.photoFileId}`} alt={`Colis ${p.reference}`} className="size-16 shrink-0 rounded-lg object-cover" />
          ) : (
            <div className="flex size-16 shrink-0 items-center justify-center rounded-lg bg-mist text-[10px] text-muted-foreground">Sans photo</div>
          )}
          <div className="min-w-0 flex-1 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs text-muted-foreground">{p.reference}</span>
              <StatusBadge list={PARCEL_STATUSES} value={p.status} />
              <StatusBadge list={PARCEL_PAYMENT_STATUSES} value={p.paymentStatus} />
            </div>
            <p className="mt-1 font-medium">
              → {p.destinationCity}
              {p.destinationDetail ? `, ${p.destinationDetail}` : ""} · {p.recipientName ?? "Destinataire"}
            </p>
            <p className="text-xs text-muted-foreground">
              {p.pieces > 1 ? `${p.pieces} pièces · ` : ""}
              {p.description ? `${p.description} · ` : ""}
              {fcfa(p.price)} · de {p.senderName ?? p.senderPhone}
              {p.intermediaryCommission > 0 && ` · commission ${fcfa(p.intermediaryCommission)} à ${p.intermediaryName ?? p.intermediaryPhone}`}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <a href={`tel:${p.recipientPhone}`} className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1 text-xs hover:border-gold">
                <Phone className="size-3.5" /> {p.recipientPhone}
              </a>
              <a href={whatsappHref(p.recipientPhone)} target="_blank" rel="noopener" className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1 text-xs hover:border-gold">
                <MessageCircle className="size-3.5" /> WhatsApp
              </a>
              {p.deliveredTo && <Badge tone="success">Remis à {p.deliveredTo}</Badge>}
            </div>
            {p.status !== "livre" && (
              <details className="mt-2">
                <summary className="cursor-pointer text-xs font-medium text-gold">Mettre à jour (remis, arrivé, incident…)</summary>
                <ParcelStatusForm parcelId={p.id} payAtDestination={p.paymentStatus === "a_destination"} price={p.price} />
              </details>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
