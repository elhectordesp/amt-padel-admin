/**
 * Duplicar un torneo, una liga o una rueda en A (R3 E4):
 * - torneo y liga: nombre y fechas opcionales; sin fechas, se manda sin ellas
 *   (el back las pasa un año) y se avisa;
 * - «fin ≥ inicio» se valida antes de enviar, con el texto del 400 del back
 *   (TOURNAMENT_END_BEFORE_START), también contando el inicio que pone el back
 *   cuando solo se escribe el fin; el 400 que llegara se enseña junto al campo;
 * - rueda: el día es obligatorio, se conservan la hora de inicio y de fin, y si
 *   algo ya ocupa las pistas ese día (409) se enseña qué es, sin cerrar;
 * - al terminar: aviso, listas al día y, sin `onDone`, se abre la copia.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: nav.push }) }));
vi.mock("@/lib/toast", () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }));
vi.mock("@/lib/services/admin", () => ({
  adminService: {
    tournaments: { duplicate: vi.fn() },
    courts:      { list: vi.fn() },
  },
}));

import { DuplicateDialog } from "@/components/admin/torneo-a/duplicate-dialog";
import { adminService } from "@/lib/services/admin";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";
import { TOURNAMENT_END_BEFORE_START_MESSAGE } from "@/lib/utils/tournament-duplicate";
import type { Court, Tournament } from "@/types";

const duplicate = vi.mocked(adminService.tournaments.duplicate);
const courtsList = vi.mocked(adminService.courts.list);

const tournament = (patch: Partial<Tournament> = {}): Tournament =>
  ({
    id: "t1",
    name: "Open de primavera",
    kind: "TOURNAMENT",
    startDate: "2026-12-04T09:00:00.000Z",
    endDate: "2026-12-06T20:00:00.000Z",
    timezone: "Europe/Madrid",
    status: "OPEN",
    categories: [],
    club: { id: "club-1", name: "Helike" },
    ...patch,
  }) as Tournament;

const court = (id: string, name: string, order: number): Court => ({
  id, clubId: "club-1", name, isIndoor: false, isCentral: false, order, active: true,
});

// 18:00 a 20:00 en Madrid (invierno)
const RUEDA = tournament({
  id: "r1",
  name: "Pozo de los viernes",
  kind: "RUEDA",
  startDate: "2026-12-04T17:00:00.000Z",
  endDate: "2026-12-04T19:00:00.000Z",
});

function stubDesktop() {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

function renderDialog(original: Tournament = tournament(), { onDone }: { onDone?: (copy: Tournament) => void } = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const onClose = vi.fn();
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={qc}>
      <div data-ui="a">
        <DuplicateDialog tournament={original} onClose={onClose} onDone={onDone} />
      </div>
    </QueryClientProvider>,
  );
  return { user, onClose, invalidate };
}

const startInput = () => screen.getByLabelText("Fecha de inicio (opcional)");
const endInput = () => screen.getByLabelText("Fecha de fin (opcional)");
const setDate = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } });
const submit = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("button", { name: "Duplicar" }));

beforeEach(() => {
  vi.clearAllMocks();
  stubDesktop();
  duplicate.mockResolvedValue(tournament({ id: "t2", kind: "TOURNAMENT" }));
  courtsList.mockResolvedValue([court("c1", "Central", 1), court("c2", "Lateral", 2)]);
});

describe("DuplicateDialog — torneo y liga", () => {
  it("dice qué se copia y avisa de que sin fechas se desplaza un año", () => {
    renderDialog();
    expect(screen.getByRole("heading", { name: "Duplicar el torneo" })).toBeInTheDocument();
    expect(screen.getByText("Open de primavera", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByText(/sin inscripciones/)).toBeInTheDocument();
    expect(screen.getByText("Si no indicas fechas, se desplaza un año.")).toBeInTheDocument();
    expect(screen.getByLabelText("Nombre del nuevo torneo")).toHaveValue("Open de primavera (Copia)");
  });

  it("sin fechas, manda solo el nombre: avisa, refresca las listas, cierra y abre la copia", async () => {
    const { user, onClose, invalidate } = renderDialog();
    await submit(user);

    await waitFor(() => expect(duplicate).toHaveBeenCalledTimes(1));
    expect(duplicate).toHaveBeenCalledWith("t1", { name: "Open de primavera (Copia)", startDate: undefined, endDate: undefined });
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/torneos/t2"));
    expect(toast.success).toHaveBeenCalledWith("Torneo duplicado");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["tournaments"] });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("con `onDone`, entrega la copia y no navega: quien lo usa decide a dónde ir", async () => {
    const onDone = vi.fn();
    const { user, onClose } = renderDialog(tournament(), { onDone });
    await submit(user);

    await waitFor(() => expect(onDone).toHaveBeenCalledWith(tournament({ id: "t2", kind: "TOURNAMENT" })));
    expect(nav.push).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("una liga: su título, su aviso y su ficha", async () => {
    duplicate.mockResolvedValue(tournament({ id: "l2", kind: "LEAGUE" }));
    const { user } = renderDialog(tournament({ id: "l1", name: "Liga de invierno", kind: "LEAGUE" }));
    expect(screen.getByRole("heading", { name: "Duplicar la liga" })).toBeInTheDocument();
    expect(screen.getByLabelText("Nombre de la nueva liga")).toHaveValue("Liga de invierno (Copia)");
    await submit(user);

    await waitFor(() => expect(duplicate).toHaveBeenCalledWith("l1", { name: "Liga de invierno (Copia)", startDate: undefined, endDate: undefined }));
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/ligas/l2"));
    expect(toast.success).toHaveBeenCalledWith("Liga duplicada");
  });

  it("con inicio y fin, los manda tal cual; un torneo de un día (fin = inicio) vale", async () => {
    const { user } = renderDialog();
    setDate(startInput(), "2027-03-05");
    setDate(endInput(), "2027-03-05");
    await submit(user);

    await waitFor(() => expect(duplicate).toHaveBeenCalledTimes(1));
    expect(duplicate).toHaveBeenCalledWith("t1", {
      name: "Open de primavera (Copia)",
      startDate: "2027-03-05",
      endDate: "2027-03-05",
    });
  });

  it("un nombre en blanco no se manda: el back pone el suyo", async () => {
    const { user } = renderDialog();
    await user.clear(screen.getByLabelText("Nombre del nuevo torneo"));
    await submit(user);

    await waitFor(() => expect(duplicate).toHaveBeenCalledTimes(1));
    expect(duplicate).toHaveBeenCalledWith("t1", { name: undefined, startDate: undefined, endDate: undefined });
  });

  it("fin antes que inicio: lo dice junto al fin, con el texto del back, y no envía nada", async () => {
    const { user, onClose } = renderDialog();
    setDate(startInput(), "2027-03-10");
    setDate(endInput(), "2027-03-05");
    await submit(user);

    expect(await screen.findByText(TOURNAMENT_END_BEFORE_START_MESSAGE)).toBeInTheDocument();
    expect(endInput()).toHaveAttribute("aria-invalid", "true");
    expect(duplicate).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("al corregir la fecha, se envía", async () => {
    const { user } = renderDialog();
    setDate(startInput(), "2027-03-10");
    setDate(endInput(), "2027-03-05");
    await submit(user);
    await screen.findByText(TOURNAMENT_END_BEFORE_START_MESSAGE);

    setDate(endInput(), "2027-03-12");
    await waitFor(() => expect(screen.queryByText(TOURNAMENT_END_BEFORE_START_MESSAGE)).toBeNull());
    await submit(user);
    await waitFor(() => expect(duplicate).toHaveBeenCalledTimes(1));
  });

  it("solo el fin: cuenta con el inicio que le pondría el back (el del original, un año después)", async () => {
    // Original: 4-12-2026, la copia empezaría el 4-12-2027
    const { user } = renderDialog();
    setDate(endInput(), "2027-01-10");
    expect(screen.getByText("Sin inicio, la copia empieza el 4 de diciembre de 2027.")).toBeInTheDocument();
    await submit(user);

    expect(await screen.findByText(TOURNAMENT_END_BEFORE_START_MESSAGE)).toBeInTheDocument();
    expect(duplicate).not.toHaveBeenCalled();

    setDate(endInput(), "2027-12-06");
    await submit(user);
    await waitFor(() => expect(duplicate).toHaveBeenCalledWith("t1", {
      name: "Open de primavera (Copia)",
      startDate: undefined,
      endDate: "2027-12-06",
    }));
  });

  it("si el back devuelve el 400 de fechas, lo enseña junto al fin y no cierra", async () => {
    duplicate.mockRejectedValue(new ApiError(TOURNAMENT_END_BEFORE_START_MESSAGE, 400, "TOURNAMENT_END_BEFORE_START"));
    const { user, onClose } = renderDialog();
    // Solo el inicio: el fin que calcula el back (el del original desplazado lo mismo) queda antes
    setDate(startInput(), "2020-01-01");
    await submit(user);

    expect(await screen.findByText(TOURNAMENT_END_BEFORE_START_MESSAGE)).toBeInTheDocument();
    expect(endInput()).toHaveAccessibleDescription(TOURNAMENT_END_BEFORE_START_MESSAGE);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("otro error: su mensaje en un aviso, sin cerrar ni avisar de éxito", async () => {
    duplicate.mockRejectedValue(new ApiError("Solo el administrador puede duplicar", 403, "FORBIDDEN"));
    const { user, onClose } = renderDialog();
    await submit(user);

    expect(await screen.findByRole("alert")).toHaveTextContent("Solo el administrador puede duplicar");
    expect(onClose).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("Cancelar cierra sin duplicar", async () => {
    const { user, onClose } = renderDialog();
    await user.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(duplicate).not.toHaveBeenCalled();
  });
});

describe("DuplicateDialog — rueda", () => {
  it("un solo día, sin fecha de fin, y dice qué se copia", () => {
    renderDialog(RUEDA);
    expect(screen.getByRole("heading", { name: "Duplicar la rueda" })).toBeInTheDocument();
    expect(screen.getByLabelText("Día de la nueva rueda")).toBeInTheDocument();
    expect(document.querySelectorAll('input[type="date"]')).toHaveLength(1);
    expect(screen.queryByLabelText("Fecha de fin (opcional)")).toBeNull();
    expect(screen.getByText(/la hora de inicio y de fin de la original/)).toBeInTheDocument();
    expect(screen.queryByText("Si no indicas fechas, se desplaza un año.")).toBeNull();
  });

  it("sin el día no se envía: se pide junto al campo (no se manda sin fechas para que el back no la pase un año)", async () => {
    const { user } = renderDialog(RUEDA);
    await submit(user);

    expect(await screen.findByText("Elige el día de la nueva rueda.")).toBeInTheDocument();
    expect(duplicate).not.toHaveBeenCalled();
  });

  it("con el día, la copia conserva la hora de inicio y de fin de la original y abre la rueda nueva", async () => {
    duplicate.mockResolvedValue(tournament({ id: "r2", kind: "RUEDA" }));
    const { user } = renderDialog(RUEDA);
    setDate(screen.getByLabelText("Día de la nueva rueda"), "2026-12-11");
    await submit(user);

    await waitFor(() => expect(duplicate).toHaveBeenCalledTimes(1));
    expect(duplicate).toHaveBeenCalledWith("r1", {
      name: "Pozo de los viernes (Copia)",
      startDate: "2026-12-11T17:00:00.000Z",
      endDate: "2026-12-11T19:00:00.000Z",
    });
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/ruedas/r2"));
    expect(toast.success).toHaveBeenCalledWith("Rueda duplicada");
  });

  it("si algo ya ocupa las pistas ese día (409), enseña qué es con la pista por su nombre y el enlace a ese día, sin cerrar", async () => {
    const message = "En el horario de la rueda hay pistas ya ocupadas (1 reserva). La rueda no anula nada: cambia la hora o las pistas de la rueda, o libera esas pistas";
    duplicate.mockRejectedValue(new ApiError(message, 409, "COURT_BLOCK_HAS_CONFLICTS", {
      bookings: [{ id: "b1", shortCode: "AB12", courtId: "c2", startsAt: "2026-12-11T17:30:00.000Z", endsAt: "2026-12-11T19:00:00.000Z" }],
      blocks: [], matches: [],
    }));
    const { user, onClose } = renderDialog(RUEDA);
    setDate(screen.getByLabelText("Día de la nueva rueda"), "2026-12-11");
    await submit(user);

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
    const { user } = renderDialog(RUEDA);
    setDate(screen.getByLabelText("Día de la nueva rueda"), "2026-12-11");
    await submit(user);

    expect(await screen.findByRole("alert")).toHaveTextContent("Una rueda se juega en un solo día");
    expect(screen.queryByRole("list", { name: "Lo que ocupa las pistas de la rueda" })).toBeNull();
    expect(courtsList).not.toHaveBeenCalled();
  });
});
