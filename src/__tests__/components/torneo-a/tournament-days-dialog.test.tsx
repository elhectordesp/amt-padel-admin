/**
 * «Editar jornadas» de un torneo en el diseño nuevo (R3 E4,
 * `TournamentDaysDialog`). Lo mismo que la ventana de hoy
 * (schedule-editor-dialog.test.tsx, con todos sus casos): no guarda tramos
 * solapados ni jornadas fuera de las fechas del torneo, el tramo nuevo no pisa
 * los que hay, dos jornadas el mismo día con tipos distintos valen y, si el
 * back falla, se ve su mensaje. Además: lo que se manda y el cierre al guardar,
 * la jerga (franjas «no puedo» por pareja), el día de finales, quitar una
 * jornada y que cerrar con cambios pregunta.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { toast } from "@/lib/toast";
import { ApiError } from "@/lib/api";

const updateSchedule = vi.fn();
vi.mock("@/lib/services/admin", () => ({
  adminService: {
    tournaments: { updateSchedule: (...args: unknown[]) => updateSchedule(...args) },
  },
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { TournamentDaysDialog } from "@/components/admin/torneo-a/tournament-days-dialog";

const onClose = vi.fn();
const onSaved = vi.fn();

// Torneo del 20 al 22 de noviembre, con una jornada de tarde el 20
const renderDialog = () =>
  render(
    <div data-ui="a">
      <TournamentDaysDialog
        open
        onClose={onClose}
        onSaved={onSaved}
        tournamentId="t-1"
        startDate="2026-11-20"
        endDate="2026-11-22"
        initialDays={[{ date: "2026-11-20T00:00:00.000Z", type: "AMBOS", slots: ["16:00", "16:30", "17:00", "17:30"], maxUnavailableHours: 2 }]}
      />
    </div>,
  );

const save = () => screen.getByRole("button", { name: "Guardar jornadas" });
const timeInputs = () => Array.from(document.querySelectorAll<HTMLInputElement>('input[type="time"]'));

describe("TournamentDaysDialog — validación de jornadas (P2-9)", () => {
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

  it("parte de las jornadas guardadas: su fecha, su tipo, sus tramos y sus franjas «no puedo»", () => {
    renderDialog();
    expect(screen.getByRole("dialog", { name: "Jornadas y horarios" })).toBeInTheDocument();
    expect(screen.getByLabelText("Fecha de la jornada 1")).toHaveValue("2026-11-20");
    expect(screen.getByRole("combobox", { name: "Tipo de la jornada 1" })).toHaveValue("AMBOS");
    expect(timeInputs().map((i) => i.value)).toEqual(["16:00", "18:00"]);
    expect(screen.getByLabelText('Franjas "no puedo" por pareja (jornada 1)')).toHaveValue(2);
  });

  it("«Añadir tramo» propone uno que no pisa el que hay, y se puede guardar", async () => {
    updateSchedule.mockResolvedValue([]);
    renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Añadir tramo" }));
    expect(timeInputs().map((i) => i.value)).toEqual(["16:00", "18:00", "09:00", "14:00"]);
    expect(save()).toBeEnabled();
    fireEvent.click(save());
    await waitFor(() => expect(updateSchedule).toHaveBeenCalledTimes(1));
  });

  it("un tramo que se solapa con otro no se puede guardar", () => {
    renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Añadir tramo" }));
    // 09:00-14:00 → 15:00-17:00: pisa el de 16:00-18:00
    fireEvent.change(timeInputs()[2], { target: { value: "15:00" } });
    fireEvent.change(timeInputs()[3], { target: { value: "17:00" } });
    expect(screen.getByRole("alert")).toHaveTextContent("En la jornada del 20 nov hay tramos que se solapan.");
    expect(save()).toBeDisabled();
  });

  it("una jornada fuera de las fechas del torneo no se puede guardar", () => {
    renderDialog();
    fireEvent.change(screen.getByLabelText("Fecha de la jornada 1"), { target: { value: "2026-12-25" } });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "La jornada del 25 dic cae fuera del torneo (del 20 nov al 22 nov).",
    );
    expect(save()).toBeDisabled();
  });

  it("dos jornadas el mismo día con tipos distintos se guardan (el back las admite: grupos y eliminatoria)", async () => {
    updateSchedule.mockResolvedValue([]);
    renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Añadir jornada" }));
    // La nueva, sin fecha: no se puede guardar hasta ponérsela
    expect(screen.getByRole("alert")).toHaveTextContent("Todas las jornadas necesitan fecha.");
    fireEvent.change(screen.getByLabelText("Fecha de la jornada 2"), { target: { value: "2026-11-20" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Tipo de la jornada 1" }), { target: { value: "GRUPOS" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Tipo de la jornada 2" }), {
      target: { value: "ELIMINATORIAS" },
    });

    expect(save()).toBeEnabled();
    fireEvent.click(save());
    await waitFor(() => expect(updateSchedule).toHaveBeenCalledTimes(1));
    expect(updateSchedule.mock.calls[0][1]).toMatchObject([
      { date: "2026-11-20", type: "GRUPOS" },
      { date: "2026-11-20", type: "ELIMINATORIAS" },
    ]);
  });

  it("si el back lo rechaza, se ve su mensaje y no un genérico, y la ventana sigue abierta", async () => {
    updateSchedule.mockRejectedValue(
      new ApiError("El torneo ya ha empezado; las jornadas y horarios no se pueden editar.", 400),
    );
    renderDialog();
    fireEvent.click(save());
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("El torneo ya ha empezado; las jornadas y horarios no se pueden editar."),
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("guarda cada jornada con su fecha, tipo, finales, franjas «no puedo» y tramos, y cierra", async () => {
    updateSchedule.mockResolvedValue([]);
    renderDialog();
    fireEvent.change(screen.getByLabelText('Franjas "no puedo" por pareja (jornada 1)'), { target: { value: "3" } });
    fireEvent.click(save());

    await waitFor(() => expect(updateSchedule).toHaveBeenCalledTimes(1));
    const [id, payload] = updateSchedule.mock.calls[0];
    expect(id).toBe("t-1");
    expect(payload).toEqual([
      { date: "2026-11-20", type: "AMBOS", isFinal: false, maxUnavailableSlots: 3, blocks: [{ start: "16:00", end: "18:00" }] },
    ]);
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(onClose).toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("Jornadas y horarios actualizados");
  });

  it("el día de finales no lleva franjas «no puedo»", async () => {
    renderDialog();
    fireEvent.click(screen.getByRole("checkbox", { name: /^Día de finales \(jornada 1\)/ }));
    await waitFor(() => expect(screen.queryByLabelText('Franjas "no puedo" por pareja (jornada 1)')).toBeNull());
  });

  it("se puede quitar una jornada si queda otra", () => {
    renderDialog();
    expect(screen.queryByRole("button", { name: "Quitar la jornada 1" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Añadir jornada" }));
    fireEvent.click(screen.getByRole("button", { name: "Quitar la jornada 2" }));
    expect(screen.queryByLabelText("Fecha de la jornada 2")).toBeNull();
    expect(screen.getByLabelText("Fecha de la jornada 1")).toHaveValue("2026-11-20");
  });

  it("habla de franjas «no puedo» por pareja, sin «tramos no disponibles» ni «bloqueables»", () => {
    renderDialog();
    const dialog = screen.getByRole("dialog", { name: "Jornadas y horarios" });
    expect(within(dialog).queryByText(/no disponibles|bloqueables/i)).toBeNull();
  });

  it("con cambios, cerrar pregunta antes de descartarlos", async () => {
    renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Añadir tramo" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Jornadas y horarios" })).getByRole("button", { name: "Cerrar" }));
    expect(await screen.findByRole("alertdialog", { name: "¿Descartar los cambios?" })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});
