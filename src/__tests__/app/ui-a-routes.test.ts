/**
 * La tabla de rutas A (`lib/ui-routes.ts`) y las carpetas de `app/` tienen que
 * decir lo mismo: una página bajo `app/(a)/ui-a/` que no está en la tabla no se
 * ve nunca (el middleware solo reescribe lo que figura en ella), y una entrada
 * sin página da un 404 al equipo del club. Y como AMT (rol `admin`) no se
 * reescribe, cada URL de la tabla conserva su pantalla de siempre en `app/(admin)/`.
 * Sin `next build` no se ve ninguna de las dos hasta el despliegue.
 */
import { describe, it, expect } from "vitest";
import { existsSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { UI_A_PREFIX, UI_A_ROUTES } from "../../../lib/ui-routes";

const APP = join(process.cwd(), "app");
const UI_A_DIR = join(APP, "(a)", UI_A_PREFIX.slice(1));

/** Las rutas (`/torneos/[id]/editar`) de los `page.tsx` bajo una carpeta, sin el prefijo de la carpeta. */
function pagesUnder(root: string, dir = root): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name.startsWith("_") ? [] : pagesUnder(root, full);
    if (entry.name !== "page.tsx") return [];
    const dirPath = relative(root, dir).split(sep).filter(Boolean).join("/");
    return [`/${dirPath}`];
  });
}

describe("app/(a)/ui-a frente a UI_A_ROUTES", () => {
  it("cada página A está en la tabla y cada ruta de la tabla tiene su página A", () => {
    const pages = pagesUnder(UI_A_DIR).sort();
    expect(pages.length).toBeGreaterThan(0);
    expect(pages).toEqual(UI_A_ROUTES.map((r) => r.path).sort());
  });

  it("cada ruta de la tabla conserva la pantalla de AMT en app/(admin) (sigue ahí hasta R5)", () => {
    const missing = UI_A_ROUTES.map((r) => r.path).filter(
      (path) => !existsSync(join(APP, "(admin)", ...path.split("/").filter(Boolean), "page.tsx")),
    );
    expect(missing).toEqual([]);
  });
});
