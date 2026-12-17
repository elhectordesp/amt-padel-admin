/**
 * Tests del middleware de Next.js. Cubre:
 *  - Auth gate: rutas no-públicas sin token válido → redirect a /login.
 *  - Role gate: CLUB user que pide path bloqueado → redirect a /dashboard.
 *  - Passthrough: ADMIN, rutas públicas, paths permitidos para CLUB.
 *  - Diseño nuevo: reescritura a /ui-a/… según lib/ui-routes.ts y la copia amt_ui.
 *
 * Mockeamos next/server para evitar el runtime real de Next.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { UiARoute } from "../../lib/ui-routes";

const deleteCookieMock = vi.fn();
const redirectMock = vi.fn((url: URL) => ({ type: "redirect", url, cookies: { delete: deleteCookieMock } }));
const nextMock = vi.fn(() => ({ type: "next" }));
const rewriteMock = vi.fn((url: URL) => ({ type: "rewrite", url }));

vi.mock("next/server", () => ({
  NextResponse: {
    redirect: (url: URL) => redirectMock(url),
    next: () => nextMock(),
    rewrite: (url: URL) => rewriteMock(url),
  },
}));

// Cada test puede montar su tabla de rutas A; sin ella, la de verdad
const uiRoutes = vi.hoisted(() => ({ table: undefined as readonly UiARoute[] | undefined }));
vi.mock("../../lib/ui-routes", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../lib/ui-routes")>();
  return {
    ...real,
    uiARewrite: (...[path, role, copy]: Parameters<typeof real.uiARewrite>) =>
      real.uiARewrite(path, role, copy, uiRoutes.table ?? real.UI_A_ROUTES),
  };
});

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

function makeRequest(path: string, token?: string, uiCopy?: string) {
  const url = new URL(`http://localhost${path}`);
  const cookies: Record<string, string | undefined> = { amt_admin_token: token, amt_ui: uiCopy };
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

  it("CLUB en /dashboard → pasa (a Hoy, reescrita a /ui-a/dashboard)", () => {
    rewriteMock.mockClear();
    middleware(makeRequest("/dashboard", clubToken));
    expect(redirectMock).not.toHaveBeenCalled();
    expect(rewriteMock.mock.calls[0][0].pathname).toBe("/ui-a/dashboard");
  });

  it("CLUB en /torneos → pasa (a la lista en A, reescrita a /ui-a/torneos)", () => {
    rewriteMock.mockClear();
    middleware(makeRequest("/torneos", clubToken));
    expect(redirectMock).not.toHaveBeenCalled();
    expect(rewriteMock.mock.calls[0][0].pathname).toBe("/ui-a/torneos");
  });

  it("CLUB en /torneos/abc/editar → pasa (sub-path permitido, reescrito a su versión A)", () => {
    rewriteMock.mockClear();
    middleware(makeRequest("/torneos/abc/editar", clubToken));
    expect(redirectMock).not.toHaveBeenCalled();
    expect(rewriteMock.mock.calls[0][0].pathname).toBe("/ui-a/torneos/abc/editar");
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

  it("ADMIN en las pantallas compartidas (R3 y /dashboard, también la ficha) → se reescriben a A, con o sin la copia", () => {
    for (const [path, destino] of [
      ["/dashboard", "/ui-a/dashboard"],
      ["/torneos", "/ui-a/torneos"],
      ["/torneos/nuevo", "/ui-a/torneos/nuevo"],
      ["/torneos/abc", "/ui-a/torneos/abc"],
      ["/torneos/abc/editar", "/ui-a/torneos/abc/editar"],
      ["/ligas", "/ui-a/ligas"],
      ["/ligas/abc", "/ui-a/ligas/abc"],
      ["/ruedas", "/ui-a/ruedas"],
      ["/ruedas/nueva", "/ui-a/ruedas/nueva"],
      ["/ruedas/abc", "/ui-a/ruedas/abc"],
      ["/patrocinadores", "/ui-a/patrocinadores"],
      ["/mi-club/torneos", "/ui-a/mi-club/torneos"],
      ["/inscripciones", "/ui-a/inscripciones"],
    ]) {
      for (const copy of [undefined, "a"]) {
        nextMock.mockClear();
        rewriteMock.mockClear();
        middleware(makeRequest(path, adminToken, copy));
        expect(rewriteMock, `${path} (copia ${String(copy)})`).toHaveBeenCalledTimes(1);
        expect(rewriteMock.mock.calls[0][0].pathname, `${path} (copia ${String(copy)})`).toBe(destino);
        expect(nextMock, `${path} (copia ${String(copy)})`).not.toHaveBeenCalled();
        expect(redirectMock).not.toHaveBeenCalled();
      }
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
    // y la copia del ajuste del diseño nuevo, que es de esa sesión
    expect(deleteCookieMock).toHaveBeenCalledWith("amt_ui");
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

describe("middleware — diseño nuevo (tema A, spec R1 §2.9)", () => {
  const clubToken = makeToken({ exp: futureExp, role: "club", clubId: "club-1" });
  const adminToken = makeToken({ exp: futureExp, role: "admin" });

  beforeEach(() => {
    redirectMock.mockClear();
    nextMock.mockClear();
    rewriteMock.mockClear();
    uiRoutes.table = undefined;
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("sin bloques en la tabla, un club con la copia «a» ve /dashboard tal cual", () => {
    uiRoutes.table = [];
    middleware(makeRequest("/dashboard", clubToken, "a"));
    expect(nextMock).toHaveBeenCalled();
    expect(rewriteMock).not.toHaveBeenCalled();
  });

  it("con la tabla de verdad, un club y AMT ven /ui-a/dashboard con la copia «a» y sin ella", () => {
    middleware(makeRequest("/dashboard", clubToken, "a"));
    expect(rewriteMock.mock.calls[0][0].pathname).toBe("/ui-a/dashboard");

    rewriteMock.mockClear();
    middleware(makeRequest("/dashboard", clubToken));
    expect(rewriteMock.mock.calls[0][0].pathname).toBe("/ui-a/dashboard");

    // AMT también: /dashboard es la única URL con dos pantallas (la de AMT y «Hoy»), y decide la página por el rol
    rewriteMock.mockClear();
    middleware(makeRequest("/dashboard", adminToken, "a"));
    expect(rewriteMock.mock.calls[0][0].pathname).toBe("/ui-a/dashboard");
    rewriteMock.mockClear();
    middleware(makeRequest("/dashboard", adminToken));
    expect(rewriteMock.mock.calls[0][0].pathname).toBe("/ui-a/dashboard");
    expect(nextMock).not.toHaveBeenCalled();
  });

  it("AMT con la ficha de un torneo recibe A, con la misma query", () => {
    middleware(makeRequest("/torneos/abc?tab=inscripciones", adminToken));
    expect(rewriteMock).toHaveBeenCalledTimes(1);
    expect(rewriteMock.mock.calls[0][0].toString()).toBe("http://localhost/ui-a/torneos/abc?tab=inscripciones");
  });

  it("un club ve las pantallas de R3 en A también sin la copia, con la misma query (la ficha lee ?tab, ?cat, ?inscripcion)", () => {
    const casos: Array<[string, string]> = [
      ["/torneos", "http://localhost/ui-a/torneos"],
      ["/torneos?tipo=liga", "http://localhost/ui-a/torneos?tipo=liga"],
      ["/torneos/abc?tab=inscripciones&cat=c1&inscripcion=i9", "http://localhost/ui-a/torneos/abc?tab=inscripciones&cat=c1&inscripcion=i9"],
      ["/ligas/abc", "http://localhost/ui-a/ligas/abc"],
      ["/ruedas/abc", "http://localhost/ui-a/ruedas/abc"],
      ["/patrocinadores", "http://localhost/ui-a/patrocinadores"],
      ["/mi-club/torneos", "http://localhost/ui-a/mi-club/torneos"],
      ["/inscripciones?q=ana", "http://localhost/ui-a/inscripciones?q=ana"],
    ];
    for (const [path, destino] of casos) {
      for (const copy of [undefined, "a"]) {
        rewriteMock.mockClear();
        nextMock.mockClear();
        middleware(makeRequest(path, clubToken, copy));
        expect(rewriteMock, path).toHaveBeenCalledTimes(1);
        expect(rewriteMock.mock.calls[0][0].toString(), path).toBe(destino);
        expect(nextMock, path).not.toHaveBeenCalled();
      }
    }
  });

  it("/torneos/nuevo, /ligas/nuevo y /ruedas/nueva van a la página de crear, no a la ficha: el destino es la carpeta fija", () => {
    for (const path of ["/torneos/nuevo", "/ligas/nuevo", "/ruedas/nueva"]) {
      rewriteMock.mockClear();
      middleware(makeRequest(path, clubToken));
      expect(rewriteMock.mock.calls[0][0].pathname, path).toBe(`/ui-a${path}`);
    }
  });

  it("las puertas van antes en R3: sin sesión, /torneos/abc va al login y no se reescribe a A", () => {
    middleware(makeRequest("/torneos/abc", undefined));
    expect(redirectMock.mock.calls[0][0].pathname).toBe("/login");
    expect(rewriteMock).not.toHaveBeenCalled();
  });

  describe("con una ruta en ventana (el mecanismo de la copia)", () => {
    beforeEach(() => {
      uiRoutes.table = [{ path: "/dashboard", block: "R1", state: "window", roles: ["club"] }];
    });

    it("club con la copia «a» → se sirve /ui-a/dashboard, con la misma query", () => {
      middleware(makeRequest("/dashboard?fecha=2026-12-09", clubToken, "a"));
      expect(rewriteMock).toHaveBeenCalledTimes(1);
      expect(rewriteMock.mock.calls[0][0].toString()).toBe("http://localhost/ui-a/dashboard?fecha=2026-12-09");
      expect(nextMock).not.toHaveBeenCalled();
      expect(redirectMock).not.toHaveBeenCalled();
    });

    it("club sin la copia → la ruta tal cual", () => {
      middleware(makeRequest("/dashboard", clubToken));
      expect(nextMock).toHaveBeenCalled();
      expect(rewriteMock).not.toHaveBeenCalled();
    });

    it("admin con la copia → la ruta tal cual (AMT no ve A de un bloque de clubes)", () => {
      middleware(makeRequest("/dashboard", adminToken, "a"));
      expect(nextMock).toHaveBeenCalled();
      expect(rewriteMock).not.toHaveBeenCalled();
    });

    it("otra ruta → tal cual", () => {
      middleware(makeRequest("/caja", clubToken, "a"));
      expect(nextMock).toHaveBeenCalled();
      expect(rewriteMock).not.toHaveBeenCalled();
    });

    it("las puertas van antes: sin sesión, al login, aunque haya copia", () => {
      middleware(makeRequest("/dashboard", undefined, "a"));
      expect(redirectMock.mock.calls[0][0].pathname).toBe("/login");
      expect(rewriteMock).not.toHaveBeenCalled();
    });
  });

  it("con el bloque cerrado («all»), un club ve A también sin la copia", () => {
    uiRoutes.table = [{ path: "/dashboard", block: "R1", state: "all", roles: ["club"] }];
    middleware(makeRequest("/dashboard", clubToken));
    expect(rewriteMock.mock.calls[0][0].pathname).toBe("/ui-a/dashboard");
  });

  it("en producción, /ui-a/… pedida directamente redirige a la ruta sin el prefijo (con su query)", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    middleware(makeRequest("/ui-a/dashboard?x=1", clubToken, "a"));
    const url: URL = redirectMock.mock.calls[0][0];
    expect(url.pathname).toBe("/dashboard");
    expect(url.search).toBe("?x=1");
    expect(rewriteMock).not.toHaveBeenCalled();
    expect(nextMock).not.toHaveBeenCalled();
  });

  // Revisión de E1: la puerta de rol miraba la ruta con el prefijo y /ui-a/finanzas se la saltaba
  it("fuera de producción, un club tampoco entra en /ui-a/<ruta bloqueada>: va a /dashboard", () => {
    for (const env of ["preview", "development"]) {
      vi.stubEnv("VERCEL_ENV", env);
      for (const path of ["/ui-a/finanzas", "/ui-a/jugadores/xyz", "/ui-a/rankings"]) {
        nextMock.mockClear();
        redirectMock.mockClear();
        middleware(makeRequest(path, clubToken, "a"));
        expect(redirectMock).toHaveBeenCalledTimes(1);
        expect(redirectMock.mock.calls[0][0].pathname).toBe("/dashboard");
        expect(nextMock).not.toHaveBeenCalled();
      }
    }
  });

  it("un admin sí entra en /ui-a/finanzas fuera de producción", () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    middleware(makeRequest("/ui-a/finanzas", adminToken));
    expect(nextMock).toHaveBeenCalled();
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("fuera de producción, /ui-a/… se abre directamente para probarla", () => {
    for (const env of ["preview", "development"]) {
      vi.stubEnv("VERCEL_ENV", env);
      nextMock.mockClear();
      redirectMock.mockClear();
      middleware(makeRequest("/ui-a/dashboard", clubToken));
      expect(nextMock).toHaveBeenCalled();
      expect(redirectMock).not.toHaveBeenCalled();
    }
  });
});
