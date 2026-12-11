/**
 * Mi club (tema actual, R1 E3): enlaces a «Ajustes de reservas» y a «Opciones
 * de torneo», que no tenían ninguno. Cada uno sale solo si el rol puede leer el
 * área de su página (areaForPath: ajustes y torneos).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { canAccess, type ClubArea, type ClubStaffRole } from "@/lib/club-permissions";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/admin/header", () => ({ Header: ({ title }: { title: string }) => <h1>{title}</h1> }));
vi.mock("@/components/admin/courts-manager", () => ({ CourtsManager: () => null }));
vi.mock("@/components/admin/club-fiscal-card", () => ({ ClubFiscalCard: () => null }));
vi.mock("@/components/admin/club-amt-plan-card", () => ({ ClubAmtPlanCard: () => null }));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: "club", clubId: "c1" }),
  isClub: (role: string | null) => role === "club",
}));

const access = vi.hoisted(() => ({
  roles: ["OWNER"] as string[],
  can: (() => true) as (area: string, level?: string) => boolean,
}));
vi.mock("@/lib/use-club-access", () => ({ useClubAccess: () => access }));

vi.mock("@/lib/services/admin", () => ({
  adminService: { clubs: { findOne: vi.fn(() => new Promise(() => {})) } },
}));

import MiClubPage from "../../../app/(admin)/mi-club/page";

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

describe("Mi club — enlaces a los otros ajustes del club", () => {
  beforeEach(() => asRoles(["OWNER"]));

  it("propietario: «Ajustes de reservas» y «Opciones de torneo», cada uno a su página", () => {
    renderPage();
    const nav = screen.getByRole("navigation", { name: "Más ajustes del club" });
    expect(nav).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ajustes de reservas" })).toHaveAttribute("href", "/mi-club/reservas");
    expect(screen.getByRole("link", { name: "Opciones de torneo" })).toHaveAttribute("href", "/mi-club/torneos");
  });

  it("recepción (lee ajustes y torneos): los dos", () => {
    asRoles(["RECEPTION"]);
    renderPage();
    expect(screen.getByRole("link", { name: "Ajustes de reservas" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Opciones de torneo" })).toBeInTheDocument();
  });

  it("sin el área de torneos, no sale «Opciones de torneo»", () => {
    access.can = (area) => area !== "tournaments";
    renderPage();
    expect(screen.getByRole("link", { name: "Ajustes de reservas" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Opciones de torneo" })).not.toBeInTheDocument();
  });

  it("sin leer los ajustes ni los torneos, ninguno", () => {
    access.can = (area) => area !== "tournaments" && area !== "settings";
    renderPage();
    expect(screen.queryByRole("navigation", { name: "Más ajustes del club" })).not.toBeInTheDocument();
  });
});
