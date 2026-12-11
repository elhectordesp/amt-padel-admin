/**
 * Pestañas de sección del tema A (spec R1 §4.6): enlaces en una <nav> con
 * nombre; la activa, la del href más largo que cubre la ruta, con
 * aria-current="page", también con la ruta reescrita a /ui-a.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";

const nav = vi.hoisted(() => ({ pathname: "/torneos" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import { TabNav } from "@/components/shell/tab-nav";

const ITEMS = [
  { label: "Torneos", href: "/torneos" },
  { label: "Ligas", href: "/ligas" },
  { label: "Opciones", href: "/mi-club/torneos" },
];

beforeEach(() => {
  nav.pathname = "/torneos";
});

describe("TabNav", () => {
  it("una navegación con nombre y un enlace por pestaña", () => {
    render(<TabNav label="Secciones de Torneos" items={ITEMS} />);
    const tabs = screen.getByRole("navigation", { name: "Secciones de Torneos" });
    expect(within(tabs).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
      "/torneos", "/ligas", "/mi-club/torneos",
    ]);
  });

  it("la activa lleva aria-current, también en una ficha que cuelga de ella", () => {
    nav.pathname = "/ligas/l1";
    render(<TabNav label="Secciones" items={ITEMS} />);
    expect(screen.getByRole("link", { name: "Ligas" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Torneos" })).not.toHaveAttribute("aria-current");
  });

  it("con la reescritura (/ui-a/…), igual", () => {
    nav.pathname = "/ui-a/mi-club/torneos";
    render(<TabNav label="Secciones" items={ITEMS} />);
    expect(screen.getByRole("link", { name: "Opciones" })).toHaveAttribute("aria-current", "page");
  });
});
