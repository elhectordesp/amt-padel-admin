/**
 * Menú lateral y cajón del tema A (spec R1 §3.2 y §4.21): grupos con su rótulo,
 * aria-current en la entrada activa, «Contraer menú» recordado por el navegador,
 * y el cajón: diálogo con nombre, foco dentro, Escape, se cierra al navegar y
 * devuelve el foco al «Menú» que lo abrió.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { useRef, useState } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { canAccess, type ClubArea, type ClubStaffRole } from "@/lib/club-permissions";

const nav = vi.hoisted(() => ({
  pathname: "/dashboard",
  can: (() => true) as (area: string, level?: string) => boolean,
  known: true,
  me: undefined as unknown,
}));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: "club", clubId: "c1" }),
  isClub: (role: string | null) => role === "club",
}));
vi.mock("@/lib/use-club-access", () => ({ useClubAccess: () => ({ roles: null, can: nav.can, known: nav.known }) }));
vi.mock("@/lib/use-accounts-enabled", () => ({ useAccountsEnabled: () => false }));
vi.mock("@/lib/use-me", () => ({ useMe: () => ({ data: nav.me }), ME_QUERY_KEY: ["admin-me"] }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ clear: vi.fn(), invalidateQueries: vi.fn() }) }));

import { NavDrawer, Sidebar } from "@/components/shell/sidebar";
import { tabAndStayInside } from "../../focus-trap";

function asRoles(roles: ClubStaffRole[]) {
  nav.can = (area, level = "read") => canAccess(roles, area as ClubArea, level as "read" | "write");
}

function DrawerHarness() {
  const root = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  return (
    <div ref={root} data-ui="a" data-testid="tema-a">
      <button
        type="button"
        onClick={(e) => {
          opener.current = e.currentTarget;
          setOpen(true);
        }}
      >
        Abrir menú
      </button>
      <NavDrawer open={open} onOpenChange={setOpen} container={root} opener={opener} />
    </div>
  );
}

beforeEach(() => {
  nav.pathname = "/dashboard";
  nav.me = { id: "u1", name: "Héctor", activeClubId: "c1", clubs: [{ clubId: "c1", clubName: "Helike Padel Club", roles: ["OWNER"] }] };
  asRoles(["OWNER"]);
  nav.known = true;
  window.localStorage.clear();
});

describe("Sidebar", () => {
  it("mientras no se saben los roles del equipo (o /auth/me falla): solo «Hoy», nada por área", () => {
    nav.known = false;
    // Sin roles, `can` dice que sí (decide el back): el menú no debe fiarse de eso
    nav.can = () => true;
    render(<Sidebar menuOpen={false} onOpenMenu={vi.fn()} />);
    const menu = screen.getByRole("navigation", { name: "Menú principal" });
    expect(within(menu).getAllByRole("link").map((a) => a.textContent)).toEqual(["Hoy"]);
  });

  it("«Menú principal» con los grupos y sus entradas; la activa con aria-current", () => {
    nav.pathname = "/mi-club/torneos";
    render(<Sidebar menuOpen={false} onOpenMenu={vi.fn()} />);
    const menu = screen.getByRole("navigation", { name: "Menú principal" });
    expect(within(menu).getByRole("list", { name: "Día a día" })).toBeInTheDocument();
    expect(within(menu).getByRole("list", { name: "Actividades" })).toBeInTheDocument();
    expect(within(menu).getByRole("list", { name: "Gestión" })).toBeInTheDocument();
    expect(within(menu).getByRole("link", { name: "Torneos" })).toHaveAttribute("aria-current", "page");
    expect(within(menu).getByRole("link", { name: "Mi club" })).not.toHaveAttribute("aria-current");
    // Sin el módulo «Cuentas», no sale
    expect(within(menu).queryByRole("link", { name: "Cuentas" })).not.toBeInTheDocument();
  });

  it("la marca y el club con el que se trabaja", () => {
    render(<Sidebar menuOpen={false} onOpenMenu={vi.fn()} />);
    expect(screen.getByText("AMT")).toBeInTheDocument();
    expect(screen.getByText("Helike Padel Club")).toBeInTheDocument();
  });

  it("«Menú» del carril abre el cajón", async () => {
    const onOpenMenu = vi.fn();
    render(<Sidebar menuOpen={false} onOpenMenu={onOpenMenu} />);
    await userEvent.click(screen.getByRole("button", { name: "Menú" }));
    expect(onOpenMenu).toHaveBeenCalledTimes(1);
  });

  it("«Contraer menú» lo pasa al carril y el navegador lo recuerda", async () => {
    const { unmount } = render(<Sidebar menuOpen={false} onOpenMenu={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Contraer menú" }));
    expect(screen.getByRole("button", { name: "Desplegar menú" })).toBeInTheDocument();
    expect(window.localStorage.getItem("amt.menu-contraido")).toBe("1");
    unmount();

    render(<Sidebar menuOpen={false} onOpenMenu={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Desplegar menú" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Desplegar menú" }));
    expect(window.localStorage.getItem("amt.menu-contraido")).toBeNull();
  });
});

describe("NavDrawer", () => {
  it("es un diálogo «Menú» dentro del tema A, con el foco en «Cerrar menú»", async () => {
    render(<DrawerHarness />);
    await userEvent.click(screen.getByRole("button", { name: "Abrir menú" }));
    const drawer = await screen.findByRole("dialog", { name: "Menú" });
    expect(screen.getByTestId("tema-a").contains(drawer)).toBe(true);
    await waitFor(() => expect(within(drawer).getByRole("button", { name: "Cerrar menú" })).toHaveFocus());
    expect(within(drawer).getByRole("navigation", { name: "Menú principal" })).toBeInTheDocument();
  });

  it("Escape lo cierra y el foco vuelve al botón que lo abrió", async () => {
    const user = userEvent.setup();
    render(<DrawerHarness />);
    const opener = screen.getByRole("button", { name: "Abrir menú" });
    await user.click(opener);
    await screen.findByRole("dialog", { name: "Menú" });
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Menú" })).not.toBeInTheDocument());
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it("el tabulador no sale del cajón, ni hacia delante ni hacia atrás", async () => {
    const user = userEvent.setup();
    render(<DrawerHarness />);
    const opener = screen.getByRole("button", { name: "Abrir menú" });
    await user.click(opener);
    const drawer = await screen.findByRole("dialog", { name: "Menú" });
    // La capa del cajón: el diálogo y las guardas de base-ui que devuelven el foco dentro
    const layer = drawer.parentElement!;
    for (const shift of [false, true]) {
      for (let i = 0; i < 15; i += 1) {
        await tabAndStayInside(user, layer, shift);
        expect(document.activeElement).not.toBe(opener);
      }
    }
  });

  it("al elegir una entrada, se cierra", async () => {
    render(<DrawerHarness />);
    await userEvent.click(screen.getByRole("button", { name: "Abrir menú" }));
    const drawer = await screen.findByRole("dialog", { name: "Menú" });
    await userEvent.click(within(drawer).getByRole("link", { name: "Caja" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Menú" })).not.toBeInTheDocument());
  });
});
