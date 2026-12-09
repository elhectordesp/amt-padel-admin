/**
 * Barra inferior del móvil (spec R1 §3.2): las cuatro primeras entradas visibles
 * del menú del rol y «Menú», que abre el cajón. La activa lleva aria-current.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { canAccess, type ClubArea, type ClubStaffRole } from "@/lib/club-permissions";

const nav = vi.hoisted(() => ({
  pathname: "/dashboard",
  role: "club" as "club" | "admin" | null,
  can: (() => true) as (area: string, level?: string) => boolean,
}));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: nav.role, clubId: "c1" }),
  isClub: (role: string | null) => role === "club",
}));
vi.mock("@/lib/use-club-access", () => ({ useClubAccess: () => ({ roles: null, can: nav.can }) }));
vi.mock("@/lib/use-accounts-enabled", () => ({ useAccountsEnabled: () => true }));

import { BottomNav } from "@/components/shell/bottom-nav";

function asRoles(roles: ClubStaffRole[]) {
  nav.can = (area, level = "read") => canAccess(roles, area as ClubArea, level as "read" | "write");
}

function renderBar(onOpenMenu = vi.fn(), menuOpen = false) {
  render(<BottomNav menuOpen={menuOpen} onOpenMenu={onOpenMenu} />);
  return screen.getByRole("navigation", { name: "Menú principal" });
}

const labels = (bar: HTMLElement) =>
  within(bar)
    .getAllByRole("listitem")
    .map((li) => li.textContent);

describe("BottomNav", () => {
  beforeEach(() => {
    nav.pathname = "/dashboard";
    nav.role = "club";
    asRoles(["OWNER"]);
  });

  it("propietario: Hoy, Calendario, Caja, Reservas y Menú", () => {
    const bar = renderBar();
    expect(labels(bar)).toEqual(["Hoy", "Calendario", "Caja", "Reservas", "Menú"]);
    expect(within(bar).getByRole("link", { name: "Caja" })).toHaveAttribute("href", "/caja");
  });

  it("resultados: Hoy, Torneos y Menú", () => {
    asRoles(["RESULTS"]);
    expect(labels(renderBar())).toEqual(["Hoy", "Torneos", "Menú"]);
  });

  it("entrenador: Hoy, Calendario, Reservas, Escuela y Menú", () => {
    asRoles(["COACH"]);
    expect(labels(renderBar())).toEqual(["Hoy", "Calendario", "Reservas", "Escuela", "Menú"]);
  });

  it("la entrada activa lleva aria-current y las demás no; también desde una ruta que cuelga de ella", () => {
    nav.pathname = "/mi-club/reservas/fijas";
    const bar = renderBar();
    expect(within(bar).getByRole("link", { name: "Reservas" })).toHaveAttribute("aria-current", "page");
    expect(within(bar).getByRole("link", { name: "Hoy" })).not.toHaveAttribute("aria-current");
  });

  it("con la ruta de la versión A (/ui-a/dashboard), marca Hoy igual", () => {
    nav.pathname = "/ui-a/dashboard";
    expect(within(renderBar()).getByRole("link", { name: "Hoy" })).toHaveAttribute("aria-current", "page");
  });

  it("«Menú» abre el cajón y dice si está abierto", async () => {
    const onOpenMenu = vi.fn();
    const bar = renderBar(onOpenMenu, false);
    const menu = within(bar).getByRole("button", { name: "Menú" });
    expect(menu).toHaveAttribute("aria-haspopup", "dialog");
    expect(menu).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(menu);
    expect(onOpenMenu).toHaveBeenCalledTimes(1);
  });

  it("mientras no se sabe el rol (primer pintado), solo «Menú»: el servidor pinta lo mismo", () => {
    nav.role = null;
    expect(labels(renderBar())).toEqual(["Menú"]);
  });
});
