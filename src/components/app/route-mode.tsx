"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BellRing, MapPin, MessageCircle, Navigation, Phone, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { distanceKm } from "@/lib/senegal-towns";
import { whatsappHref } from "@/lib/phone";

export type RouteParcel = {
  id: string;
  reference: string;
  recipientName: string | null;
  recipientPhone: string;
  destinationCity: string;
  destinationDetail: string | null;
  destLat: number | null;
  destLng: number | null;
  pieces: number;
  description: string | null;
  photoFileId: string | null;
  toCollect: number;
};

const NEAR_KM = 15;

/**
 * Rappels à l'approche des points de remise. La page est mise en cache par le service worker :
 * elle fonctionne sans réseau tant qu'elle reste ouverte (écran allumé), position GPS comprise.
 */
export function RouteMode({ missionId, parcels }: { missionId: string; parcels: RouteParcel[] }) {
  const storeKey = `sentrajet:route:${missionId}`;
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null);
  const [active, setActive] = useState(false);
  const [online, setOnline] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<string[]>([]);
  const notified = useRef<Set<string>>(new Set());
  const watch = useRef<number | null>(null);

  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js", { scope: "/chauffeur/route/" }).catch(() => {});
    try {
      notified.current = new Set(JSON.parse(localStorage.getItem(`${storeKey}:notified`) ?? "[]"));
    } catch {}
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
      if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    };
  }, [storeKey]);

  const sorted = useMemo(() => {
    const withDist = parcels.map((p) => ({ p, km: pos && p.destLat !== null && p.destLng !== null ? distanceKm(pos, { lat: p.destLat, lng: p.destLng }) : null }));
    return withDist.sort((a, b) => (a.km ?? 1e9) - (b.km ?? 1e9));
  }, [parcels, pos]);

  useEffect(() => {
    if (!pos) return;
    const near = sorted.filter((x) => x.km !== null && x.km <= NEAR_KM && !notified.current.has(x.p.id));
    if (!near.length) return;
    const byCity = new Map<string, RouteParcel[]>();
    for (const { p } of near) byCity.set(p.destinationCity, [...(byCity.get(p.destinationCity) ?? []), p]);
    const messages = [...byCity.entries()].map(([city, list]) => `${city} : ${list.length} colis à remettre (${list.map((p) => p.recipientName ?? p.recipientPhone).join(", ")})`);
    for (const { p } of near) notified.current.add(p.id);
    try {
      localStorage.setItem(`${storeKey}:notified`, JSON.stringify([...notified.current]));
    } catch {}
    setAlerts((a) => [...messages, ...a]);
    navigator.vibrate?.([300, 150, 300]);
    if ("Notification" in window && Notification.permission === "granted") {
      for (const m of messages) {
        navigator.serviceWorker?.getRegistration("/chauffeur/route/").then((reg) => {
          if (reg) reg.showNotification("Colis à remettre bientôt", { body: m, tag: m });
          else new Notification("Colis à remettre bientôt", { body: m });
        });
      }
    }
  }, [pos, sorted, storeKey]);

  async function start() {
    setError(null);
    if (!("geolocation" in navigator)) {
      setError("Ce téléphone ne donne pas accès à la position.");
      return;
    }
    if ("Notification" in window && Notification.permission === "default") await Notification.requestPermission().catch(() => {});
    try {
      await (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<unknown> } }).wakeLock?.request("screen");
    } catch {}
    watch.current = navigator.geolocation.watchPosition(
      (p) => setPos({ lat: p.coords.latitude, lng: p.coords.longitude }),
      (e) => setError(e.code === 1 ? "Autorisez l'accès à la position pour recevoir les rappels." : "Position indisponible pour le moment."),
      { enableHighAccuracy: false, maximumAge: 60000, timeout: 30000 },
    );
    setActive(true);
  }

  return (
    <div className="space-y-4">
      {!online && (
        <p className="flex items-center gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          <WifiOff className="size-4" /> Hors connexion : les colis et les rappels restent disponibles. Les remises se valideront au retour du réseau.
        </p>
      )}
      {!active ? (
        <div className="rounded-2xl border border-gold/40 bg-gold/5 p-4 text-sm">
          <p>Activez les rappels au départ. Gardez cette page ouverte : le téléphone vibre et affiche les colis à remettre à moins de {NEAR_KM} km de leur ville.</p>
          <Button onClick={start} className="mt-3 h-11 w-full font-semibold">
            <Navigation className="size-4" /> Activer les rappels
          </Button>
        </div>
      ) : (
        <p className="flex items-center gap-2 text-sm text-emerald-700">
          <BellRing className="size-4" /> Rappels actifs{pos ? "" : " · recherche de la position…"}
        </p>
      )}
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {alerts.length > 0 && (
        <ul className="space-y-2">
          {alerts.map((a, i) => (
            <li key={`${a}-${i}`} className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm font-medium text-amber-900">
              {a}
            </li>
          ))}
        </ul>
      )}
      <ul className="space-y-3">
        {sorted.map(({ p, km }) => (
          <li key={p.id} className={`flex gap-3 rounded-2xl border bg-white p-3 ${km !== null && km <= NEAR_KM ? "border-amber-400" : "border-border"}`}>
            {p.photoFileId ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/files/${p.photoFileId}`} alt={`Colis ${p.reference}`} className="size-20 shrink-0 rounded-lg object-cover" />
            ) : (
              <div className="flex size-20 shrink-0 items-center justify-center rounded-lg bg-mist text-[10px] text-muted-foreground">Sans photo</div>
            )}
            <div className="min-w-0 flex-1 text-sm">
              <p className="flex items-center gap-1 font-semibold">
                <MapPin className="size-3.5 text-gold" /> {p.destinationCity}
                {km !== null && <span className="ml-auto text-xs font-normal text-muted-foreground">{km < 1 ? "< 1 km" : `${Math.round(km)} km`}</span>}
              </p>
              {p.destinationDetail && <p className="text-xs text-muted-foreground">{p.destinationDetail}</p>}
              <p className="mt-1">{p.recipientName ?? "Destinataire"}</p>
              <p className="text-xs text-muted-foreground">
                {p.reference}
                {p.pieces > 1 ? ` · ${p.pieces} pièces` : ""}
                {p.description ? ` · ${p.description}` : ""}
                {p.toCollect > 0 ? ` · à encaisser : ${p.toCollect.toLocaleString("fr-FR")} FCFA` : ""}
              </p>
              <div className="mt-2 flex gap-2">
                <a href={`tel:${p.recipientPhone}`} className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1.5 text-xs">
                  <Phone className="size-3.5" /> Appeler
                </a>
                <a href={whatsappHref(p.recipientPhone)} target="_blank" rel="noopener" className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1.5 text-xs">
                  <MessageCircle className="size-3.5" /> WhatsApp
                </a>
              </div>
            </div>
          </li>
        ))}
      </ul>
      {sorted.some((x) => x.p.destLat === null) && <p className="text-xs text-muted-foreground">Les colis sans ville reconnue n&apos;ont pas de rappel automatique : ils restent dans la liste.</p>}
    </div>
  );
}
