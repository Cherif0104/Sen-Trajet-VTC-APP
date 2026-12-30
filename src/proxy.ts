import { NextResponse, type NextRequest } from "next/server";

const PROTECTED = ["/espace", "/proprietaire", "/chauffeur", "/admin", "/gestion-navette"];
/** Pages voyageur de la navette : connexion par téléphone + PIN sur /navette/connexion. */
const NAVETTE_PROTECTED = ["/navette/mes-billets", "/navette/reserver", "/navette/compte"];

// Une fois NEXT_PUBLIC_SITE_URL réglé sur le domaine, l'adresse *.vercel.app de production y redirige (une seule adresse indexée).
const CANONICAL_HOST = (() => {
  try {
    return process.env.VERCEL_ENV === "production" && process.env.NEXT_PUBLIC_SITE_URL ? new URL(process.env.NEXT_PUBLIC_SITE_URL).host : null;
  } catch {
    return null;
  }
})();

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const host = request.headers.get("host");
  if (CANONICAL_HOST && host && host !== CANONICAL_HOST && host.endsWith(".vercel.app") && (request.method === "GET" || request.method === "HEAD")) {
    return NextResponse.redirect(`https://${CANONICAL_HOST}${pathname}${search}`, 308);
  }
  const isProtected = PROTECTED.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  if (NAVETTE_PROTECTED.some((p) => pathname === p || pathname.startsWith(`${p}/`)) && !request.cookies.has("st_session")) {
    const url = request.nextUrl.clone();
    url.pathname = "/navette/connexion";
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }

  if (isProtected && !request.cookies.has("st_session")) {
    const url = request.nextUrl.clone();
    url.pathname = "/connexion";
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-pathname", pathname + search);
  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|images|favicon.ico|robots.txt|sitemap.xml).*)"],
};
