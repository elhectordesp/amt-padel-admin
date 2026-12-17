/**
 * Tests del middleware de Next.js. Cubre:
 *  - Auth gate: rutas no-públicas sin token válido → redirect a /login.
 *  - Role gate: CLUB user que pide path bloqueado → redirect a /dashboard.
 *  - Passthrough: ADMIN, rutas públicas, paths permitidos para CLUB.
 *  - Sin reescritura por rol: las URL que comparten AMT y un club se sirven tal cual.
 *
 * Mockeamos next/server para evitar el runtime real de Next.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const deleteCookieMock = vi.fn();
const redirectMock = vi.fn((url: URL) => ({ type: "redirect", url, cookies: { delete: deleteCookieMock } }));
const nextMock = vi.fn(() => ({ type: "next" }));

vi.mock("next/server", () => ({
  NextResponse: {
    redirect: (url: URL) => redirectMock(url),
    next: () => nextMock(),
  },
}));

import { middleware } from "../../middleware";

// JWT payload helper: codifica payload base64url y produce token "header.payload.sig"
function makeToken(payload: object): string {
  const body = Buffer.from(JSON.stringify(payload))
    .toString("base64")
    .replace(/=+$/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
  return `header.${body}.sig`;
}

function makeRequest(path: string, token?: string) {
  const url = new URL(`http://localhost${path}`);
  const cookies: Record<string, string | undefined> = { amt_admin_token: token };
  return {
    url: url.toString(),
    nextUrl: {
      pathname: url.pathname,
      search: url.search,
      clone: () => new URL(url.toString()),
    },
    cookies: {
      get: (k: string) => (cookies[k] ? { value: cookies[k] } : undefined),
    },
  } as any;
}

const futureExp = Math.floor(Date.now() / 1000) + 3600;

describe("middleware — auth gate", () => {
  beforeEach(() => {
    redirectMock.mockClear();
    nextMock.mockClear();
  });

  it("rutas públicas pasan sin token", () => {
    middleware(makeRequest("/login"));
    expect(nextMock).toHaveBeenCalled();
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("el visor público (/torneo y lo que cuelga) pasa sin token", () => {
    for (const path of ["/torneo", "/torneo/x", "/torneo/x/live"]) {
      nextMock.mockClear();
      redirectMock.mockClear();
      middleware(makeRequest(path));
      expect(nextMock).toHaveBeenCalled();
      expect(redirectMock).not.toHaveBeenCalled();
    }
  });

  it("la página del enlace del email de la contraseña (/restablecer) pasa sin token", () => {
    middleware(makeRequest("/restablecer"));
    expect(nextMock).toHaveBeenCalled();
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("las páginas del admin que empiezan igual (/torneos, /torneos/x) no son públicas: sin token → /login", () => {
    for (const path of ["/torneos", "/torneos/x", "/torneos/x/editar", "/loginx", "/restablecerx"]) {
      redirectMock.mockClear();
      nextMock.mockClear();
      middleware(makeRequest(path));
      expect(redirectMock).toHaveBeenCalled();
      expect(redirectMock.mock.calls[0][0].pathname).toBe("/login");
      expect(redirectMock.mock.calls[0][0].searchParams.get("from")).toBe(path);
      expect(nextMock).not.toHaveBeenCalled();
    }
  });

  it("ruta protegida sin token → redirige a /login", () => {
    middleware(makeRequest("/dashboard"));
    expect(redirectMock).toHaveBeenCalled();
    const url = redirectMock.mock.calls[0][0];
    expect(url.pathname).toBe("/login");
    expect(url.searchParams.get("from")).toBe("/dashboard");
  });

  it("ruta protegida con token expirado → redirige a /login", () => {
    const token = makeToken({ exp: 1, role: "admin" });
    middleware(makeRequest("/dashboard", token));
    expect(redirectMock).toHaveBeenCalled();
    expect(redirectMock.mock.calls[0][0].pathname).toBe("/login");
  });

  it("ruta protegida con token válido ADMIN → pasa", () => {
    const token = makeToken({ exp: futureExp, role: "admin" });
    middleware(makeRequest("/jugadores", token));
    expect(nextMock).toHaveBeenCalled();
    expect(redirectMock).not.toHaveBeenCalled();
  });
});

describe("middleware — role gate (CLUB)", () => {
  beforeEach(() => {
    redirectMock.mockClear();
    nextMock.mockClear();
  });

  const clubToken = makeToken({
    exp: futureExp,
    role: "club",
    clubId: "club-1",
  });

  it("CLUB en /dashboard → pasa", () => {
    middleware(makeRequest("/dashboard", clubToken));
    expect(redirectMock).not.toHaveBeenCalled();
    expect(nextMock).toHaveBeenCalled();
  });

  it("CLUB en /torneos → pasa", () => {
    middleware(makeRequest("/torneos", clubToken));
    expect(redirectMock).not.toHaveBeenCalled();
    expect(nextMock).toHaveBeenCalled();
  });

  it("CLUB en /torneos/abc/editar → pasa (sub-path permitido)", () => {
    middleware(makeRequest("/torneos/abc/editar", clubToken));
    expect(redirectMock).not.toHaveBeenCalled();
    expect(nextMock).toHaveBeenCalled();
  });

  it("CLUB en /mi-club → pasa", () => {
    middleware(makeRequest("/mi-club", clubToken));
    expect(nextMock).toHaveBeenCalled();
  });

  it("CLUB en /jugadores → redirige a /dashboard", () => {
    middleware(makeRequest("/jugadores", clubToken));
    expect(redirectMock).toHaveBeenCalled();
    expect(redirectMock.mock.calls[0][0].pathname).toBe("/dashboard");
  });

  it("CLUB en /jugadores/xyz (sub-path) → redirige a /dashboard", () => {
    middleware(makeRequest("/jugadores/xyz", clubToken));
    expect(redirectMock).toHaveBeenCalled();
    expect(redirectMock.mock.calls[0][0].pathname).toBe("/dashboard");
  });

  it("CLUB en /clubes → redirige a /dashboard", () => {
    middleware(makeRequest("/clubes", clubToken));
    expect(redirectMock).toHaveBeenCalled();
  });

  it("CLUB en /finanzas → redirige a /dashboard", () => {
    middleware(makeRequest("/finanzas", clubToken));
    expect(redirectMock).toHaveBeenCalled();
  });

  it("CLUB en /estadisticas → redirige a /dashboard", () => {
    middleware(makeRequest("/estadisticas", clubToken));
    expect(redirectMock).toHaveBeenCalled();
  });

  it("CLUB en /configuracion → redirige a /dashboard", () => {
    middleware(makeRequest("/configuracion", clubToken));
    expect(redirectMock).toHaveBeenCalled();
  });

  it("CLUB en /soporte → redirige a /dashboard", () => {
    middleware(makeRequest("/soporte", clubToken));
    expect(redirectMock).toHaveBeenCalled();
  });

  it("CLUB en /rankings → redirige a /dashboard", () => {
    middleware(makeRequest("/rankings", clubToken));
    expect(redirectMock).toHaveBeenCalled();
    expect(redirectMock.mock.calls[0][0].pathname).toBe("/dashboard");
  });

  // Las pantallas de AMT en A (R5 E2) viven en app/(a)/<ruta>: un rol de club no entra en
  // ninguna de ellas ni en sus subrutas, y nunca llega a servirse la página
  it("CLUB en cada pantalla exclusiva de AMT y en sus subrutas → /dashboard, sin pasar", () => {
    for (const base of ["/jugadores", "/clubes", "/rankings", "/estadisticas", "/finanzas", "/soporte", "/configuracion"]) {
      for (const path of [base, `${base}/xyz`]) {
        nextMock.mockClear();
        redirectMock.mockClear();
        middleware(makeRequest(path, clubToken));
        expect(redirectMock, path).toHaveBeenCalledTimes(1);
        expect(redirectMock.mock.calls[0][0].pathname, path).toBe("/dashboard");
        expect(nextMock, path).not.toHaveBeenCalled();
      }
    }
  });
});

describe("middleware — ADMIN passthrough (no role gating)", () => {
  beforeEach(() => {
    redirectMock.mockClear();
    nextMock.mockClear();
  });

  const adminToken = makeToken({ exp: futureExp, role: "admin" });

  it("ADMIN en /jugadores → pasa (no es club)", () => {
    middleware(makeRequest("/jugadores", adminToken));
    expect(nextMock).toHaveBeenCalled();
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("ADMIN en /finanzas → pasa", () => {
    middleware(makeRequest("/finanzas", adminToken));
    expect(nextMock).toHaveBeenCalled();
  });

  // Las URL que comparten AMT y un club (la ficha de un torneo, /dashboard…) llevan una sola
  // pantalla, con ramas por rol: el middleware no reescribe nada, pasan tal cual
  it("ADMIN en las pantallas compartidas (R3 y /dashboard, también la ficha) → pasa tal cual, sin reescribir", () => {
    for (const path of [
      "/dashboard",
      "/torneos",
      "/torneos/nuevo",
      "/torneos/abc",
      "/torneos/abc/editar",
      "/ligas",
      "/ligas/abc",
      "/ruedas",
      "/ruedas/nueva",
      "/ruedas/abc",
      "/patrocinadores",
      "/mi-club/torneos",
      "/inscripciones",
    ]) {
      nextMock.mockClear();
      redirectMock.mockClear();
      middleware(makeRequest(path, adminToken));
      expect(nextMock, path).toHaveBeenCalledTimes(1);
      expect(redirectMock, path).not.toHaveBeenCalled();
    }
  });

  it("ADMIN pasa por cada pantalla exclusiva de AMT y sus subrutas", () => {
    for (const base of ["/jugadores", "/clubes", "/rankings", "/estadisticas", "/finanzas", "/soporte", "/configuracion"]) {
      for (const path of [base, `${base}/xyz`]) {
        nextMock.mockClear();
        redirectMock.mockClear();
        middleware(makeRequest(path, adminToken));
        expect(nextMock, path).toHaveBeenCalledTimes(1);
        expect(redirectMock, path).not.toHaveBeenCalled();
      }
    }
  });
});

describe("middleware — solo entran admin y club (P2-16)", () => {
  beforeEach(() => {
    redirectMock.mockClear();
    nextMock.mockClear();
    deleteCookieMock.mockClear();
  });

  it("token vigente de un jugador → /login?motivo=sin-acceso y fuera sus cookies", () => {
    const playerToken = makeToken({ exp: futureExp, role: "user" });
    middleware(makeRequest("/finanzas", playerToken));
    expect(nextMock).not.toHaveBeenCalled();
    const url = redirectMock.mock.calls[0][0];
    expect(url.pathname).toBe("/login");
    expect(url.searchParams.get("motivo")).toBe("sin-acceso");
    expect(url.searchParams.get("from")).toBeNull();
    expect(deleteCookieMock).toHaveBeenCalledWith("amt_admin_token");
    expect(deleteCookieMock).toHaveBeenCalledWith("amt_admin_refresh");
    expect(deleteCookieMock).toHaveBeenCalledTimes(2);
  });

  it("token sin rol → tampoco entra", () => {
    middleware(makeRequest("/dashboard", makeToken({ exp: futureExp })));
    expect(redirectMock.mock.calls[0][0].searchParams.get("motivo")).toBe("sin-acceso");
  });

  it("las páginas públicas siguen abiertas con la cookie de un jugador (también la de restablecer y la de aceptar la invitación)", () => {
    const playerToken = makeToken({ exp: futureExp, role: "user" });
    for (const path of ["/torneo/x", "/restablecer", "/aceptar-invitacion"]) {
      nextMock.mockClear();
      redirectMock.mockClear();
      middleware(makeRequest(path, playerToken));
      expect(nextMock).toHaveBeenCalled();
      expect(redirectMock).not.toHaveBeenCalled();
      expect(deleteCookieMock).not.toHaveBeenCalled();
    }
  });

  it("un jugador entra en /elegir-club y en /invitacion-equipo (elegir club e invitación al equipo)", () => {
    const playerToken = makeToken({ exp: futureExp, role: "user" });
    for (const path of ["/elegir-club", "/invitacion-equipo"]) {
      nextMock.mockClear();
      redirectMock.mockClear();
      middleware(makeRequest(path, playerToken));
      expect(nextMock).toHaveBeenCalled();
      expect(redirectMock).not.toHaveBeenCalled();
      expect(deleteCookieMock).not.toHaveBeenCalled();
    }
  });

  it("sin sesión, /elegir-club lleva a /login; /invitacion-equipo se abre (la página manda al login con el enlace)", () => {
    middleware(makeRequest("/elegir-club"));
    expect(redirectMock.mock.calls[0][0].pathname).toBe("/login");
    nextMock.mockClear();
    middleware(makeRequest("/invitacion-equipo"));
    expect(nextMock).toHaveBeenCalled();
  });
});

describe("middleware — sin reescritura por rol", () => {
  const clubToken = makeToken({ exp: futureExp, role: "club", clubId: "club-1" });
  const adminToken = makeToken({ exp: futureExp, role: "admin" });

  beforeEach(() => {
    redirectMock.mockClear();
    nextMock.mockClear();
  });

  it("un club y AMT reciben /dashboard y la ficha de un torneo tal cual, con su query", () => {
    for (const token of [clubToken, adminToken]) {
      for (const path of ["/dashboard", "/torneos/abc?tab=inscripciones&cat=c1&inscripcion=i9", "/inscripciones?q=ana"]) {
        nextMock.mockClear();
        middleware(makeRequest(path, token));
        expect(nextMock, path).toHaveBeenCalledTimes(1);
        expect(redirectMock, path).not.toHaveBeenCalled();
      }
    }
  });

  it("las puertas siguen primero: sin sesión, /torneos/abc va al login", () => {
    middleware(makeRequest("/torneos/abc", undefined));
    expect(redirectMock.mock.calls[0][0].pathname).toBe("/login");
    expect(nextMock).not.toHaveBeenCalled();
  });
});
