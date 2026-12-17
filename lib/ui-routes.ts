/**
 * Qué rutas del panel se sirven en el diseño nuevo (tema A). Puro, sin
 * dependencias de navegador: lo usan el middleware (que corre en el edge),
 * el armazón y los tests.
 *
 * Solo hay rutas aquí donde una URL la comparten una pantalla de A y una de
 * AMT (`/dashboard` y las de torneos, ligas, ruedas e inscripciones): el resto
 * del panel nuevo se sirve directo en `app/(a)/<ruta>`.
 * Una ruta en `all` la ve en A todo el que tenga el rol. Una en `window` solo la
 * ven las cuentas que llevan la copia `amt_ui=a` del ajuste de su cuenta
 * (`User.panelDesign`, ver lib/ui-copy.ts); ya no queda ninguna, y la copia y el
 * interruptor se borran en R5. La copia no es un permiso: los permisos los
 * aplican el back y AccessGate.
 */

/** Las rutas A viven bajo este prefijo; el middleware reescribe a él. */
export const UI_A_PREFIX = "/ui-a";

/** La copia del ajuste en el aparato: `amt_ui=a`, o ausente. */
export const UI_COPY_COOKIE = "amt_ui";
export const UI_COPY_A = "a";

export type UiBlock = "R1" | "R2" | "R3" | "R4" | "R5";
export type UiBlockState = "window" | "all";

export interface UiARoute {
  /**
   * Ruta exacta, o con segmentos dinámicos escritos como en el App Router
   * (`/mi-club/reservas/bookings/[id]`): ver `matchUiARoute`.
   */
  path:  string;
  block: UiBlock;
  state: UiBlockState;
  /** Rol del token: «club» (equipo de un club y AMT en soporte) o «admin» (AMT). */
  roles: readonly ("admin" | "club")[];
}

/**
 * Lo que se sirve en A al equipo de un club y a AMT (rol `admin`): Hoy (R1) y
 * Torneos, ligas, ruedas, patrocinadores e inscripciones (R3, con las ramas de AMT
 * de R5). Son URL que comparten las dos pantallas, ya sin copia en `app/(admin)/`.
 *
 * El orden importa: `uiARewrite` toma la primera que casa y `[id]` casa con
 * `nuevo` y `nueva`, así que cada ruta fija va antes que la ficha de su carpeta.
 * (Next ya prefiere la carpeta fija a `[id]` al servir; el orden evita que dos
 * entradas con estado o roles distintos se pisen.) Un test lo comprueba.
 */
export const UI_A_ROUTES: readonly UiARoute[] = [
  { path: "/dashboard", block: "R1", state: "all", roles: ["admin", "club"] },
  { path: "/torneos", block: "R3", state: "all", roles: ["admin", "club"] },
  { path: "/torneos/nuevo", block: "R3", state: "all", roles: ["admin", "club"] },
  { path: "/torneos/[id]", block: "R3", state: "all", roles: ["admin", "club"] },
  { path: "/torneos/[id]/editar", block: "R3", state: "all", roles: ["admin", "club"] },
  { path: "/ligas", block: "R3", state: "all", roles: ["admin", "club"] },
  { path: "/ligas/nuevo", block: "R3", state: "all", roles: ["admin", "club"] },
  { path: "/ligas/[id]", block: "R3", state: "all", roles: ["admin", "club"] },
  { path: "/ligas/[id]/editar", block: "R3", state: "all", roles: ["admin", "club"] },
  { path: "/ruedas", block: "R3", state: "all", roles: ["admin", "club"] },
  { path: "/ruedas/nueva", block: "R3", state: "all", roles: ["admin", "club"] },
  { path: "/ruedas/[id]", block: "R3", state: "all", roles: ["admin", "club"] },
  { path: "/patrocinadores", block: "R3", state: "all", roles: ["admin", "club"] },
  { path: "/mi-club/torneos", block: "R3", state: "all", roles: ["admin", "club"] },
  { path: "/inscripciones", block: "R3", state: "all", roles: ["admin", "club"] },
];

function hasRole(route: UiARoute, role: string | null | undefined): boolean {
  return !!role && (route.roles as readonly string[]).includes(role);
}

/** Un segmento dinámico del patrón, como una carpeta `[id]` del App Router. */
const DYNAMIC_SEGMENT = /^\[\w+\]$/;

/**
 * Si la ruta casa con el patrón de la tabla, segmento a segmento: los fijos,
 * iguales; uno dinámico (`[id]`), con cualquier segmento no vacío (sin `/`).
 * Así `/mi-club/reservas/bookings/[id]` casa con `/mi-club/reservas/bookings/abc`
 * y no con `/mi-club/reservas/bookings` ni con `…/abc/x`. Sin segmentos
 * dinámicos, la ruta tiene que ser la misma.
 */
export function matchUiARoute(pattern: string, pathname: string): boolean {
  const expected = pattern.split("/");
  const actual = pathname.split("/");
  return (
    expected.length === actual.length &&
    expected.every((segment, i) => (DYNAMIC_SEGMENT.test(segment) ? actual[i] !== "" : segment === actual[i]))
  );
}

/**
 * Destino de la reescritura (`/ui-a` + ruta), o null si se sirve la ruta tal
 * cual: la ruta casa con una de la tabla, el rol del token está en sus roles y,
 * además, su bloque ya es de todos o la copia dice `a`.
 */
export function uiARewrite(
  pathname: string,
  role: string | null | undefined,
  uiCopy: string | null | undefined,
  routes: readonly UiARoute[] = UI_A_ROUTES,
): string | null {
  const route = routes.find((r) => matchUiARoute(r.path, pathname));
  if (!route || !hasRole(route, role)) return null;
  if (route.state === "all" || uiCopy === UI_COPY_A) return `${UI_A_PREFIX}${pathname}`;
  return null;
}

/**
 * Si la URL del navegador solo se sirve en A por la copia (su ruta está en
 * `window`): al borrarse la copia, el servidor ya sirve la versión de siempre
 * en esa URL. Las rutas que son A de por sí (el catálogo) no cuentan.
 */
export function servedInAByCopy(pathname: string, routes: readonly UiARoute[] = UI_A_ROUTES): boolean {
  return routes.some((r) => matchUiARoute(r.path, pathname) && r.state === "window");
}

/** Los bloques con rutas en `window`. Solo puede haber uno a la vez. */
export function blocksInWindow(routes: readonly UiARoute[] = UI_A_ROUTES): UiBlock[] {
  return [...new Set(routes.filter((r) => r.state === "window").map((r) => r.block))];
}

/**
 * Si hay alguna ruta en `window` para ese rol del token: solo entonces tiene
 * sentido ofrecer «Probar el diseño nuevo». Sin ella, encenderlo no cambiaría
 * nada de lo que ve.
 */
export function uiAWindowOpenFor(
  role: string | null | undefined,
  routes: readonly UiARoute[] = UI_A_ROUTES,
): boolean {
  return routes.some((r) => r.state === "window" && hasRole(r, role));
}

/** `/ui-a/dashboard` → `/dashboard`. Lo demás, tal cual. */
export function stripUiAPrefix(pathname: string): string {
  if (pathname === UI_A_PREFIX) return "/";
  return pathname.startsWith(`${UI_A_PREFIX}/`) ? pathname.slice(UI_A_PREFIX.length) : pathname;
}
