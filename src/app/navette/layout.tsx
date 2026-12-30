import type { Metadata, Viewport } from "next";
import { TestBanner } from "@/components/navette/brand";
import { TabBar } from "@/components/navette/chrome";
import { NavetteServiceWorker } from "@/components/navette/install";
import { EARLY_INSTALL_CAPTURE } from "@/lib/navette-install";
import { Onboarding } from "@/components/navette/onboarding";
import { testEnvironmentNotice } from "@/server/navette/common";

export const metadata: Metadata = {
  title: { absolute: "SEN TRAJET Navette", template: "%s · SEN TRAJET Navette" },
  description: "Réservez votre place dans la navette Thiès ↔ Dakar : départs, places restantes, billet électronique avec QR code.",
  applicationName: "SEN TRAJET Navette",
  // Seul manifest exposé sur /navette : l'application navette s'installe indépendamment du reste du site.
  manifest: "/navette/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Navette", statusBarStyle: "black" },
  icons: { icon: "/navette/icons/icon-192.png", apple: "/navette/icons/apple-touch-icon.png" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#080808",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function NavetteLayout({ children }: LayoutProps<"/navette">) {
  return (
    <div className="min-h-dvh bg-ivory text-ink">
      <script dangerouslySetInnerHTML={{ __html: EARLY_INSTALL_CAPTURE }} />
      <TestBanner text={testEnvironmentNotice()} />
      <div className="mx-auto w-full max-w-lg px-4 pt-safe pb-[calc(6.5rem+env(safe-area-inset-bottom))]">{children}</div>
      <TabBar />
      <Onboarding />
      <NavetteServiceWorker />
    </div>
  );
}
