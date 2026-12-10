/**
 * Cabecera de página del tema A (spec R1 §3.5 y §4.21): título de la pestaña del
 * navegador, h1 con hasta 3 chips, migas (rastro en el PC y «‹ anterior» con el
 * dedo), acciones (principal, dos secundarias y «⋯») y pestañas de sección
 * salidas del menú.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CalendarDays, Plus, Wallet } from "lucide-react";

const nav = vi.hoisted(() => ({ pathname: "/dashboard" }));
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
vi.mock("@/lib/use-club-access", () => ({ useClubAccess: () => ({ roles: null, can: () => true, known: true }) }));
vi.mock("@/lib/use-accounts-enabled", () => ({ useAccountsEnabled: () => false }));

import { PageHeader } from "@/components/shell/page-header";

beforeEach(() => {
  nav.pathname = "/dashboard";
  document.title = "AMT Admin";
});

describe("PageHeader", () => {
  it("un solo h1 con el título y la pestaña del navegador «Hoy · AMT Pádel», que se devuelve al salir", () => {
    const { unmount } = render(<PageHeader title="Hoy" subtitle="Miércoles, 9 de diciembre" />);
    expect(screen.getByRole("heading", { level: 1, name: "Hoy" })).toBeInTheDocument();
    expect(screen.getByText("Miércoles, 9 de diciembre")).toBeInTheDocument();
    expect(document.title).toBe("Hoy · AMT Pádel");
    unmount();
    expect(document.title).toBe("AMT Admin");
  });

  it("como mucho tres chips de estado", () => {
    render(
      <PageHeader
        title="Open Navidad"
        status={[
          { tone: "success", label: "Inscripción abierta" },
          { tone: "info", label: "Con lista de espera" },
          { tone: "warning", label: "Sin cuadro" },
          { tone: "neutral", label: "Cuarto" },
        ]}
      />,
    );
    expect(screen.getByText("Sin cuadro")).toBeInTheDocument();
    expect(screen.queryByText("Cuarto")).not.toBeInTheDocument();
  });

  it("primer nivel: sin migas ni «Volver»", () => {
    render(<PageHeader title="Hoy" />);
    expect(screen.queryByRole("navigation", { name: "Migas" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Volver a/ })).not.toBeInTheDocument();
  });

  it("migas: el rastro (solo con ratón desde 1024 px) y «‹ anterior» de 44 px para el resto", () => {
    render(<PageHeader title="Open Navidad Ribera" breadcrumbs={[{ label: "Torneos", href: "/torneos" }]} />);
    const trail = screen.getByRole("navigation", { name: "Migas" });
    expect(trail).toHaveClass("hidden", "lg:pointer-fine:block");
    expect(within(trail).getByRole("link", { name: "Torneos" })).toHaveAttribute("href", "/torneos");
    expect(within(trail).getByText("Open Navidad Ribera")).toHaveAttribute("aria-current", "page");

    const back = screen.getByRole("link", { name: "Volver a Torneos" });
    expect(back).toHaveAttribute("href", "/torneos");
    expect(back).toHaveClass("min-h-11", "lg:pointer-fine:hidden");
  });

  it("más de tres tramos: los del medio se resumen en «…»", () => {
    render(
      <PageHeader
        title="Inscripciones"
        breadcrumbs={[
          { label: "Torneos", href: "/torneos" },
          { label: "Open Navidad", href: "/torneos/t1" },
          { label: "Categorías", href: "/torneos/t1/categorias" },
        ]}
      />,
    );
    const items = within(screen.getByRole("navigation", { name: "Migas" })).getAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual(["Torneos", "…", "Inscripciones"]);
    // «Volver» lleva al tramo anterior
    expect(screen.getByRole("link", { name: "Volver a Categorías" })).toHaveAttribute("href", "/torneos/t1/categorias");
  });

  it("acciones: la principal (a todo el ancho en el móvil), las secundarias desde 1024 px y, por debajo, en «⋯»", async () => {
    const onExport = vi.fn();
    render(
      <PageHeader
        title="Hoy"
        primaryAction={{ label: "Nueva reserva", icon: Plus, href: "/mi-club/reservas/calendario?nueva=1" }}
        actions={[
          { label: "Abrir calendario", icon: CalendarDays, href: "/mi-club/reservas/calendario" },
          { label: "Caja del día", icon: Wallet, href: "/caja" },
        ]}
        menu={[{ label: "Exportar", onSelect: onExport }]}
      />,
    );
    const primary = screen.getByRole("link", { name: "Nueva reserva" });
    expect(primary).toHaveAttribute("href", "/mi-club/reservas/calendario?nueva=1");
    expect(primary).toHaveClass("max-sm:w-full", "max-sm:order-last");
    expect(screen.getByRole("link", { name: "Abrir calendario" })).toHaveClass("max-lg:hidden");

    // Dos «⋯»: el del PC solo con el menú, y el de tablet y móvil con las secundarias
    const [wide, narrow] = screen.getAllByRole("button", { name: "Más acciones" });
    expect(wide).toHaveClass("max-lg:hidden");
    expect(narrow).toHaveClass("lg:hidden");

    await userEvent.click(narrow);
    const items = within(await screen.findByRole("menu")).getAllByRole("menuitem");
    expect(items.map((i) => i.textContent)).toEqual(["Abrir calendario", "Caja del día", "Exportar"]);
    expect(items[1]).toHaveAttribute("href", "/caja");
  });

  it("sin secundarias ni menú, no hay «⋯»", () => {
    render(<PageHeader title="Hoy" primaryAction={{ label: "Nueva reserva", href: "/x" }} />);
    expect(screen.queryByRole("button", { name: "Más acciones" })).not.toBeInTheDocument();
  });

  it("pestañas «auto»: las de la entrada del menú, con la activa marcada", () => {
    nav.pathname = "/mi-club/torneos";
    render(<PageHeader title="Opciones de torneo" sections="auto" />);
    const tabs = screen.getByRole("navigation", { name: "Secciones de Torneos" });
    expect(within(tabs).getAllByRole("link").map((l) => l.textContent)).toEqual([
      "Torneos", "Ligas", "Ruedas", "Patrocinadores", "Opciones",
    ]);
    expect(within(tabs).getByRole("link", { name: "Opciones" })).toHaveAttribute("aria-current", "page");
    expect(within(tabs).getByRole("link", { name: "Torneos" })).not.toHaveAttribute("aria-current");
  });

  it("una entrada sin pestañas (Hoy) no pinta ninguna", () => {
    render(<PageHeader title="Hoy" sections="auto" />);
    expect(screen.queryByRole("navigation", { name: /Secciones/ })).not.toBeInTheDocument();
  });
});
