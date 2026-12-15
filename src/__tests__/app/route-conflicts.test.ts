/**
 * Dos páginas que dan la misma URL no pueden convivir: Next lo rechaza al
 * compilar («Conflicting paths», route-groups.md), y sin `next build` no se ve
 * hasta el despliegue. Recorre `app/`, quita los segmentos `(grupo)` y falla si
 * dos `page.*` o `route.*` dan la misma URL: pasa, por ejemplo, si se deja la
 * página vieja de `(admin)/…` al mover una pantalla a `(a)/…`.
 */
import { describe, it, expect } from "vitest";
import { readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";

/** `page.tsx`, `page.ts`, `page.jsx`… y los `route.*`: lo que sirve una URL. */
const ENTRY = /^(page|route)\.(tsx|ts|jsx|js|mdx)$/;

/** `(admin)`, no `(.)x` ni `(..)x` (rutas interceptadas, que sí llevan URL). */
const isGroup = (segment: string) => /^\(.+\)$/.test(segment) && !/^\(\.+\)/.test(segment);
const isSlot = (segment: string) => segment.startsWith("@");

/** La URL que sirve un fichero de `app/` (ruta relativa, con `/`), sin grupos ni ranuras. */
function urlOf(file: string): string {
  const segments = file.split("/").slice(0, -1).filter((s) => !isGroup(s) && !isSlot(s));
  return `/${segments.join("/")}`;
}

/** Las URL que sirven varios ficheros a la vez, con quiénes son. */
function findConflicts(files: readonly string[]): Record<string, string[]> {
  const byUrl = new Map<string, string[]>();
  for (const file of files) {
    const url = urlOf(file);
    byUrl.set(url, [...(byUrl.get(url) ?? []), file]);
  }
  return Object.fromEntries([...byUrl].filter(([, list]) => list.length > 1));
}

/** Los `page.*` y `route.*` de `app/`, relativos a ella y con `/`; las carpetas `_privadas` no cuentan. */
function entriesOf(root: string, dir = root): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name.startsWith("_") ? [] : entriesOf(root, full);
    return ENTRY.test(entry.name) ? [relative(root, full).split(sep).join("/")] : [];
  });
}

describe("urlOf", () => {
  it("quita los grupos y las ranuras, y deja las carpetas dinámicas", () => {
    expect(urlOf("(admin)/mi-club/reservas/page.tsx")).toBe("/mi-club/reservas");
    expect(urlOf("(a)/mi-club/reservas/bookings/[id]/page.tsx")).toBe("/mi-club/reservas/bookings/[id]");
    expect(urlOf("(a)/(x)/torneos/@modal/page.tsx")).toBe("/torneos");
    expect(urlOf("page.tsx")).toBe("/");
    expect(urlOf("(admin)/page.tsx")).toBe("/");
  });

  it("una carpeta interceptada es una URL, no un grupo", () => {
    expect(urlOf("(a)/fotos/(.)ver/page.tsx")).toBe("/fotos/(.)ver");
  });
});

describe("findConflicts", () => {
  it("ve la misma URL en dos grupos: la página vieja junto a la nueva", () => {
    expect(
      findConflicts([
        "(admin)/mi-club/reservas/calendario/page.tsx",
        "(a)/mi-club/reservas/calendario/page.tsx",
        "(a)/mi-club/reservas/bookings/page.tsx",
      ]),
    ).toEqual({
      "/mi-club/reservas/calendario": [
        "(admin)/mi-club/reservas/calendario/page.tsx",
        "(a)/mi-club/reservas/calendario/page.tsx",
      ],
    });
  });

  it("una página y un `route` de la misma URL también chocan", () => {
    expect(Object.keys(findConflicts(["(a)/x/page.tsx", "(admin)/x/route.ts"]))).toEqual(["/x"]);
  });

  it("URL distintas, aunque compartan carpeta de grupo, no chocan", () => {
    expect(findConflicts(["(a)/x/page.tsx", "(a)/ui-a/x/page.tsx", "(admin)/y/page.tsx"])).toEqual({});
  });
});

describe("app/", () => {
  it("ninguna URL la sirven dos páginas (ni una página y un route)", () => {
    const files = entriesOf(join(process.cwd(), "app"));
    expect(files.length).toBeGreaterThan(0);
    expect(findConflicts(files)).toEqual({});
  });
});
