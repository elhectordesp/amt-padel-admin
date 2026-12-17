/**
 * Qué rutas se sirven en el diseño nuevo (tema A): la tabla de bloques y la
 * decisión que toma el middleware antes de pintar (spec R1 §2.9 y §7-8).
 */
import { describe, it, expect } from "vitest";
import {
  UI_A_ROUTES,
  blocksInWindow,
  matchUiARoute,
  servedInAByCopy,
  stripUiAPrefix,
  uiARewrite,
  uiAWindowOpenFor,
  type UiARoute,
} from "../../../lib/ui-routes";

const R1_WINDOW: readonly UiARoute[] = [{ path: "/dashboard", block: "R1", state: "window", roles: ["club"] }];
const R1_ALL: readonly UiARoute[] = [{ path: "/dashboard", block: "R1", state: "all", roles: ["club"] }];

describe("servedInAByCopy", () => {
  it("una ruta en ventana se sirve en A solo por la copia", () => {
    expect(servedInAByCopy("/dashboard", R1_WINDOW)).toBe(true);
  });
  it("una ruta de todos, una que no está en la tabla o una A de por sí, no", () => {
    expect(servedInAByCopy("/dashboard", R1_ALL)).toBe(false);
    expect(servedInAByCopy("/caja", R1_WINDOW)).toBe(false);
    expect(servedInAByCopy("/catalogo-ui", R1_WINDOW)).toBe(false);
  });
});

describe("uiARewrite", () => {
  it("bloque en ventana + rol club + copia «a» → la versión A", () => {
    expect(uiARewrite("/dashboard", "club", "a", R1_WINDOW)).toBe("/ui-a/dashboard");
  });

  it("bloque en ventana sin la copia (o con otro valor) → la ruta tal cual", () => {
    for (const copy of [undefined, null, "", "b", "A"]) {
      expect(uiARewrite("/dashboard", "club", copy, R1_WINDOW)).toBeNull();
    }
  });

  it("con rol admin, aunque tenga la copia, no: en R1 AMT nunca ve A", () => {
    expect(uiARewrite("/dashboard", "admin", "a", R1_WINDOW)).toBeNull();
  });

  it("sin rol (token sin leer) o con el de un jugador, no", () => {
    expect(uiARewrite("/dashboard", undefined, "a", R1_WINDOW)).toBeNull();
    expect(uiARewrite("/dashboard", null, "a", R1_WINDOW)).toBeNull();
    expect(uiARewrite("/dashboard", "user", "a", R1_WINDOW)).toBeNull();
  });

  it("otra ruta, o una que cuelga de la de la tabla, no: la ruta es exacta", () => {
    for (const path of ["/caja", "/dashboard/x", "/dashboardx", "/"]) {
      expect(uiARewrite(path, "club", "a", R1_WINDOW)).toBeNull();
    }
  });

  it("bloque cerrado («all») + rol club → la versión A también sin la copia", () => {
    expect(uiARewrite("/dashboard", "club", undefined, R1_ALL)).toBe("/ui-a/dashboard");
    expect(uiARewrite("/dashboard", "club", "a", R1_ALL)).toBe("/ui-a/dashboard");
  });

  it("bloque cerrado, con un rol que no está en la regla, no", () => {
    expect(uiARewrite("/dashboard", "admin", undefined, R1_ALL)).toBeNull();
  });

  it("la tabla de verdad sirve /dashboard en A al equipo de un club y a AMT, con o sin la copia, y a nadie más", () => {
    expect(UI_A_ROUTES[0]).toEqual({ path: "/dashboard", block: "R1", state: "all", roles: ["admin", "club"] });
    expect(uiARewrite("/dashboard", "club", "a")).toBe("/ui-a/dashboard");
    expect(uiARewrite("/dashboard", "club", undefined)).toBe("/ui-a/dashboard");
    expect(uiARewrite("/dashboard", "admin", "a")).toBe("/ui-a/dashboard");
    expect(uiARewrite("/dashboard", "admin", undefined)).toBe("/ui-a/dashboard");
    expect(uiARewrite("/dashboard", "user", "a")).toBeNull();
    expect(uiARewrite("/caja", "club", "a")).toBeNull();
  });
});

describe("una sola ventana a la vez", () => {
  it("la tabla de verdad ya no tiene ninguna ruta en «window»", () => {
    expect(blocksInWindow(UI_A_ROUTES)).toEqual([]);
  });

  it("la comprobación sí ve dos bloques en ventana (y no cuenta los cerrados ni repite)", () => {
    const routes: UiARoute[] = [
      { path: "/dashboard", block: "R1", state: "window", roles: ["club"] },
      { path: "/caja", block: "R2", state: "window", roles: ["club"] },
      { path: "/caja/x", block: "R2", state: "window", roles: ["club"] },
      { path: "/mi-club", block: "R5", state: "all", roles: ["club"] },
    ];
    expect(blocksInWindow(routes)).toEqual(["R1", "R2"]);
  });
});

