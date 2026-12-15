/**
 * «Cancelar inscripción» en A (R3 E2, decisión O2 del dueño): confirmación que
 * dice cuánto se había cobrado y a quién devolverlo, con «Avisar a los
 * jugadores» marcada por defecto; desmarcarla manda `notify: false`.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";

const registrations = vi.hoisted(() => ({ bulkStatus: vi.fn() }));
vi.mock("@/lib/services/admin", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/admin")>()),
  adminService: { registrations },
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), undo: vi.fn() } }));

import { CancelRegistrationDialog } from "@/components/admin/inscripciones-a/cancel-registration-dialog";
import { toast } from "@/lib/toast";
import type { PairRegistration } from "@/lib/utils/registration-pairs";
import { TOURNAMENT_ID, registrationFor, type PaidState } from "../../golden/registration-money-rows";
import { renderA } from "./render-a";

function show(paid: PaidState) {
  const primary = registrationFor({ status: "CONFIRMED", paid });
  const pair: PairRegistration = { pairKey: "k", ids: [primary.id, "reg-espejo"], primary, status: "CONFIRMED" };
  const onClose = vi.fn();
  return { ...renderA(<CancelRegistrationDialog pair={pair} tournamentId={TOURNAMENT_ID} onClose={onClose} />), onClose };
}
const dialog = () => screen.findByRole("alertdialog");

beforeEach(() => {
  vi.clearAllMocks();
  registrations.bulkStatus.mockResolvedValue({ count: 2 });
});

describe("CancelRegistrationDialog", () => {
  it("sin cobros no habla de devolver nada; con «Avisar a los jugadores» marcada", async () => {
    show("none");
    const d = await dialog();
    expect(d).toHaveAccessibleName("Cancelar la inscripción de Ana López y Bea Ruiz");
    expect(d.textContent).not.toContain("devuélveselo");
    expect(within(d).getByRole("checkbox", { name: "Avisar a los jugadores" })).toBeChecked();
  });

  it("con cobros dice cuánto y a quién devolverlo, una línea por jugadora", async () => {
    show("both");
    const d = await dialog();
    expect(d).toHaveTextContent("Había cobrado 15,00 € a Ana López: devuélveselo.");
    expect(d).toHaveTextContent("Había cobrado 15,00 € a Bea Ruiz: devuélveselo.");
  });

  it("confirmar avisando cancela las filas de la pareja sin mandar `notify`, y cierra", async () => {
    const { user, onClose } = show("titular");
    await user.click(within(await dialog()).getByRole("button", { name: "Cancelar inscripción" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(registrations.bulkStatus).toHaveBeenCalledWith(["reg-1", "reg-espejo"], "CANCELLED", undefined, true);
    expect(toast.success).toHaveBeenCalledWith("Inscripción cancelada");
  });

  it("desmarcar el aviso manda `notify: false` y lo dice", async () => {
    const { user, onClose } = show("none");
    const d = await dialog();
    await user.click(within(d).getByRole("checkbox", { name: "Avisar a los jugadores" }));
    await user.click(within(d).getByRole("button", { name: "Cancelar inscripción" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(registrations.bulkStatus).toHaveBeenCalledWith(["reg-1", "reg-espejo"], "CANCELLED", undefined, false);
    expect(toast.success).toHaveBeenCalledWith("Inscripción cancelada. No se ha avisado a los jugadores");
  });

  it("«Volver» cierra sin cancelar nada", async () => {
    const { user, onClose } = show("both");
    await user.click(within(await dialog()).getByRole("button", { name: "Volver" }));
    expect(onClose).toHaveBeenCalled();
    expect(registrations.bulkStatus).not.toHaveBeenCalled();
  });

  it("si el back lo rechaza, el motivo queda en el diálogo, que sigue abierto", async () => {
    registrations.bulkStatus.mockRejectedValue(new Error("No se puede cancelar una inscripción ya jugada"));
    const { user, onClose } = show("none");
    await user.click(within(await dialog()).getByRole("button", { name: "Cancelar inscripción" }));

    expect(await screen.findByText("No se puede cancelar una inscripción ya jugada")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});
