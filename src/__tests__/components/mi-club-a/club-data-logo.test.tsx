/**
 * Datos del club (R5 E1): el logo del club se ve con el componente de imagen de Next, sin
 * pasar por el optimizador (el logo ya está subido a su sitio y se pide tal cual), y sin
 * logo sale el hueco con el icono; «Subir logo» / «Cambiar logo» sigue a lo que hay.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import type { Club } from "@/types";
import { renderA } from "../inscripciones-a/render-a";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: "club", clubId: "c1" }),
  isClub: (r: string | null) => r === "club",
}));
vi.mock("@/lib/use-me", () => ({
  useMe: () => ({
    data: { id: "staff", name: "Equipo", activeClubId: "c1", clubs: [{ clubId: "c1", clubName: "Club Centro", roles: ["OWNER"] }] },
    isLoading: false,
    isError: false,
  }),
}));
// Lo que no es del logo (pistas, plan con AMT, navegación de Ajustes) no entra en esta prueba
vi.mock("@/components/admin/courts-manager", () => ({ CourtsManager: () => null }));
vi.mock("@/components/admin/club-amt-plan-card", () => ({ ClubAmtPlanCard: () => null }));
vi.mock("@/components/shell/settings-nav", () => ({
  SettingsPage: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

const adminMock = vi.hoisted(() => ({
  clubs: { findOne: vi.fn(), fiscal: vi.fn(), update: vi.fn(), uploadLogo: vi.fn() },
}));
vi.mock("@/lib/services/admin", () => ({ adminService: adminMock }));

import { ClubDataPage } from "@/components/admin/mi-club-a/club-data-page";

const WAIT = { timeout: 5000 };
const LOGO_URL = "https://cdn.example.test/clubs/c1/logo.png";

function club(patch: Partial<Club>): Club {
  return { id: "c1", name: "Club Centro", city: "Madrid", active: true, ...patch } as Club;
}

beforeEach(() => {
  vi.clearAllMocks();
  adminMock.clubs.fiscal.mockResolvedValue({ legalName: "", taxId: "", fiscalAddress: "" });
});

describe("Datos del club — logo", () => {
  it("con logo lo enseña tal cual está subido, sin pasar por el optimizador, y ofrece «Cambiar logo»", async () => {
    adminMock.clubs.findOne.mockResolvedValue(club({ logoUrl: LOGO_URL }));
    renderA(<ClubDataPage />);

    const logo = await screen.findByRole("img", { name: "Logo de tu club" }, WAIT);
    expect(logo).toHaveAttribute("src", LOGO_URL);
    expect(logo).toHaveAttribute("width", "80");
    expect(logo).toHaveAttribute("height", "80");
    expect(logo.className).toContain("object-contain");
    expect(screen.getByRole("button", { name: "Cambiar logo" })).toBeInTheDocument();
  });

  it("sin logo no hay imagen y se ofrece «Subir logo»", async () => {
    adminMock.clubs.findOne.mockResolvedValue(club({ logoUrl: null }));
    renderA(<ClubDataPage />);

    expect(await screen.findByRole("button", { name: "Subir logo" }, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Logo de tu club" })).not.toBeInTheDocument();
  });
});
