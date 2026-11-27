import Link from "next/link";
import { Phone } from "lucide-react";

export type Related = { label: string; value: string; href?: string | null; phone?: string | null };

/** Bandeau des dossiers liés (client, véhicule, chauffeur…) : un geste pour passer d'un module à l'autre. */
export function RelatedLinks({ items }: { items: Related[] }) {
  const shown = items.filter((i) => i.value);
  if (shown.length === 0) return null;
  return (
    <ul className="-mx-4 mb-6 flex snap-x gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0" aria-label="Dossiers liés">
      {shown.map((i) => (
        <li key={i.label} className="flex shrink-0 snap-start items-stretch overflow-hidden rounded-xl border border-border bg-white text-sm">
          {i.href ? (
            <Link href={i.href} className="flex flex-col px-3 py-2 hover:bg-mist">
              <span className="text-[0.65rem] tracking-wide text-muted-foreground uppercase">{i.label}</span>
              <span className="max-w-56 truncate font-medium">{i.value}</span>
            </Link>
          ) : (
            <span className="flex flex-col px-3 py-2">
              <span className="text-[0.65rem] tracking-wide text-muted-foreground uppercase">{i.label}</span>
              <span className="max-w-56 truncate font-medium">{i.value}</span>
            </span>
          )}
          {i.phone && (
            <a href={`tel:${i.phone.replace(/\s/g, "")}`} className="flex items-center border-l border-border px-3 text-gold hover:bg-mist" aria-label={`Appeler ${i.value}`}>
              <Phone className="size-4" />
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}
