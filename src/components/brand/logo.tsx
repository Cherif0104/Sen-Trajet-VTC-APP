import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * Un logo horizontal peut être téléversé depuis le back-office (Contenus › Logo) ;
 * sinon on compose le pictogramme officiel et le nom de marque en typographie.
 */
export function Logo({
  logoUrl,
  tone = "light",
  className,
  href = "/",
}: {
  logoUrl?: string | null;
  tone?: "light" | "dark";
  className?: string;
  href?: string | null;
}) {
  const inner = logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={logoUrl} alt="SENTRAJET PREMIUM" className="h-9 w-auto object-contain md:h-10" />
  ) : (
    <span className="flex items-center gap-2.5">
      <Image src={tone === "light" ? "/brand/pin-sentrajet-fond-sombre.png" : "/brand/pin-sentrajet.png"} alt="" width={130} height={160} sizes="33px" loading="eager" className="h-9 w-auto md:h-10" />
      <span className="flex flex-col leading-none">
        <span className="font-display text-[1.35rem] font-bold tracking-[0.12em]">
          <span className={tone === "light" ? "text-white" : "text-ink"}>SENTRA</span>
          <span className="text-gold">JET</span>
        </span>{" "}
        <span className={cn("mt-1 text-[0.55rem] font-semibold tracking-[0.42em]", tone === "light" ? "text-gold-light/90" : "text-gold")}>PREMIUM</span>
      </span>
    </span>
  );
  if (!href) return <span className={cn("inline-flex items-center", className)}>{inner}</span>;
  return (
    <Link href={href} aria-label="SENTRAJET PREMIUM — accueil" className={cn("inline-flex items-center", className)}>
      {inner}
    </Link>
  );
}
