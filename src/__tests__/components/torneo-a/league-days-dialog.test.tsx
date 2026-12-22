/**
 * «Editar días de juego» de una liga en el diseño nuevo (R3 E4,
 * `LeagueDaysDialog` de torneo-a). Lo mismo que la ventana de hoy
 * (league-days-dialog.test.tsx, con todos sus casos): parte de los días
 * guardados, que son de la semana y no por fecha, valida las franjas y manda
 * el cuerpo semanal. Los días se eligen con casillas (`LeagueDaysFields`).
 * Además: las franjas «no puedo» de cada día con su nombre de la spec §5.8.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { toast } from "@/lib/toast";

const updateSchedule = vi.fn();
vi.mock("@/lib/services/admin", () => ({
  adminService: {
    tournaments: { updateSchedule: (...args: unknown[]) => updateSchedule(...args) },
  },
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { LeagueDaysDialog } from "@/components/admin/torneo-a/league-days-dialog";

// Lunes por la tarde (18:00-20:00) y jueves en dos franjas
const SAVED = [
  { weekday: 1, slots: ["18:00", "18:30", "19:00", "19:30"], maxUnavailableHours: 2 },
  { weekday: 4, slots: ["10:00", "10:30", "18:00", "18:30"], maxUnavailableHours: 2 },
];

const onClose = vi.fn();
const onSaved = vi.fn();
const renderDialog = (initialDays = SAVED) =>
  render(
    <div data-ui="a">
      <LeagueDaysDialog open onClose={onClose} tournamentId="l-1" initialDays={initialDays} onSaved={onSaved} />
    </div>,
  );

const save = () => screen.getByRole("button", { name: "Guardar días" });
const day = (name: string) => screen.getByRole("checkbox", { name });
/** «Inicio de la franja 1 del lunes» (la etiqueta, para lectores de pantalla). */
const blockField = (edge: "Inicio" | "Fin", weekday: string, n = 1) =>
  new RegExp(`^${edge} de(l| la) franja ${n} del ${weekday}$`);

describe("LeagueDaysDialog en A", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    updateSchedule.mockReset();
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("parte de los días guardados: los de la semana, con sus franjas", () => {
    renderDialog();
    expect(screen.getByRole("dialog", { name: "Días de juego de la liga" })).toBeInTheDocument();
    expect(day("Lunes")).toBeChecked();
    expect(day("Jueves")).toBeChecked();
    expect(day("Martes")).not.toBeChecked();
    expect(screen.getByLabelText(blockField("Inicio", "lunes"))).toHaveValue("18:00");
    expect(screen.getByLabelText(blockField("Fin", "lunes"))).toHaveValue("20:00");
    expect(screen.getAllByLabelText(/^Inicio de(l| la) franja \d del jueves$/)).toHaveLength(2);
  });

  it("guarda un día por día de la semana, sin fecha, y cierra", async () => {
    updateSchedule.mockResolvedValue([]);
    renderDialog();
    // Se añade el sábado y se quita el jueves
    fireEvent.click(day("Sábado"));
    fireEvent.click(day("Jueves"));
    fireEvent.click(save());

    await waitFor(() => expect(updateSchedule).toHaveBeenCalledTimes(1));
    const [id, payload] = updateSchedule.mock.calls[0];
    expect(id).toBe("l-1");
    expect(payload).toEqual([
      { weekday: 1, maxUnavailableSlots: 2, blocks: [{ start: "18:00", end: "20:00" }] },
      { weekday: 6, maxUnavailableSlots: 0, blocks: [{ start: "16:00", end: "21:00" }] },
    ]);
    expect(payload.every((d: { date?: string }) => !("date" in d))).toBe(true);
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(onClose).toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("Días de juego actualizados");
  });

  it("sin ningún día no se puede guardar", () => {
    renderDialog([SAVED[0]]);
    fireEvent.click(day("Lunes"));
    expect(screen.getByRole("alert")).toHaveTextContent("Elige al menos un día de juego.");
    expect(save()).toBeDisabled();
  });

  it("franjas que se solapan no se pueden guardar", () => {
    renderDialog();
    fireEvent.click(screen.getAllByRole("button", { name: "Añadir franja" })[0]);
    // Lunes: 18:00-20:00 + la nueva (09:00-14:00 libre); se la solapa con la de la tarde
    fireEvent.change(screen.getByLabelText(blockField("Inicio", "lunes", 2)), { target: { value: "19:00" } });
    fireEvent.change(screen.getByLabelText(blockField("Fin", "lunes", 2)), { target: { value: "21:00" } });
    expect(screen.getByRole("alert")).toHaveTextContent("El lunes tiene franjas que se solapan.");
    expect(save()).toBeDisabled();
    expect(updateSchedule).not.toHaveBeenCalled();
  });

  it("si el back lo rechaza, se ve su mensaje y no se cierra", async () => {
    updateSchedule.mockRejectedValue(new Error("La liga ya ha empezado"));
    renderDialog();
    fireEvent.click(save());
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("La liga ya ha empezado"));
    expect(onClose).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("ignora los días sin día de la semana (de un torneo)", () => {
    renderDialog([{ weekday: null, slots: ["10:00"], maxUnavailableHours: 1 } as never, SAVED[0]]);
    expect(screen.getAllByLabelText(/^Inicio de(l| la) franja \d del /)).toHaveLength(1);
  });

  it("las franjas «no puedo» de cada día, con el nombre de la spec y sin «bloqueables»", () => {
    renderDialog();
    expect(screen.getByLabelText('Franjas "no puedo" por pareja (lunes)')).toHaveValue(2);
    expect(screen.queryByText(/bloqueables|no disponibles/i)).toBeNull();
  });
});
