import { getCurrentUser } from "@/server/auth";
import { can } from "@/lib/permissions";

type Point = { name: string; lat: number; lon: number };

const UA = "SENTRAJET-PREMIUM/1.0 (sentrajetpremium@gmail.com)";
// « Kédougou » désigne aussi la région : on préfère la localité à la circonscription administrative.
const SETTLEMENTS = new Set(["city", "town", "village", "hamlet", "suburb", "quarter", "neighbourhood", "locality", "isolated_dwelling"]);
const geocache = new Map<string, Point | null>();

async function geocode(name: string): Promise<Point | null> {
  const key = name.trim().toLowerCase();
  if (geocache.has(key)) return geocache.get(key)!;
  for (const countries of ["sn", "sn,gm,ml,gn,mr,gw"]) {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=6&countrycodes=${countries}&q=${encodeURIComponent(name)}`;
    const res = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "fr" }, signal: AbortSignal.timeout(8000) }).catch(() => null);
    const hits = res?.ok ? ((await res.json()) as { lat: string; lon: string; display_name: string; addresstype?: string }[]) : [];
    const hit = hits.find((h) => SETTLEMENTS.has(h.addresstype ?? "")) ?? hits[0];
    if (hit) {
      const p = { name: hit.display_name.split(",").slice(0, 2).join(","), lat: Number(hit.lat), lon: Number(hit.lon) };
      geocache.set(key, p);
      return p;
    }
    await new Promise((r) => setTimeout(r, 1100));
  }
  geocache.set(key, null);
  return null;
}

/** Distances routières étape par étape (OpenStreetMap). Les km restent modifiables dans le calculateur. */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "quotes.manage")) return Response.json({ error: "Accès refusé." }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { stops?: unknown } | null;
  const stops = Array.isArray(body?.stops) ? body.stops.map((s) => String(s).trim().slice(0, 80)).filter(Boolean).slice(0, 15) : [];
  if (stops.length < 2) return Response.json({ error: "Indiquez au moins deux étapes." }, { status: 400 });

  const points: (Point | null)[] = [];
  for (const s of stops) {
    const cached = geocache.has(s.trim().toLowerCase());
    points.push(await geocode(s));
    if (!cached) await new Promise((r) => setTimeout(r, 1100));
  }
  const unresolved = stops.filter((_, i) => !points[i]);
  const legs: ({ km: number; hours: number } | null)[] = stops.slice(1).map(() => null);

  await Promise.all(
    legs.map(async (_, i) => {
      const a = points[i];
      const b = points[i + 1];
      if (!a || !b) return;
      const url = `https://router.project-osrm.org/route/v1/driving/${a.lon},${a.lat};${b.lon},${b.lat}?overview=false`;
      const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(10000) }).catch(() => null);
      const data = res?.ok ? ((await res.json()) as { routes?: { distance: number; duration: number }[] }) : null;
      const r = data?.routes?.[0];
      if (r) legs[i] = { km: Math.round(r.distance / 1000), hours: Math.round((r.duration / 3600) * 10) / 10 };
    }),
  );
  return Response.json({ points: points.map((p) => p?.name ?? null), legs, unresolved });
}