describe("uiAWindowOpenFor", () => {
  it("solo con una ventana abierta que tenga alguna ruta para ese rol", () => {
    expect(uiAWindowOpenFor("club", R1_WINDOW)).toBe(true);
    expect(uiAWindowOpenFor("admin", R1_WINDOW)).toBe(false);
    expect(uiAWindowOpenFor(null, R1_WINDOW)).toBe(false);
    expect(uiAWindowOpenFor("club", R1_ALL)).toBe(false);
  });

  it("con la tabla de verdad no hay ventana abierta para nadie: «Probar el diseño nuevo» no sale", () => {
    expect(uiAWindowOpenFor("club")).toBe(false);
    expect(uiAWindowOpenFor("admin")).toBe(false);
  });

  it("sin ventana abierta, para nadie", () => {
    expect(uiAWindowOpenFor("club", [])).toBe(false);
    expect(uiAWindowOpenFor("admin", [])).toBe(false);
  });
});

// Las fichas son rutas dinámicas (`[id]`): el mecanismo, con una tabla de ejemplo
const DETAIL = "/torneos/[id]";
const R3_WINDOW: readonly UiARoute[] = [
  { path: "/torneos", block: "R3", state: "window", roles: ["club"] },
  { path: DETAIL, block: "R3", state: "window", roles: ["club"] },
];
const R3_ALL: readonly UiARoute[] = R3_WINDOW.map((r) => ({ ...r, state: "all" }));

describe("matchUiARoute", () => {
  it("un segmento dinámico casa con cualquier segmento", () => {
    expect(matchUiARoute(DETAIL, "/torneos/abc")).toBe(true);
    expect(matchUiARoute(DETAIL, "/torneos/cmq2x9-1")).toBe(true);
  });

  it("no casa sin el segmento, con uno de más, vacío o con otra base", () => {
    expect(matchUiARoute(DETAIL, "/torneos")).toBe(false);
    expect(matchUiARoute(DETAIL, "/torneos/abc/x")).toBe(false);
    expect(matchUiARoute(DETAIL, "/torneos/")).toBe(false);
    expect(matchUiARoute(DETAIL, "/rankings/abc")).toBe(false);
  });

  it("sin segmentos dinámicos, la ruta es exacta (como antes)", () => {
    expect(matchUiARoute("/dashboard", "/dashboard")).toBe(true);
    for (const path of ["/dashboard/", "/dashboard/x", "/dashboardx", "/"]) {
      expect(matchUiARoute("/dashboard", path)).toBe(false);
    }
  });

  it("los corchetes de la ruta pedida no son un comodín", () => {
    expect(matchUiARoute("/torneos/abc", "/torneos/[id]")).toBe(false);
  });
});

describe("rutas con [id] en la tabla", () => {
  it("uiARewrite reescribe la ficha a su versión A con el id de la URL", () => {
    expect(uiARewrite("/torneos/abc", "club", "a", R3_WINDOW)).toBe("/ui-a/torneos/abc");
    expect(uiARewrite("/torneos/abc", "club", undefined, R3_ALL)).toBe("/ui-a/torneos/abc");
    expect(uiARewrite("/torneos", "club", "a", R3_WINDOW)).toBe("/ui-a/torneos");
  });

  it("uiARewrite no reescribe sin la copia, con otro rol ni lo que cuelga de la ficha", () => {
    expect(uiARewrite("/torneos/abc", "club", undefined, R3_WINDOW)).toBeNull();
    expect(uiARewrite("/torneos/abc", "admin", "a", R3_WINDOW)).toBeNull();
    expect(uiARewrite("/torneos/abc/x", "club", "a", R3_WINDOW)).toBeNull();
  });

  it("servedInAByCopy: la ficha en ventana se sirve en A por la copia; cerrada, o lo que cuelga de ella, no", () => {
    expect(servedInAByCopy("/torneos/abc", R3_WINDOW)).toBe(true);
    expect(servedInAByCopy("/torneos/abc", R3_ALL)).toBe(false);
    expect(servedInAByCopy("/torneos/abc/x", R3_WINDOW)).toBe(false);
  });
});

// Las rutas de R3 (torneos, ligas, ruedas, inscripciones) de la tabla de verdad
const R3_PATHS = [
  "/torneos",
  "/torneos/nuevo",
  "/torneos/[id]",
  "/torneos/[id]/editar",
  "/ligas",
  "/ligas/nuevo",
  "/ligas/[id]",
  "/ligas/[id]/editar",
  "/ruedas",
  "/ruedas/nueva",
  "/ruedas/[id]",
  "/patrocinadores",
  "/mi-club/torneos",
  "/inscripciones",
];

