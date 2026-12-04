import { CompareBar } from "@/components/site/compare";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { WhatsAppButton } from "@/components/site/whatsapp-button";
import { getSettings } from "@/server/settings";

export const revalidate = 600;

export default async function SiteLayout({ children }: LayoutProps<"/">) {
  const settings = await getSettings();
  return (
    <>
      <SiteHeader
        logoUrl={settings.branding.logoUrl}
        phone={settings.company.phone}
      />
      <main className="flex-1">{children}</main>
      <SiteFooter settings={settings} />
      <CompareBar />
      <WhatsAppButton number={settings.company.whatsapp} />
    </>
  );
}
