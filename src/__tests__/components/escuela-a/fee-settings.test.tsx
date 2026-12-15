/**
 * Los ajustes de las cuotas de la escuela en A (R4 E2): el día límite de pago y si
 * se generan solas. Carga con los valores guardados, guarda solo esos dos campos
 * (el resto de la configuración de la escuela no se toca), valida el día con las
 * reglas del back (1-28) pegado al campo, recarga las cuotas al guardar (el día
 * cambia cuáles están atrasadas) y sin permiso de escritura se lee y no se cambia.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), undo: vi.fn() } }));
const recovery = vi.hoisted(() => ({ config: { get: vi.fn(), update: vi.fn() } }));
vi.mock("@/lib/services/school-recovery", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/school-recovery")>()),
  schoolRecoveryService: recovery,
}));

import { FeeSettings } from "@/components/admin/escuela-a/fee-settings";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";

const CONFIG = { recoveryNoticeHours: 12, recoveryValidDays: 30, feeDueDay: 10, autoGenerateFees: false };

function renderSettings(canWrite = true) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={qc}>
      <FeeSettings clubId="c1" canWrite={canWrite} />
    </QueryClientProvider>,
  );
  return { user, invalidate };
}

const dayField = () => screen.findByRole("spinbutton", { name: "Día límite de pago" });
const autoBox = () => screen.getByRole("checkbox", { name: "Generar las cuotas solas cada mes" });
const saveButton = () => screen.getByRole("button", { name: "Guardar ajustes" });

beforeEach(() => {
  vi.clearAllMocks();
  recovery.config.get.mockResolvedValue(CONFIG);
  recovery.config.update.mockImplementation((_clubId: string, payload: object) => Promise.resolve({ ...CONFIG, ...payload }));
});

describe("Ajustes de las cuotas", () => {
  it("enseña lo guardado y no deja guardar hasta que algo cambia", async () => {
    renderSettings();
    expect(await dayField()).toHaveValue(10);
    expect(autoBox()).not.toBeChecked();
    expect(saveButton()).toBeDisabled();
  });

  it("guarda solo el día y si se generan solas, recarga las cuotas y vuelve a quedar sin cambios", async () => {
    const { user, invalidate } = renderSettings();
    const day = await dayField();
    await user.clear(day);
    await user.type(day, "15");
    await user.click(autoBox());
    await user.click(saveButton());

    await waitFor(() => expect(recovery.config.update).toHaveBeenCalledWith("c1", { feeDueDay: 15, autoGenerateFees: true }));
    expect(toast.success).toHaveBeenCalledWith("Ajustes de las cuotas guardados");
    // El día límite cambia qué cuotas están atrasadas
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["school-billing", "c1"] });
    await waitFor(() => expect(saveButton()).toBeDisabled());
    expect(await dayField()).toHaveValue(15);
    expect(autoBox()).toBeChecked();
  });

  it.each([["0"], ["29"], ["1.5"], [""]])("el día «%s» no vale: lo dice junto al campo y no manda nada", async (text) => {
    const { user } = renderSettings();
    const day = await dayField();
    await user.clear(day);
    if (text) await user.type(day, text);
    await user.click(saveButton());

    expect(await screen.findByText("El día límite tiene que ser un día del mes entre 1 y 28")).toBeInTheDocument();
    expect(recovery.config.update).not.toHaveBeenCalled();
  });

  it("el aviso del día desaparece al corregirlo", async () => {
    const { user } = renderSettings();
    const day = await dayField();
    await user.clear(day);
    await user.type(day, "40");
    await user.click(saveButton());
    expect(await screen.findByText("El día límite tiene que ser un día del mes entre 1 y 28")).toBeInTheDocument();

    await user.clear(day);
    await user.type(day, "20");
    expect(screen.queryByText("El día límite tiene que ser un día del mes entre 1 y 28")).not.toBeInTheDocument();
  });

  it("si el back lo rechaza, dice su motivo, deja lo escrito y no recarga las cuotas", async () => {
    recovery.config.update.mockRejectedValueOnce(new ApiError("No tienes permiso para cambiar los ajustes", 403, "CLUB_ROLE_FORBIDDEN"));
    const { user, invalidate } = renderSettings();
    const day = await dayField();
    await user.clear(day);
    await user.type(day, "20");
    await user.click(saveButton());

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No tienes permiso para cambiar los ajustes"));
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ["school-billing", "c1"] });
    expect(day).toHaveValue(20);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("sin permiso de escritura se ven los valores, apagados y sin botón de guardar", async () => {
    renderSettings(false);
    expect(await dayField()).toBeDisabled();
    expect(autoBox()).toHaveAttribute("aria-disabled", "true");
    expect(screen.queryByRole("button", { name: "Guardar ajustes" })).not.toBeInTheDocument();
  });

  it("si no cargan, lo dice con «Reintentar», que vuelve a pedirlos", async () => {
    recovery.config.get.mockRejectedValueOnce(new ApiError("Error", 500));
    const { user } = renderSettings();
    const error = await screen.findByText("No se han podido cargar los ajustes de las cuotas");
    expect(error).toBeInTheDocument();

    await user.click(within(error.closest("div")!.parentElement!).getByRole("button", { name: "Reintentar" }));
    expect(await dayField()).toHaveValue(10);
    expect(recovery.config.get).toHaveBeenCalledTimes(2);
  });
});
