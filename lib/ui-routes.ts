/**
 * Qué rutas del panel se sirven en el diseño nuevo (tema A). Puro, sin
 * dependencias de navegador: lo usan el middleware (que corre en el edge),
 * el armazón y los tests.
 *
 * Cada bloque del rediseño tiene una ventana de validación: mientras dura
 * (`window`), solo ven su versión A las cuentas apuntadas, que llevan la copia
 * `amt_ui=a` del ajuste de su cuenta (`User.panelDesign`, ver lib/ui-copy.ts).
 * Al cerrarla (`all`), la ve todo el que tenga el rol. La copia no es un
 * permiso: los permisos los aplican el back y AccessGate.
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
 * R1 en ventana: «Hoy» en A para el equipo de los clubes apuntados. Al cerrarla,
 * `state: "all"`. `/dashboard` es también la portada de AMT (rol `admin`), que
 * pasa a A en R5.
 */
export const UI_A_ROUTES: readonly UiARoute[] = [
  { path: "/dashboard", block: "R1", state: "window", roles: ["club"] },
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
 * Si la URL del navegador solo se sirve en A por la copia (su bloque está en
 * ventana): al borrarse la copia, el servidor ya sirve la versión de siempre
 * en esa URL. Las rutas que son A de por sí (el catálogo) no cuentan.
 */
export function servedInAByCopy(pathname: string, routes: readonly UiARoute[] = UI_A_ROUTES): boolean {
  return routes.some((r) => matchUiARoute(r.path, pathname) && r.state === "window");
}

/** Los bloques con la ventana abierta. Solo puede haber uno a la vez. */
export function blocksInWindow(routes: readonly UiARoute[] = UI_A_ROUTES): UiBlock[] {
  return [...new Set(routes.filter((r) => r.state === "window").map((r) => r.block))];
}

/**
 * Si hay una ventana abierta con alguna ruta para ese rol del token: solo
 * entonces tiene sentido ofrecer «Probar el diseño nuevo». Fuera de ella,
 * encenderlo no cambiaría nada de lo que ve.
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
