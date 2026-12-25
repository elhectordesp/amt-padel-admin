/**
 * Los colores de la app instalada y de la barra del navegador (R5 E3a): el
 * `themeColor`, el `theme_color` y el `background_color` del manifest son el
 * fondo del tema A (`--a-gray-50` en globals.css), y la barra de estado de iOS
 * va en «default» (texto oscuro): sobre fondo claro, el texto blanco de
 * «black-translucent» no se lee.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// La raíz carga fuentes de Google y los proveedores: aquí solo importan sus metadatos
vi.mock("next/font/google", () => {
  const font = () => ({ variable: "--font-test", className: "font-test" });
  return { Inter: font, Playfair_Display: font, Geist: font };
});
vi.mock("@/components/providers", () => ({ Providers: ({ children }: { children: React.ReactNode }) => children }));

import { metadata, viewport } from "../../../app/layout";

const ROOT = process.cwd();
const read = (...parts: string[]) => readFileSync(join(ROOT, ...parts), "utf8");

/** El fondo de A tal como lo pinta el tema (el primitivo que `--background` toma). */
function backgroundOfA(): string {
  const css = read("app", "globals.css");
  const primitive = css.match(/--a-gray-50:\s*(#[0-9A-Fa-f]{6})/)?.[1];
  expect(primitive).toBeDefined();
  expect(css).toMatch(/--background:\s*var\(--a-gray-50\)/);
  return primitive!.toUpperCase();
}

describe("themeColor y manifest", () => {
  it("el themeColor es el fondo de A", () => {
    expect(String(viewport.themeColor).toUpperCase()).toBe(backgroundOfA());
  });

  it("theme_color y background_color del manifest son el fondo de A (no el dorado ni el negro del tema anterior)", () => {
    const manifest = JSON.parse(read("public", "manifest.json")) as Record<string, string>;
    expect(manifest.theme_color.toUpperCase()).toBe(backgroundOfA());
    expect(manifest.background_color.toUpperCase()).toBe(backgroundOfA());
  });

  it("la barra de estado de iOS va en «default», no «black-translucent»", () => {
    expect(metadata.appleWebApp).toMatchObject({ capable: true, statusBarStyle: "default" });
  });

  it("no se pone userScalable: pellizcar para ampliar sigue permitido", () => {
    expect(viewport).not.toHaveProperty("userScalable");
  });
});

describe("metadataBase", () => {
  afterEach(() => vi.unstubAllEnvs());

  /** El `metadataBase` del layout raíz, que se calcula al importarlo, con esa variable de entorno. */
  async function metadataBaseWith(baseUrl: string | undefined): Promise<string> {
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", baseUrl);
    vi.resetModules();
    const { metadata: fresh } = await import("../../../app/layout");
    return String(fresh.metadataBase);
  }

  it("sin variable, la URL de producción del panel: las imágenes Open Graph y Twitter salen absolutas", async () => {
    expect(await metadataBaseWith(undefined)).toBe("https://admin.amtpadel.com/");
  });

  it("una variable vacía cuenta como sin definir", async () => {
    expect(await metadataBaseWith("")).toBe("https://admin.amtpadel.com/");
  });

  it("con NEXT_PUBLIC_BASE_URL, esa URL", async () => {
    expect(await metadataBaseWith("https://preview.example.test")).toBe("https://preview.example.test/");
  });
});
