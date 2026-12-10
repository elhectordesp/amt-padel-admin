/**
 * Torneos eliminados con «Restaurar» (D12): se cargan al abrir la sección y
 * restaurar llama al back y refresca los listados de torneos. Si al
 * restaurarlo alguna inscripción ya no encaja por género (genderConflicts),
 * lo avisa con qué hacer (D2).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast: toastMock }));
const tournamentsMock = vi.hoisted(() => ({ deleted: vi.fn(), restore: vi.fn() }));
vi.mock("@/lib/services/admin", () => ({ adminService: { tournaments: tournamentsMock } }));

import { DeletedTournaments } from "../../../components/admin/deleted-tournaments";

describe("DeletedTournaments", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tournamentsMock.deleted.mockResolvedValue([
      {
        id: "t-9",
        name: "Open de primavera",
        status: "OPEN",
        startDate: "2026-04-10T00:00:00.000Z",
        endDate: "2026-04-12T00:00:00.000Z",
        deletedAt: "2026-10-27T09:30:00.000Z",
        club: { id: "club-1", name: "Club Norte" },
      },
    ]);
    tournamentsMock.restore.mockResolvedValue({ success: true, genderConflicts: [] });
  });

  function openSection() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidate = vi.spyOn(qc, "invalidateQueries");
    const { container } = render(
      <QueryClientProvider client={qc}>
        <DeletedTournaments />
      </QueryClientProvider>,
    );
    expect(tournamentsMock.deleted).not.toHaveBeenCalled();

    const details = container.querySelector("details")!;
    details.open = true;
    fireEvent(details, new Event("toggle"));
    return { invalidate };
  }

  it("una liga y una rueda llevan su etiqueta; un torneo, ninguna", async () => {
    const row = { status: "OPEN", startDate: "2026-04-10T00:00:00.000Z", endDate: "2026-04-12T00:00:00.000Z", deletedAt: "2026-10-27T09:30:00.000Z", club: { id: "club-1", name: "Club Norte" } };
    tournamentsMock.deleted.mockResolvedValue([
      { ...row, id: "t-1", name: "Open de primavera", kind: "TOURNAMENT" },
      { ...row, id: "l-1", name: "Liga de invierno", kind: "LEAGUE" },
      { ...row, id: "r-1", name: "Pozo de los viernes", kind: "RUEDA" },
    ]);
    openSection();

    const item = async (name: string) => (await screen.findByText(name)).closest("li")!;
    expect(within(await item("Pozo de los viernes")).getByText("Rueda")).toBeInTheDocument();
    expect(within(await item("Liga de invierno")).getByText("Liga")).toBeInTheDocument();
    expect(within(await item("Open de primavera")).queryByText(/^(Liga|Rueda)$/)).toBeNull();
  });

  it("el estado de una rueda va en femenino y con sus palabras; el de un torneo, el de siempre", async () => {
    const row = { startDate: "2026-04-10T00:00:00.000Z", endDate: "2026-04-12T00:00:00.000Z", deletedAt: "2026-10-27T09:30:00.000Z", club: { id: "club-1", name: "Club Norte" } };
    tournamentsMock.deleted.mockResolvedValue([
      { ...row, id: "t-1", name: "Open de primavera", kind: "TOURNAMENT", status: "ONGOING" },
      { ...row, id: "r-1", name: "Pozo de los viernes", kind: "RUEDA", status: "ONGOING" },
    ]);
    openSection();

    expect(await screen.findByText(/Club Norte · .* · En juego$/)).toBeInTheDocument();
    expect(screen.getByText(/Club Norte · .* · En curso$/)).toBeInTheDocument();
  });

  it("las fechas de una rueda son un solo día, en su zona; las de un torneo, el rango", async () => {
    const row = { status: "OPEN", deletedAt: "2026-10-27T09:30:00.000Z", club: { id: "club-1", name: "Club Norte" } };
    tournamentsMock.deleted.mockResolvedValue([
      { ...row, id: "t-1", name: "Open de primavera", kind: "TOURNAMENT", startDate: "2026-04-10T00:00:00.000Z", endDate: "2026-04-12T00:00:00.000Z" },
      { ...row, id: "r-1", name: "Pozo de los viernes", kind: "RUEDA", startDate: "2026-12-04T17:00:00.000Z", endDate: "2026-12-04T20:00:00.000Z" },
    ]);
    openSection();

    expect(await screen.findByText(/^Club Norte · 4 dic 2026 · Abierta$/)).toBeInTheDocument();
    expect(screen.getByText(/^Club Norte · 10 abr – 12 abr 2026 · Abierto$/)).toBeInTheDocument();
  });

  it("no pide nada hasta abrirla; abierta, lista los borrados y restaura", async () => {
    const { invalidate } = openSection();

    expect(await screen.findByText("Open de primavera")).toBeInTheDocument();
    expect(screen.getByText(/Club Norte · 10 abr – 12 abr 2026 · Abierto/)).toBeInTheDocument();
    // El instante del borrado, en hora de España (ya en invierno: 09:30Z son las 10:30)
    expect(screen.getByText(/Eliminado el 27 oct 2026, 10:30/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Restaurar/ }));
    await waitFor(() => expect(tournamentsMock.restore).toHaveBeenCalledWith("t-9"));
    await waitFor(() => expect(toastMock.success).toHaveBeenCalledWith("Torneo restaurado"));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["tournaments"] });
    // Todo encaja: ningún aviso más
    expect(toastMock.warning).not.toHaveBeenCalled();
  });

  it("si al restaurarlo alguna inscripción ya no encaja por género, lo avisa con qué hacer, hasta que se cierra", async () => {
    const conflict = (registrationId: string, categoryLabel: string, invitation: boolean) => ({
      registrationId, tournamentId: "t-9", tournamentName: "Open de primavera", categoryLabel, invitation,
    });
    tournamentsMock.restore.mockResolvedValue({
      success: true,
      genderConflicts: [
        conflict("r-1", "3ª Femenina", false),
        conflict("r-2", "3ª Femenina", false),
        conflict("r-3", "2ª Mixta", true),
      ],
    });
    openSection();

    fireEvent.click(await screen.findByRole("button", { name: /Restaurar/ }));
    await waitFor(() => expect(toastMock.warning).toHaveBeenCalledTimes(1));
    expect(toastMock.success).toHaveBeenCalledWith("Torneo restaurado");
    const [title, options] = toastMock.warning.mock.calls[0];
    expect(title).toBe("En «Open de primavera» 3 inscripciones ya no encajan por género:");
    expect(options).toMatchObject({ duration: Infinity, closeButton: true });
    render(<div data-testid="aviso">{options.description}</div>);
    const aviso = within(screen.getByTestId("aviso"));
    expect(aviso.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "3ª Femenina (2 inscripciones)",
      "2ª Mixta (invitación pendiente: ya no se podrá aceptar)",
    ]);
    expect(aviso.getByText("Muévelas a otra categoría o cámbiales la pareja en las inscripciones del torneo.")).toBeInTheDocument();
  });

  it("sin borrados, lo dice", async () => {
    tournamentsMock.deleted.mockResolvedValue([]);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={qc}>
        <DeletedTournaments />
      </QueryClientProvider>,
    );
    const details = container.querySelector("details")!;
    details.open = true;
    fireEvent(details, new Event("toggle"));
    expect(await screen.findByText("No hay torneos eliminados.")).toBeInTheDocument();
  });
});