/** Una URL concreta del patrón: cada `[id]` pasa a ser un id cualquiera. */
const concrete = (path: string) => path.replace(/\[\w+\]/g, "cmq2x9");

describe("las rutas de R3 en la tabla de verdad", () => {
  it("están todas las de R3 y solo ellas, en `all` y para el rol club y el rol admin (sin ventana)", () => {
    const r3 = UI_A_ROUTES.filter((r) => r.block === "R3");
    expect(r3.map((r) => r.path).sort()).toEqual([...R3_PATHS].sort());
    for (const r of r3) {
      expect(r.state).toBe("all");
      expect(r.roles).toEqual(["admin", "club"]);
    }
    expect(UI_A_ROUTES.filter((r) => r.block !== "R3").map((r) => r.path)).toEqual(["/dashboard"]);
  });

  it("un club ve cada una en A, con o sin la copia, bajo /ui-a y con el id de la URL", () => {
    for (const path of R3_PATHS) {
      const url = concrete(path);
      expect(uiARewrite(url, "club", undefined), url).toBe(`/ui-a${url}`);
      expect(uiARewrite(url, "club", "a"), url).toBe(`/ui-a${url}`);
    }
    expect(uiARewrite("/torneos/abc123/editar", "club", undefined)).toBe("/ui-a/torneos/abc123/editar");
  });

  it("AMT (rol admin) también se reescribe a A, tenga o no la copia", () => {
    for (const path of R3_PATHS) {
      const url = concrete(path);
      expect(uiARewrite(url, "admin", undefined), url).toBe(`/ui-a${url}`);
      expect(uiARewrite(url, "admin", "a"), url).toBe(`/ui-a${url}`);
    }
  });

  it("sin rol, o con el de un jugador, tampoco", () => {
    for (const path of R3_PATHS) {
      const url = concrete(path);
      for (const role of [undefined, null, "", "user"]) {
        expect(uiARewrite(url, role, "a"), `${url} (${String(role)})`).toBeNull();
      }
    }
  });

  it("la primera entrada que casa con cada URL es la suya: `[id]` no se traga a nuevo ni a nueva", () => {
    const firstMatch = (url: string) => UI_A_ROUTES.find((r) => matchUiARoute(r.path, url))?.path;
    for (const path of R3_PATHS) expect(firstMatch(concrete(path)), path).toBe(path);
    // la que importa: la página de crear, no la ficha de un torneo que se llame «nuevo»
    expect(firstMatch("/torneos/nuevo")).toBe("/torneos/nuevo");
    expect(firstMatch("/ligas/nuevo")).toBe("/ligas/nuevo");
    expect(firstMatch("/ruedas/nueva")).toBe("/ruedas/nueva");
    // y un id que no es «nuevo» sí va a la ficha
    expect(firstMatch("/torneos/nuevo2")).toBe("/torneos/[id]");
    expect(firstMatch("/ruedas/nuevo")).toBe("/ruedas/[id]");
  });

  it("lo que cuelga de ellas sin pantalla A, y lo que sigue fuera de R3, se sirve tal cual", () => {
    for (const path of [
      "/torneos/abc/x",
      "/torneos/abc/editar/x",
      "/torneos/nuevo/x",
      "/ligas/abc/x",
      "/ruedas/abc/editar",
      "/inscripciones/x",
      "/patrocinadores/x",
      "/mi-club/torneos/x",
      "/resultados",
      "/jugadores",
      "/mi-club",
      "/mi-club/reservas/bookings",
    ]) {
      expect(uiARewrite(path, "club", "a"), path).toBeNull();
    }
  });

  it("ninguna está en ventana: «Probar el diseño nuevo» sigue sin salir", () => {
    expect(blocksInWindow(UI_A_ROUTES)).toEqual([]);
    expect(uiAWindowOpenFor("club")).toBe(false);
    expect(R3_PATHS.some((path) => servedInAByCopy(concrete(path)))).toBe(false);
  });
});

describe("stripUiAPrefix", () => {
  it("quita el prefijo de las rutas A y deja las demás", () => {
    expect(stripUiAPrefix("/ui-a/dashboard")).toBe("/dashboard");
    expect(stripUiAPrefix("/ui-a/torneos")).toBe("/torneos");
    expect(stripUiAPrefix("/ui-a/torneos/abc/editar")).toBe("/torneos/abc/editar");
    expect(stripUiAPrefix("/ui-a")).toBe("/");
    expect(stripUiAPrefix("/dashboard")).toBe("/dashboard");
    expect(stripUiAPrefix("/ui-ab/x")).toBe("/ui-ab/x");
    expect(stripUiAPrefix("/")).toBe("/");
  });
});
