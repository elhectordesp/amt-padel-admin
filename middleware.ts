import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { LOGIN_REASON_NO_ACCESS, isPanelRole, isPlayerSessionPath, isPublicPath, isUnder } from "./lib/session";
import { UI_A_PREFIX, UI_COPY_COOKIE, stripUiAPrefix, uiARewrite } from "./lib/ui-routes";

const TOKEN_KEY = "amt_admin_token";
const REFRESH_TOKEN_KEY = "amt_admin_refresh";

// Páginas del admin a las que un user CLUB NO debe entrar — operaciones
// globales del circuito (estadísticas globales, finanzas, config, etc).
// Sidebar ya las oculta para CLUB; esto cierra la puerta también a la URL
// directa, redirigiendo a /dashboard en lugar de mostrar una página llena
// de botones que dan 403.
//
// Prefijos: cualquier path bajo estos prefijos queda bloqueado.
const CLUB_BLOCKED_PREFIXES = [
  "/jugadores",
  "/clubes",
  "/estadisticas",
  "/finanzas",
  "/configuracion",
  "/soporte",
  "/rankings",
];

interface JwtPayload {
  exp?: number;
  role?: string;
}

function decodePayload(token: string): JwtPayload | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    return JSON.parse(atob(padded)) as JwtPayload;
  } catch {
    return null;
  }
}

function isExpValid(payload: JwtPayload | null): boolean {
  return (
    !!payload &&
    typeof payload.exp === "number" &&
    payload.exp > Math.floor(Date.now() / 1000)
  );
}


export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isPublic = isPublicPath(pathname);
  const token = request.cookies.get(TOKEN_KEY)?.value;
  const payload = token ? decodePayload(token) : null;

  // Auth gate (igual que antes): cualquier path no-público sin token válido
  // se redirige a /login.
  if (!isPublic && !isExpValid(payload)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("from", pathname);
    return NextResponse.redirect(url);
  }

  // Token vigente de quien no entra al panel: un jugador, o un admin al que
  // le quitaron el rol y renovó la sesión. Antes solo se miraba la caducidad
  // y se pintaba el panel entero con todo a 0 (P2-16). Fuera, sin sus cookies.
  // Excepción: /elegir-club, donde quien tiene varios clubes (o ha perdido el
  // suyo) elige con cuál trabaja; ahí la sesión es de jugador.
  if (!isPublic && !isPanelRole(payload?.role) && !(payload?.role === "user" && isPlayerSessionPath(pathname))) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("motivo", LOGIN_REASON_NO_ACCESS);
    const res = NextResponse.redirect(url);
    res.cookies.delete(TOKEN_KEY);
    res.cookies.delete(REFRESH_TOKEN_KEY);
    res.cookies.delete(UI_COPY_COOKIE);
    return res;
  }

  // Role gate: si el user es CLUB y la ruta cae en un prefijo bloqueado,
  // lo mandamos a su dashboard. Backend ya devuelve 403 en esos endpoints
  // — esto evita el ruido visual de páginas con botones rotos. Se mira sin
  // el prefijo del diseño nuevo: fuera de producción /ui-a/… se abre tal cual.
  const appPath = stripUiAPrefix(pathname);
  if (
    !isPublic &&
    payload?.role === "club" &&
    CLUB_BLOCKED_PREFIXES.some((p) => isUnder(appPath, p))
  ) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return NextResponse.redirect(url);
  }

  // Diseño nuevo (tema A): en producción sus rutas solo se sirven por la
  // reescritura de abajo; quien pide /ui-a/… directamente va a la de siempre.
  // Fuera de producción se abren tal cual, para probarlas.
  if (process.env.VERCEL_ENV === "production" && isUnder(pathname, UI_A_PREFIX)) {
    const url = request.nextUrl.clone();
    url.pathname = stripUiAPrefix(pathname);
    return NextResponse.redirect(url);
  }

  // La versión A de la ruta, si le toca (lib/ui-routes.ts). Se decide aquí,
  // antes de pintar, para que la primera pintura ya sea la buena sin que
  // ningún layout lea cookies() (las rutas siguen prerenderizadas). La URL
  // del navegador no cambia.
  const uiA = uiARewrite(pathname, payload?.role, request.cookies.get(UI_COPY_COOKIE)?.value);
  if (uiA) return NextResponse.rewrite(new URL(uiA + request.nextUrl.search, request.url));

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|api|monitoring|.*\\.pdf$|.*\\.png$|.*\\.jpg$|.*\\.svg$|.*\\.ico$).*)",
  ],
};
