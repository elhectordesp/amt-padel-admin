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

  it("E3: la tabla de verdad abre la ventana de R1 solo con Hoy y solo para los clubes", () => {
    expect(UI_A_ROUTES).toEqual([{ path: "/dashboard", block: "R1", state: "window", roles: ["club"] }]);
    expect(uiARewrite("/dashboard", "club", "a")).toBe("/ui-a/dashboard");
    expect(uiARewrite("/dashboard", "club", undefined)).toBeNull();
    expect(uiARewrite("/dashboard", "admin", "a")).toBeNull();
    expect(uiARewrite("/caja", "club", "a")).toBeNull();
  });
});

describe("una sola ventana a la vez", () => {
  it("la tabla de verdad no tiene rutas de dos bloques en «window»", () => {
    expect(blocksInWindow(UI_A_ROUTES).length).toBeLessThanOrEqual(1);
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

  it("E3: con la tabla de verdad, la ventana de R1 está abierta para los clubes y no para AMT", () => {
    expect(uiAWindowOpenFor("club")).toBe(true);
    expect(uiAWindowOpenFor("admin")).toBe(false);
  });

  it("sin ventana abierta, para nadie", () => {
    expect(uiAWindowOpenFor("club", [])).toBe(false);
    expect(uiAWindowOpenFor("admin", [])).toBe(false);
  });
});

// R2a E3-8: la ficha de una reserva es una ruta dinámica
const BOOKING_DETAIL = "/mi-club/reservas/bookings/[id]";
const R2_WINDOW: readonly UiARoute[] = [
  { path: "/mi-club/reservas/bookings", block: "R2", state: "window", roles: ["club"] },
  { path: BOOKING_DETAIL, block: "R2", state: "window", roles: ["club"] },
];
const R2_ALL: readonly UiARoute[] = R2_WINDOW.map((r) => ({ ...r, state: "all" }));

describe("matchUiARoute", () => {
  it("un segmento dinámico casa con cualquier segmento", () => {
    expect(matchUiARoute(BOOKING_DETAIL, "/mi-club/reservas/bookings/abc")).toBe(true);
    expect(matchUiARoute(BOOKING_DETAIL, "/mi-club/reservas/bookings/cmq2x9-1")).toBe(true);
  });

  it("no casa sin el segmento, con uno de más, vacío o con otra base", () => {
    expect(matchUiARoute(BOOKING_DETAIL, "/mi-club/reservas/bookings")).toBe(false);
    expect(matchUiARoute(BOOKING_DETAIL, "/mi-club/reservas/bookings/abc/x")).toBe(false);
    expect(matchUiARoute(BOOKING_DETAIL, "/mi-club/reservas/bookings/")).toBe(false);
    expect(matchUiARoute(BOOKING_DETAIL, "/mi-club/reservas/fijas/abc")).toBe(false);
  });

  it("sin segmentos dinámicos, la ruta es exacta (como antes)", () => {
    expect(matchUiARoute("/dashboard", "/dashboard")).toBe(true);
    for (const path of ["/dashboard/", "/dashboard/x", "/dashboardx", "/"]) {
      expect(matchUiARoute("/dashboard", path)).toBe(false);
    }
  });

  it("los corchetes de la ruta pedida no son un comodín", () => {
    expect(matchUiARoute("/mi-club/reservas/bookings/abc", "/mi-club/reservas/bookings/[id]")).toBe(false);
  });
});

describe("rutas con [id] en la tabla", () => {
  it("uiARewrite reescribe la ficha a su versión A con el id de la URL", () => {
    expect(uiARewrite("/mi-club/reservas/bookings/abc", "club", "a", R2_WINDOW)).toBe("/ui-a/mi-club/reservas/bookings/abc");
    expect(uiARewrite("/mi-club/reservas/bookings/abc", "club", undefined, R2_ALL)).toBe("/ui-a/mi-club/reservas/bookings/abc");
    expect(uiARewrite("/mi-club/reservas/bookings", "club", "a", R2_WINDOW)).toBe("/ui-a/mi-club/reservas/bookings");
  });

  it("uiARewrite no reescribe sin la copia, con otro rol ni lo que cuelga de la ficha", () => {
    expect(uiARewrite("/mi-club/reservas/bookings/abc", "club", undefined, R2_WINDOW)).toBeNull();
    expect(uiARewrite("/mi-club/reservas/bookings/abc", "admin", "a", R2_WINDOW)).toBeNull();
    expect(uiARewrite("/mi-club/reservas/bookings/abc/x", "club", "a", R2_WINDOW)).toBeNull();
  });

  it("servedInAByCopy: la ficha en ventana se sirve en A por la copia; cerrada, o lo que cuelga de ella, no", () => {
    expect(servedInAByCopy("/mi-club/reservas/bookings/abc", R2_WINDOW)).toBe(true);
    expect(servedInAByCopy("/mi-club/reservas/bookings/abc", R2_ALL)).toBe(false);
    expect(servedInAByCopy("/mi-club/reservas/bookings/abc/x", R2_WINDOW)).toBe(false);
  });
});

describe("stripUiAPrefix", () => {
  it("quita el prefijo de las rutas A y deja las demás", () => {
    expect(stripUiAPrefix("/ui-a/dashboard")).toBe("/dashboard");
    expect(stripUiAPrefix("/ui-a/mi-club/reservas")).toBe("/mi-club/reservas");
    expect(stripUiAPrefix("/ui-a")).toBe("/");
    expect(stripUiAPrefix("/dashboard")).toBe("/dashboard");
    expect(stripUiAPrefix("/ui-ab/x")).toBe("/ui-ab/x");
    expect(stripUiAPrefix("/")).toBe("/");
  });
});
