/**
 * La navegación de sección de los ajustes del tema A (R5 E1; spec R1 §3.4, §4.6 y
 * revisión C11): en Mi club, una navegación a la izquierda con enlaces y sin
 * pestañas; la sección abierta lleva `aria-current`; cada rol ve solo las
 * secciones que su rol puede leer (`areaForPath`); por debajo de 1024 px es un
 * botón con la sección abierta que despliega la lista; y una pantalla sin
 * secciones (Mi perfil, el Historial de AMT) va en una columna.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { canAccess, type ClubArea, type ClubStaffRole } from "@/lib/club-permissions";

const nav = vi.hoisted(() => ({ pathname: "/mi-club", role: "club" as "club" | "admin" | null, roles: ["OWNER"] as string[] }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname, useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: nav.role, clubId: "c1" }),
  isClub: (role: string | null) => role === "club",
}));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({
    roles: nav.roles,
    can: (area: ClubArea, level: "read" | "write" = "read") => canAccess(nav.roles as ClubStaffRole[], area, level),
    known: true,
  }),
}));
vi.mock("@/lib/use-accounts-enabled", () => ({ useAccountsEnabled: () => false }));

import { SettingsPage } from "@/components/shell/settings-nav";

const FULL = [
  "Datos", "Pistas", "Horarios", "Precios", "Extras", "Reglas de reserva", "Normas", "Reservas en la app", "Equipo", "Historial",
];

function sections() {
  return within(screen.getByRole("navigation", { name: "Secciones de Mi club" }))
    .getAllByRole("link")
    .map((a) => a.textContent);
}

beforeEach(() => {
  nav.pathname = "/mi-club";
  nav.role = "club";
  nav.roles = ["OWNER"];
});

describe("SettingsPage / SettingsNav", () => {
  it("Mi club: el título es el h1 y las diez secciones son enlaces a su ruta, sin pestañas", () => {
    nav.pathname = "/mi-club/reservas/pistas";
    render(
      <SettingsPage title="Pistas">
        <p>contenido</p>
      </SettingsPage>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Pistas" })).toBeInTheDocument();
    expect(sections()).toEqual(FULL);
    expect(within(screen.getByRole("navigation", { name: "Secciones de Mi club" })).getByRole("link", { name: "Precios" })).toHaveAttribute(
      "href",
      "/mi-club/reservas/precios",
    );
    // La cabecera no pinta pestañas de sección (C11)
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(screen.getAllByRole("navigation")).toHaveLength(1);
    expect(screen.getByText("contenido")).toBeInTheDocument();
  });

  it("la sección abierta lleva aria-current; Datos solo en /mi-club, no en las que cuelgan de ella", () => {
    nav.pathname = "/mi-club/reservas/pistas";
    const { unmount } = render(<SettingsPage title="Pistas">x</SettingsPage>);
    const links = within(screen.getByRole("navigation", { name: "Secciones de Mi club" }));
    expect(links.getByRole("link", { name: "Pistas" })).toHaveAttribute("aria-current", "page");
    expect(links.getByRole("link", { name: "Datos" })).not.toHaveAttribute("aria-current");
    unmount();

    nav.pathname = "/mi-club";
    render(<SettingsPage title="Datos del club">x</SettingsPage>);
    expect(
      within(screen.getByRole("navigation", { name: "Secciones de Mi club" })).getByRole("link", { name: "Datos" }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("Equipo e Historial también son secciones, y marcan Mi club", () => {
    nav.pathname = "/historial";
    render(<SettingsPage title="Historial">x</SettingsPage>);
    expect(
      within(screen.getByRole("navigation", { name: "Secciones de Mi club" })).getByRole("link", { name: "Historial" }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("recepción (lee los ajustes, no el equipo): sin Equipo ni Historial", () => {
    nav.roles = ["RECEPTION"];
    render(<SettingsPage title="Datos del club">x</SettingsPage>);
    expect(sections()).toEqual(FULL.filter((s) => s !== "Equipo" && s !== "Historial"));
  });

  it("gestor: las diez (el equipo lo lee, aunque no lo cambie)", () => {
    nav.roles = ["MANAGER"];
    render(<SettingsPage title="Datos del club">x</SettingsPage>);
    expect(sections()).toEqual(FULL);
  });

  it("por debajo de 1024 px es un botón con la sección abierta que despliega la lista de enlaces", async () => {
    nav.pathname = "/mi-club/reservas/precios";
    render(<SettingsPage title="Precios">x</SettingsPage>);
    const trigger = screen.getByRole("button", { name: /Secciones de Mi club:\s*Precios/ });
    await userEvent.click(trigger);
    const items = await screen.findAllByRole("menuitem");
    expect(items.map((i) => i.textContent)).toEqual(FULL);
    expect(screen.getByRole("menuitem", { name: "Horarios" })).toHaveAttribute("href", "/mi-club/reservas/horarios");
  });

  it("sin secciones (Mi perfil): una columna, sin navegación", () => {
    nav.pathname = "/perfil";
    render(<SettingsPage title="Mi perfil">formulario</SettingsPage>);
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.getByText("formulario")).toBeInTheDocument();
  });

  it("AMT: su Historial no lleva la navegación de Mi club", () => {
    nav.role = "admin";
    nav.pathname = "/historial";
    render(<SettingsPage title="Historial" wide>x</SettingsPage>);
    expect(screen.queryByRole("navigation", { name: "Secciones de Mi club" })).not.toBeInTheDocument();
  });

  it("antes de saber el rol no hay navegación: servidor y navegador pintan lo mismo", () => {
    nav.role = null;
    render(<SettingsPage title="Datos del club">x</SettingsPage>);
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });
});
