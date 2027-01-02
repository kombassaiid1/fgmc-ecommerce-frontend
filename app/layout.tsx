import type { Metadata } from "next";
import { HydrationBoundary } from "@tanstack/react-query";
import { Suspense } from "react";
import { getSiteSeo } from "@/lib/site-seo";
import { getAdminUserFromSession } from "@/lib/admin-auth";
import { AdminBar } from "@/components/admin-bar/admin-bar";
import { getSiteOrigin } from "@/lib/site-origin";
import { buildOrganizationJsonLd, jsonLdString } from "@/lib/seo";
import { toOgSafeImageUrl } from "@/lib/metadata";
import { Oswald } from "next/font/google";
import "@shopify/polaris/build/esm/styles.css";
import "./globals.css";
import { TopNavBar } from "@/components/client/top-navbar";
import { ReactQueryProvider } from "@/components/providers/react-query-provider";
import { ClientVisitTracker } from "@/components/providers/client-visit-tracker";
import { RecoTracker } from "@/components/providers/reco-tracker";
import { CartTracker } from "@/components/providers/cart-tracker";
import { VisitAnalytics } from "@/components/providers/visit-analytics";
import { RemoteAssistHost } from "@/components/providers/remote-assist-host";
import { SiteFooter } from "@/components/footer/site-footer";
import { LiquidTabBar } from "@/components/client/liquid-tabs/liquid-tab-bar";
import { SplashScreen } from "@/components/splash/splash-screen";
import { SmoothScroll } from "@/components/providers/smooth-scroll";
import { SnowEffect } from "@/components/snow/snow-effect";
import { TopLoader } from "@/components/top-loader/top-loader";
import { Toaster } from "@/components/ui/sonner";
import { AgentThemeProvider } from "@/components/providers/agent-theme-provider";
import { getAgentCommercialName } from "@/lib/agent-commercial-name";
import { resolveAgentTheme } from "@/lib/agent-theme";
import { prefetchHeaderSettings } from "@/lib/header-prefetch";

const oswald = Oswald({
  variable: "--font-oswald",
  subsets: ["latin"],
});

/**
 * The metadata of every page that does not say otherwise, from « Paramètres de la boutique »:
 * the default title and description, the keywords, the favicon, the sharing image and whether search engines may index the shop.
 * Pages add their own title: « Titre de la page | Nom de la boutique ».
 */
export async function generateMetadata(): Promise<Metadata> {
  const seo = await getSiteSeo();
  const title = seo.metaTitle || seo.siteName;
  const description = seo.metaDescription || undefined;
  const image = seo.ogImage ? toOgSafeImageUrl(seo.ogImage) : null;
  const icon = seo.favicon ?? "/favicon.ico";

  let metadataBase: URL | undefined;
  try {
    metadataBase = new URL(process.env.NEXT_PUBLIC_SITE_URL || seo.siteUrl || "");
  } catch {
    metadataBase = undefined;
  }

  return {
    ...(metadataBase ? { metadataBase } : {}),
    title: { default: title, template: `%s | ${seo.siteName}` },
    description,
    applicationName: seo.siteName,
    keywords: seo.keywords.length > 0 ? seo.keywords : undefined,
    icons: { icon, shortcut: icon, apple: icon },
    robots: seo.indexable ? { index: true, follow: true } : { index: false, follow: false },
    openGraph: {
      type: "website",
      siteName: seo.siteName,
      title,
      description,
      ...(seo.locale ? { locale: seo.locale } : {}),
      ...(image ? { images: [{ url: image.url, width: 1200, height: 630, type: image.type }] } : {}),
    },
    twitter: { card: image ? "summary_large_image" : "summary", title, description, ...(image ? { images: [image.url] } : {}) },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const seo = await getSiteSeo();
  // « fr_TN » → « fr »: the language of the page, for browsers and search engines.
  const lang = seo.locale?.split(/[_-]/)[0]?.toLowerCase() || "fr";
  const origin = await getSiteOrigin();
  // Only asks the API when the admin cookie is there; a visitor costs nothing.
  const admin = await getAdminUserFromSession().catch(() => null);
  const agentTheme = resolveAgentTheme(getAgentCommercialName());
  const headerState = await prefetchHeaderSettings();
  const organizationLd =
    origin && seo.indexable
      ? buildOrganizationJsonLd({
          origin,
          name: seo.siteName,
          description: seo.description,
          logo: seo.logo,
          email: seo.contactEmail,
          phone: seo.phone,
          address: seo.address,
          sameAs: seo.socialLinks,
          language: lang,
        })
      : null;
  return (
    <html lang={lang} className={`${oswald.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        {/* A visitor who already saw the opening sequence in this session does not see it again, not even for a frame. */}
        <script dangerouslySetInnerHTML={{ __html: `try{if(sessionStorage.getItem("fgmc-splash-seen")==="1")document.documentElement.setAttribute("data-splash","seen")}catch(e){}` }} />
      </head>
      <body className="min-h-screen! flex flex-col bg-[#F2F5FA]!" suppressHydrationWarning>
        {organizationLd ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(organizationLd) }} /> : null}
        {admin ? <AdminBar name={admin.firstName?.trim() || admin.username?.trim() || ""} permissions={admin.permissions ?? []} /> : null}
        {seo.splashEnabled ? <SplashScreen /> : null}
        {seo.snowEnabled ? <SnowEffect intensity={seo.snowIntensity} /> : null}
        <Suspense fallback={null}>
          <TopLoader />
        </Suspense>
        <ReactQueryProvider>
          <AgentThemeProvider theme={agentTheme}>
            <main className="flex-1!">
              <HydrationBoundary state={headerState}>
                <TopNavBar />
              </HydrationBoundary>
              {children}
            </main>
            <SiteFooter />
            <LiquidTabBar />
            <Toaster />
            <SmoothScroll />
            <RecoTracker />
            <CartTracker />
            <ClientVisitTracker />
            <RemoteAssistHost />
            {/* The staff browsing the shop are not visitors. */}
            {admin ? null : <VisitAnalytics />}
          </AgentThemeProvider>
        </ReactQueryProvider>
      </body>
    </html>
  );
}
