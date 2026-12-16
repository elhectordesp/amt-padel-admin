/**
 * Mi club en el diseño nuevo (R5 E1): los enlaces a los otros ajustes del club, que antes eran
 * dos botones («Ajustes de reservas» y «Opciones de torneo») y ahora son la navegación de
 * sección de la izquierda (`sideNav`). Cada enlace sale solo si el rol puede leer el área de su
 * página (areaForPath: ajustes y equipo). «Opciones de torneo» ya no es de Mi club: es la
 * pestaña «Opciones» de Torneos (nav-config), con el área de torneos.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { canAccess, type ClubArea, type ClubStaffRole } from "@/lib/club-permissions";
import { navForRole } from "@/lib/nav-config";

vi.mock("next/navigation", () => ({
  usePathname: () => "/mi-club",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/admin/courts-manager", () => ({ CourtsManager: () => null }));
vi.mock("@/components/admin/club-amt-plan-card", () => ({ ClubAmtPlanCard: () => null }));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: "club", clubId: "c1" }),
  isClub: (role: string | null) => role === "club",
}));
vi.mock("@/lib/use-accounts-enabled", () => ({ useAccountsEnabled: () => false }));

const access = vi.hoisted(() => ({
  roles: ["OWNER"] as string[],
  can: (() => true) as (area: string, level?: string) => boolean,
}));
vi.mock("@/lib/use-club-access", () => ({ useClubAccess: () => ({ ...access, known: true }) }));

vi.mock("@/lib/services/admin", () => ({
  adminService: {
    clubs: {
      findOne: vi.fn(() => new Promise(() => {})),
      fiscal: vi.fn(() => new Promise(() => {})),
    },
  },
}));

import MiClubPage from "../../../app/(a)/mi-club/page";

function asRoles(roles: ClubStaffRole[]) {
  access.roles = roles;
  access.can = (area, level = "read") => canAccess(roles, area as ClubArea, level as "read" | "write");
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MiClubPage />
    </QueryClientProvider>,
  );
}

const sections = () =>
  within(screen.getByRole("navigation", { name: "Secciones de Mi club" }))
    .getAllByRole("link")
    .map((a) => [a.textContent, a.getAttribute("href")]);

describe("Mi club — enlaces a los otros ajustes del club", () => {
  beforeEach(() => asRoles(["OWNER"]));

  it("propietario: los ajustes de reservas (cada uno a su página), el equipo y el historial", () => {
    renderPage();
    expect(sections()).toEqual([
      ["Datos", "/mi-club"],
      ["Pistas", "/mi-club/reservas/pistas"],
      ["Horarios", "/mi-club/reservas/horarios"],
      ["Precios", "/mi-club/reservas/precios"],
      ["Extras", "/mi-club/reservas/extras"],
      ["Reglas de reserva", "/mi-club/reservas/configuracion"],
      ["Normas", "/mi-club/reservas/normas"],
      ["Reservas en la app", "/mi-club/reservas/activacion"],
      ["Equipo", "/mi-club/equipo"],
      ["Historial", "/historial"],
    ]);
    // Los dos botones de antes ya no están: las secciones los sustituyen
    expect(screen.queryByRole("navigation", { name: "Más ajustes del club" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Ajustes de reservas" })).not.toBeInTheDocument();
  });

  it("recepción (lee ajustes): los ajustes de reservas; sin Equipo ni Historial, que piden «staff»", () => {
    asRoles(["RECEPTION"]);
    renderPage();
    const labels = sections().map(([label]) => label);
    expect(labels).toContain("Pistas");
    expect(labels).toContain("Reservas en la app");
    expect(labels).not.toContain("Equipo");
    expect(labels).not.toContain("Historial");
  });

  it("«Opciones de torneo» sale en Torneos, con el área de torneos, y no en Mi club", () => {
    const entry = (role: ClubStaffRole) =>
      navForRole("club", { can: (area, level = "read") => canAccess([role], area as ClubArea, level) })
        .flatMap((g) => g.entries)
        .find((e) => e.label === "Torneos");
    // Torneos (que no lee los ajustes) ve «Opciones» en su entrada de Torneos
    expect(entry("TOURNAMENTS")?.sections?.map((s) => s.label)).toContain("Opciones");
    expect(entry("TOURNAMENTS")?.sections?.find((s) => s.label === "Opciones")?.href).toBe("/mi-club/torneos");
    // Y no hay ningún enlace a ella entre las secciones de Mi club
    renderPage();
    expect(sections().map(([, href]) => href)).not.toContain("/mi-club/torneos");
  });

  it("sin leer los ajustes ni el equipo, ninguna sección (el aviso de «sin acceso» lo da la puerta del armazón)", () => {
    access.can = (area) => area !== "settings" && area !== "staff";
    renderPage();
    expect(screen.queryByRole("navigation", { name: "Secciones de Mi club" })).not.toBeInTheDocument();
  });
});
