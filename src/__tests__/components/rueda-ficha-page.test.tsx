/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * La ficha de una rueda (`/ruedas/:id`): una página propia con su cabecera
 * (estado y publicar, duplicar y eliminar), sus pestañas y los tres datos que la
 * alimentan (el torneo, la rueda y las inscripciones). Un torneo abierto por
 * esta ruta pasa a su ficha.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), id: "t1" }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ id: nav.id }),
  useRouter: () => ({ push: nav.push, replace: nav.replace }),
  usePathname: () => `/ruedas/${nav.id}`,
}));
vi.mock("@/components/admin/header", () => ({ Header: ({ title }: { title: string }) => <h1>{title}</h1> }));
vi.mock("@/lib/use-role", () => ({ useRole: () => ({ role: "admin", clubId: null }) }));
vi.mock("@/lib/use-club-access", () => ({ useClubAccess: () => ({ roles: null, can: () => true }) }));
vi.mock("@/lib/use-restore-tournament", () => ({ useRestoreTournament: () => ({ mutate: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
// Cada pestaña tiene sus propios tests: aquí, que la ficha las monta con lo que recibe
vi.mock("@/components/admin/rueda/rueda-inscritos", () => ({
  RuedaInscritos: ({ registrations, view, highlight }: any) => (
    <div>inscritos: {registrations.length} ({view.phase}){highlight?.length ? ` marcadas: ${highlight.join(",")}` : ""}</div>
  ),
}));
vi.mock("@/components/admin/rueda/rueda-rounds", () => ({
  RuedaRounds: ({ canEdit, canResults, onShowRegistrations }: any) => (
    <div>
      rondas: {canEdit ? "edita" : "no edita"} / {canResults ? "resultados" : "sin resultados"}
      <button onClick={() => onShowRegistrations(["r8", "r9"])}>ver-sueltos</button>
    </div>
  ),
}));
vi.mock("@/components/admin/rueda/rueda-standings", () => ({
  RuedaStandings: ({ view }: any) => <div>clasificacion: {view.phase}</div>,
}));
vi.mock("@/components/admin/rueda/rueda-phase-actions", () => ({
  RuedaPhaseActions: ({ canEdit, view, onShowRegistrations }: any) => (
    <div>
      acciones: {canEdit ? "con permiso" : "sin permiso"} ({view.phase})
      <button onClick={() => onShowRegistrations(["r1"])}>ver-desde-cabecera</button>
    </div>
  ),
}));
vi.mock("@/components/admin/rueda/rueda-courts", () => ({
  RuedaCourts: ({ editable }: any) => <div>pistas: {editable ? "editables" : "fijas"}</div>,
}));
vi.mock("@/components/admin/rueda/rueda-settings", () => ({
  RuedaSettings: ({ canEdit }: any) => <div>ajustes: {canEdit ? "con permiso" : "sin permiso"}</div>,
}));
vi.mock("@/components/admin/rueda/rueda-clone-dialog", () => ({ RuedaCloneDialog: () => <div>duplicar-dialogo</div> }));

vi.mock("@/lib/services/admin", () => ({
  adminService: {
    tournaments: { adminDetail: vi.fn(), publish: vi.fn(), delete: vi.fn() },
    rueda: { view: vi.fn() },
    registrations: { list: vi.fn() },
  },
  registrationsQK: { list: (id: string) => ["registrations", id] },
  ruedaViewQK: (id: string) => ["registrations", id, "rueda"],
}));

import RuedaFichaPage from "../../../app/(admin)/ruedas/[id]/page";
import { adminService } from "@/lib/services/admin";
import { toast } from "sonner";

const adminDetail = vi.mocked(adminService.tournaments.adminDetail);
const publish = vi.mocked(adminService.tournaments.publish);
const del = vi.mocked(adminService.tournaments.delete);
const getView = vi.mocked(adminService.rueda.view);
const listRegs = vi.mocked(adminService.registrations.list);

const tournament = (over: Record<string, unknown> = {}): any => ({
  id: "t1",
  name: "Pozo de los viernes",
  kind: "RUEDA",
  status: "OPEN",
  startDate: "2026-12-04T17:00:00.000Z",
  endDate: "2026-12-04T19:00:00.000Z",
  timezone: "Europe/Madrid",
  club: { id: "club-1", name: "Helike" },
  categories: [{ id: "k1", gender: "G", level: "4a", totalSpots: 16, occupiedCount: 6, price: 15 }],
  ...over,
});
const view = (over: Record<string, unknown> = {}): any => ({
  config: { format: "POZO", scoring: "GAMES_TO", scoringTarget: 6, allowDraw: false, ranking: "SCORE", roundsMode: "AUTO" },
  phase: "REGISTRATION", roundMinutes: 20, maxRounds: 6, courts: [], pairs: [], rounds: [], queue: [], standings: [],
  start: { canStart: false, blockers: [] },
  ...over,
});

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <RuedaFichaPage />
    </QueryClientProvider>,
  );
}

describe("Ficha de la rueda", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    nav.id = "t1";
    adminDetail.mockResolvedValue(tournament());
    getView.mockResolvedValue(view());
    listRegs.mockResolvedValue([{ id: "r1", status: "CONFIRMED" }, { id: "r2", status: "WAITLIST" }, { id: "r3", status: "PENDING" }] as any);
  });

  it("la cabecera: nombre, tipo, estado, cuándo, reglas y cifras (el precio, por jugador)", async () => {
    renderPage();
    expect(await screen.findByRole("heading", { name: "Pozo de los viernes", level: 2 })).toBeInTheDocument();
    expect(screen.getByText("RUEDA")).toBeInTheDocument();
    expect(screen.getByText("Abierto")).toBeInTheDocument();
    expect(screen.getByText("Viernes, 4 de diciembre · 18:00 – 20:00")).toBeInTheDocument();
    expect(screen.getByText(/Pozo · A 6 juegos · Rondas automáticas/)).toBeInTheDocument();
    expect(screen.getByText("6 de 16")).toBeInTheDocument();
    expect(screen.getByText("7,50 € por jugador")).toBeInTheDocument();
    expect(screen.getByText("Caben 6")).toBeInTheDocument();
  });

  it("las pestañas son las secciones de la rueda; empieza en los inscritos, con lo que ocupa plaza contado", async () => {
    renderPage();
    expect(await screen.findByText("inscritos: 3 (REGISTRATION)")).toBeInTheDocument();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Inscritos (2)", "Pistas", "Rondas", "Clasificación", "Ajustes"]);

    fireEvent.click(screen.getByRole("tab", { name: "Pistas" }));
    expect(screen.getByText("pistas: editables")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Rondas" }));
    expect(screen.getByText(/rondas: edita \/ resultados/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Clasificación" }));
    expect(screen.getByText("clasificacion: REGISTRATION")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Ajustes" }));
    expect(screen.getByText("ajustes: con permiso")).toBeInTheDocument();
  });

  it("sin elegir pestaña, abre en la que toca según la fase: antes de empezar, los inscritos; en juego, las rondas", async () => {
    getView.mockResolvedValue(view({ phase: "RUEDA" }));
    renderPage();
    expect(await screen.findByText(/rondas: edita/)).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Rondas" })).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByText(/^inscritos:/)).toBeNull();
    // Elegir una pestaña la mantiene, aunque la fase cambie
    fireEvent.click(screen.getByRole("tab", { name: /^Inscritos/ }));
    expect(screen.getByText(/^inscritos:/)).toBeInTheDocument();
  });

  it("la cabecera lleva las acciones de fase (empezar, terminar, reabrir), con el permiso y la vista", async () => {
    renderPage();
    expect(await screen.findByText("acciones: con permiso (REGISTRATION)")).toBeInTheDocument();
  });

  it("lo que impide empezar lleva a los inscritos con esas inscripciones marcadas, desde las rondas o desde la cabecera", async () => {
    getView.mockResolvedValue(view({ phase: "REGISTRATION" }));
    renderPage();
    fireEvent.click(await screen.findByRole("tab", { name: "Rondas" }));
    fireEvent.click(screen.getByRole("button", { name: "ver-sueltos" }));
    expect(screen.getByRole("tab", { name: /^Inscritos/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText(/marcadas: r8,r9/)).toBeInTheDocument();

    // Al cambiar de pestaña se quitan las marcas
    fireEvent.click(screen.getByRole("tab", { name: "Pistas" }));
    fireEvent.click(screen.getByRole("tab", { name: /^Inscritos/ }));
    expect(screen.queryByText(/marcadas:/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "ver-desde-cabecera" }));
    expect(screen.getByText(/marcadas: r1/)).toBeInTheDocument();
  });

  it("empezada la rueda, las pistas ya no se ordenan", async () => {
    getView.mockResolvedValue(view({ phase: "RUEDA" }));
    renderPage();
    fireEvent.click(await screen.findByRole("tab", { name: "Pistas" }));
    expect(screen.getByText("pistas: fijas")).toBeInTheDocument();
  });

  it("un borrador se publica con confirmación y repinta", async () => {
    adminDetail.mockResolvedValue(tournament({ status: "DRAFT" }));
    publish.mockResolvedValue({} as any);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Publicar" }));
    expect(publish).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Publicar" }));
    await waitFor(() => expect(publish).toHaveBeenCalledWith("t1"));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Rueda publicada: inscripciones abiertas"));
  });

  it("una rueda ya publicada no se vuelve a publicar", async () => {
    renderPage();
    await screen.findByRole("heading", { name: "Pozo de los viernes", level: 2 });
    expect(screen.queryByRole("button", { name: "Publicar" })).toBeNull();
  });

  it("duplicar abre el diálogo de la copia", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Duplicar la rueda" }));
    expect(screen.getByText("duplicar-dialogo")).toBeInTheDocument();
  });

  it("eliminar pide confirmar y vuelve al listado de ruedas", async () => {
    del.mockResolvedValue({});
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Eliminar la rueda" }));
    expect(del).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Eliminar" }));
    await waitFor(() => expect(del).toHaveBeenCalledWith("t1", undefined));
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/ruedas"));
  });

  it("con inscripciones o en curso, el back pide confirmar y se repite con «force»", async () => {
    del.mockRejectedValueOnce(new Error("La rueda tiene inscripciones. Confirma para eliminarla igualmente.")).mockResolvedValueOnce({});
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Eliminar la rueda" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Eliminar" }));
    const again = await screen.findByText(/Confirma para eliminarla igualmente/);
    expect(again).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Eliminar igualmente" }));
    await waitFor(() => expect(del).toHaveBeenLastCalledWith("t1", true));
  });

  it("un torneo abierto por esta ruta pasa a su ficha", async () => {
    adminDetail.mockResolvedValue(tournament({ kind: "TOURNAMENT" }));
    renderPage();
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/torneos/t1"));
    expect(getView).not.toHaveBeenCalled();
  });

  it("si la rueda no carga, se dice y se puede reintentar", async () => {
    getView.mockRejectedValueOnce(new Error("boom"));
    renderPage();
    expect(await screen.findByText("No se pudo cargar la rueda.")).toBeInTheDocument();
    getView.mockResolvedValue(view());
    fireEvent.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await screen.findByRole("heading", { name: "Pozo de los viernes", level: 2 })).toBeInTheDocument();
  });
});
