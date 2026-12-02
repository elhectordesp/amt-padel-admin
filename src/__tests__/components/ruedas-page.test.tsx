/**
 * Listado de ruedas (`/ruedas`): es el de torneos con kind=RUEDA. Cada pantalla
 * pide lo suyo (el back, sin tipo, solo devuelve torneos): las ruedas no salen
 * en el listado de torneos ni en el de ligas, y sus enlaces cuelgan de /ruedas.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const nav = vi.hoisted(() => ({ pathname: "/ruedas", push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: vi.fn() }),
  usePathname: () => nav.pathname,
}));
vi.mock("@/lib/use-role", () => ({ useRole: () => ({ role: "admin", clubId: null }) }));
vi.mock("@/components/admin/header", () => ({ Header: ({ title }: { title: string }) => <h1>{title}</h1> }));
vi.mock("@/components/admin/deleted-tournaments", () => ({ DeletedTournaments: () => <p>papelera</p> }));

const base = {
  tier: "BRONZE",
  status: "DRAFT",
  club: { id: "c1", name: "Club Madrid", city: "Madrid" },
  timezone: "Europe/Madrid",
  startDate: "2099-12-01T00:00:00.000Z",
  endDate: "2100-03-01T00:00:00.000Z",
  categories: [],
};
const list = vi.fn(async () => [{ ...base, id: "t1", name: "Open de primavera", kind: "TOURNAMENT" }]);
const listLeagues = vi.fn(async () => [{ ...base, id: "l1", name: "Liga de invierno", kind: "LEAGUE" }]);
const listRuedas = vi.fn(async () => [
  {
    ...base,
    id: "r1",
    name: "Pozo de los viernes",
    kind: "RUEDA",
    // 18:00 a 20:00 en Madrid (invierno)
    startDate: "2026-12-04T17:00:00.000Z",
    endDate: "2026-12-04T19:00:00.000Z",
    categories: [{ id: "k1", gender: "G", level: "4a", totalSpots: 16, occupiedCount: 6, confirmedCount: 6, waitlistCount: 0 }],
  },
]);
const duplicate = vi.fn(async () => ({ id: "r2", kind: "RUEDA" }));
vi.mock("@/lib/services/admin", () => ({
  adminService: {
    tournaments: {
      list: () => list(),
      listLeagues: () => listLeagues(),
      listRuedas: () => listRuedas(),
      duplicate: (...args: unknown[]) => (duplicate as (...a: unknown[]) => unknown)(...args),
    },
  },
}));

import TorneosPage from "../../../app/(admin)/torneos/page";
import RuedasPage from "../../../app/(admin)/ruedas/page";

function renderPage(Page: () => React.ReactElement = TorneosPage) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <Page />
    </QueryClientProvider>,
  );
}

describe("Listado de ruedas", () => {
  beforeEach(() => vi.clearAllMocks());

  it("/ruedas es el listado de torneos: lista solo las ruedas, con su botón y sus enlaces en /ruedas", async () => {
    nav.pathname = "/ruedas";
    renderPage(RuedasPage);
    expect((await screen.findAllByText("Pozo de los viernes")).length).toBeGreaterThan(0);
    expect(listRuedas).toHaveBeenCalledTimes(1);
    expect(list).not.toHaveBeenCalled();
    expect(listLeagues).not.toHaveBeenCalled();
    expect(screen.getByText("Ruedas")).toBeInTheDocument();
    // El alta de una rueda es femenina: /ruedas/nueva, no /ruedas/nuevo
    expect(screen.getAllByRole("link", { name: /Nueva rueda/ })[0]).toHaveAttribute("href", "/ruedas/nueva");
    expect(screen.getAllByRole("link", { name: /Ver/ })[0]).toHaveAttribute("href", "/ruedas/r1");
    // Sin la papelera de torneos y sin el nivel del circuito (una rueda no puntúa)
    expect(screen.queryByText("papelera")).toBeNull();
    expect(screen.queryByText("OPEN")).toBeNull();
    // Y no se cuentan en parejas: las plazas de una rueda son jugadores
    expect(screen.getAllByText(/6\/16 jugadores/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/parejas/)).toBeNull();
  });

  it("los estados de una rueda, en femenino: sin la pestaña «Sorteo», con Empezadas y Terminadas, y la etiqueta de cada fila", async () => {
    nav.pathname = "/ruedas";
    const [row] = await listRuedas();
    listRuedas.mockResolvedValueOnce([{ ...row, status: "SCHEDULED" }]);
    renderPage(RuedasPage);
    expect((await screen.findAllByText("Empezada")).length).toBeGreaterThan(0);

    for (const name of ["Todas (1)", "Borrador (0)", "Abiertas (0)", "Empezadas (1)", "En juego (0)", "Terminadas (0)", "Canceladas (0)"]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
    expect(screen.queryByRole("button", { name: /Sorteo/ })).toBeNull();
    expect(screen.queryByRole("option", { name: /Sorteo/ })).toBeNull();
    expect(screen.queryByText(/Programado|En curso|Finalizad/)).toBeNull();
    // Filtrar por «Empezadas» deja la rueda; por «Terminadas», ninguna
    fireEvent.click(screen.getByRole("button", { name: "Terminadas (0)" }));
    expect(screen.queryByText("Empezada")).toBeNull();
  });

  it("la fecha de una rueda es un solo día y no hay columna de categorías", async () => {
    nav.pathname = "/ruedas";
    renderPage(RuedasPage);
    expect((await screen.findAllByText("4 dic 2026")).length).toBeGreaterThan(0);
    expect(screen.queryByText(/4 dic – 4 dic/)).toBeNull();
    expect(screen.queryByText("Categorías")).toBeNull();
    expect(screen.getByText("Inscritos")).toBeInTheDocument();
  });

  it("buscar rueda, no torneo", async () => {
    nav.pathname = "/ruedas";
    renderPage();
    await screen.findAllByText("Pozo de los viernes");
    expect(screen.getByPlaceholderText("Buscar rueda o sede...")).toBeInTheDocument();
  });

  it("/torneos no pide ni enseña las ruedas", async () => {
    nav.pathname = "/torneos";
    renderPage();
    expect((await screen.findAllByText("Open de primavera")).length).toBeGreaterThan(0);
    expect(list).toHaveBeenCalledTimes(1);
    expect(listRuedas).not.toHaveBeenCalled();
    expect(screen.queryByText("Pozo de los viernes")).toBeNull();
    expect(screen.getAllByRole("link", { name: /Nuevo torneo/ })[0]).toHaveAttribute("href", "/torneos/nuevo");
    expect(screen.getByText("papelera")).toBeInTheDocument();
    // Un torneo conserva el nivel del circuito
    expect(screen.getAllByText("OPEN").length).toBeGreaterThan(0);
    // Y sus estados y su columna de categorías, los de siempre
    expect(screen.getByRole("button", { name: "Sorteo (0)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Abiertos (0)" })).toBeInTheDocument();
    expect(screen.getAllByText("Borrador").length).toBeGreaterThan(0);
    expect(screen.getByText("Categorías")).toBeInTheDocument();
  });

  it("/ligas no pide ni enseña las ruedas", async () => {
    nav.pathname = "/ligas";
    renderPage();
    expect((await screen.findAllByText("Liga de invierno")).length).toBeGreaterThan(0);
    expect(listLeagues).toHaveBeenCalledTimes(1);
    expect(listRuedas).not.toHaveBeenCalled();
    expect(screen.queryByText("Pozo de los viernes")).toBeNull();
    expect(screen.getAllByRole("link", { name: /Nueva liga/ })[0]).toHaveAttribute("href", "/ligas/nuevo");
  });

  // Una sola regla para duplicar una rueda: la de su ficha (RuedaCloneDialog), con el día obligatorio
  it("duplicar una rueda desde el listado abre el diálogo de la rueda: cambia el día y conserva su hora de inicio y de fin", async () => {
    nav.pathname = "/ruedas";
    renderPage();
    await screen.findAllByText("Pozo de los viernes");
    fireEvent.click(screen.getAllByTitle("Clonar rueda")[0]);

    expect(await screen.findByRole("heading", { name: "Duplicar la rueda" })).toBeInTheDocument();
    // Un solo día: no hay fecha de fin
    expect(screen.getByLabelText("Día de la nueva rueda")).toBeInTheDocument();
    expect(screen.queryByText("Fecha fin")).toBeNull();
    const dates = document.querySelectorAll<HTMLInputElement>('input[type="date"]');
    expect(dates).toHaveLength(1);
    fireEvent.change(dates[0], { target: { value: "2026-12-11" } });
    fireEvent.click(screen.getByRole("button", { name: "Duplicar" }));

    await waitFor(() => expect(duplicate).toHaveBeenCalledTimes(1));
    expect(duplicate).toHaveBeenCalledWith("r1", {
      name: "Pozo de los viernes (Copia)",
      startDate: "2026-12-11T17:00:00.000Z",
      endDate: "2026-12-11T19:00:00.000Z",
    });
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/ruedas/r2"));
  });

  it("sin el día no se duplica una rueda: el botón queda apagado (no se manda sin fechas para que el back la pase un año)", async () => {
    nav.pathname = "/ruedas";
    renderPage();
    await screen.findAllByText("Pozo de los viernes");
    fireEvent.click(screen.getAllByTitle("Clonar rueda")[0]);
    await screen.findByRole("heading", { name: "Duplicar la rueda" });
    const submit = screen.getByRole("button", { name: "Duplicar" });
    expect(submit).toBeDisabled();
    fireEvent.click(submit);
    fireEvent.submit(submit.closest("form")!);
    expect(duplicate).not.toHaveBeenCalled();
  });

  it("clonar un torneo sigue pidiendo fecha de inicio y de fin", async () => {
    nav.pathname = "/torneos";
    renderPage();
    await screen.findAllByText("Open de primavera");
    fireEvent.click(screen.getAllByTitle("Clonar torneo")[0]);
    await screen.findByText("Clonar torneo", { selector: "h2" });
    expect(screen.getByText("Fecha inicio")).toBeInTheDocument();
    expect(screen.getByText("Fecha fin")).toBeInTheDocument();
    expect(document.querySelectorAll('input[type="date"]')).toHaveLength(2);
    // Y sigue sin ser el de una rueda
    expect(screen.queryByRole("heading", { name: "Duplicar la rueda" })).toBeNull();
  });

  it("clonar una liga sigue con las fechas de siempre", async () => {
    nav.pathname = "/ligas";
    renderPage();
    await screen.findAllByText("Liga de invierno");
    fireEvent.click(screen.getAllByTitle("Clonar liga")[0]);
    await screen.findByText("Clonar liga", { selector: "h2" });
    expect(screen.getByText("Fecha inicio")).toBeInTheDocument();
    expect(screen.getByText("Fecha fin")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clonar" }));
    await waitFor(() => expect(duplicate).toHaveBeenCalledTimes(1));
    expect(duplicate).toHaveBeenCalledWith("l1", { name: "Liga de invierno (Copia)", startDate: undefined, endDate: undefined });
  });
});
