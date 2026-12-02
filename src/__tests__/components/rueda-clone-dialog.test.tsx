/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Duplicar una rueda a otro día: si algo ya ocupa sus pistas ese día (409
 * COURT_BLOCK_HAS_CONFLICTS), el diálogo enseña qué es y en qué pista, sin
 * cerrarse; cualquier otro error, solo su mensaje.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: nav.push }) }));
vi.mock("@/lib/services/admin", () => ({
  adminService: {
    tournaments: { duplicate: vi.fn() },
    courts:      { list: vi.fn() },
  },
}));

import { RuedaCloneDialog } from "../../../components/admin/rueda/rueda-clone-dialog";
import { adminService } from "@/lib/services/admin";
import { ApiError } from "@/lib/api";

const duplicate = vi.mocked(adminService.tournaments.duplicate);
const courtsList = vi.mocked(adminService.courts.list);

// 18:00 a 20:00 en Madrid (invierno)
const TOURNAMENT: any = {
  id: "t1",
  name: "Pozo de los viernes",
  startDate: "2026-12-04T17:00:00.000Z",
  endDate: "2026-12-04T19:00:00.000Z",
  timezone: "Europe/Madrid",
  club: { id: "club-1", name: "Helike" },
};

function renderDialog(onClose = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <RuedaCloneDialog tournament={TOURNAMENT} onClose={onClose} />
    </QueryClientProvider>,
  );
  fireEvent.change(screen.getByLabelText("Día de la nueva rueda"), { target: { value: "2026-12-11" } });
  fireEvent.click(screen.getByRole("button", { name: "Duplicar" }));
  return { onClose };
}

describe("RuedaCloneDialog — pistas ocupadas ese día", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    courtsList.mockResolvedValue([{ id: "c1", name: "Central" }, { id: "c2", name: "Lateral" }] as any);
  });

  it("enseña lo que ocupa las pistas, con la pista por su nombre, la hora del club y el enlace a ese día, sin cerrar", async () => {
    const message = "En el horario de la rueda hay pistas ya ocupadas (1 reserva). La rueda no anula nada: cambia la hora o las pistas de la rueda, o libera esas pistas";
    duplicate.mockRejectedValue(new ApiError(message, 409, "COURT_BLOCK_HAS_CONFLICTS", {
      bookings: [{ id: "b1", shortCode: "AB12", courtId: "c2", startsAt: "2026-12-11T17:30:00.000Z", endsAt: "2026-12-11T19:00:00.000Z" }],
      blocks: [], matches: [],
    }));
    const { onClose } = renderDialog();

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    const list = within(await screen.findByRole("list", { name: "Lo que ocupa las pistas de la rueda" }));
    await waitFor(() => expect(list.getByRole("listitem")).toHaveTextContent(/Lateral · .*11 dic.* · 18:30–20:00/));
    expect(list.getByRole("listitem")).toHaveTextContent("Reserva AB12");
    expect(list.getByRole("link")).toHaveAttribute("href", "/mi-club/reservas/calendario?fecha=2026-12-11");
    expect(courtsList).toHaveBeenCalledWith("club-1");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("otro error: solo su mensaje, sin lista y sin pedir las pistas", async () => {
    duplicate.mockRejectedValue(new ApiError("Una rueda se juega en un solo día", 400, "RUEDA_CONFIG_INVALID"));
    renderDialog();

    expect(await screen.findByRole("alert")).toHaveTextContent("Una rueda se juega en un solo día");
    expect(screen.queryByRole("list", { name: "Lo que ocupa las pistas de la rueda" })).toBeNull();
    expect(courtsList).not.toHaveBeenCalled();
  });
});
