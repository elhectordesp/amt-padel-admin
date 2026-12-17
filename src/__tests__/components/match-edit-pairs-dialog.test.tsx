/**
 * Cambiar las parejas de un partido ya creado: si el partido ya está jugado, el
 * back pide confirmar («Confirma para…») y la pregunta es un diálogo del panel
 * (`useForceConfirm`), no el `confirm()` del navegador. Aceptar repite el cambio
 * con `force`; cancelar no cambia nada. Lo monta la ficha del torneo en A y la
 * pantalla de hoy.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { ApiError } from "@/lib/api";

const editMatchPlayers = vi.fn();
vi.mock("@/lib/services/admin", () => ({
  adminService: { tournaments: { editMatchPlayers: (...a: unknown[]) => editMatchPlayers(...a) } },
}));
const toastError = vi.fn();
const toastSuccess = vi.fn();
vi.mock("@/lib/toast", () => ({
  toast: { success: (...a: unknown[]) => toastSuccess(...a), error: (...a: unknown[]) => toastError(...a) },
}));

import { MatchEditPairsDialog } from "../../../components/admin/match-edit-pairs-dialog";

const NEEDS_FORCE = "Confirma para cambiar las parejas de un partido ya jugado: las estadísticas no se recalculan solas.";
const pairs = [
  { userId: "a", partnerId: "b", label: "A / B" },
  { userId: "c", partnerId: "d", label: "C / D" },
];

describe("MatchEditPairsDialog: el «Confirma para…» del back", () => {
  let confirmSpy: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    vi.clearAllMocks();
    confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
  });
  afterEach(() => confirmSpy.mockRestore());

  const renderEdit = () => {
    const onClose = vi.fn();
    const onSaved = vi.fn();
    render(
      <MatchEditPairsDialog
        open
        onClose={onClose}
        onSaved={onSaved}
        matchId="m1"
        categoryLabel="Masc. 4ª"
        pairs={pairs}
        team1UserIds={["a", "b"]}
        team2UserIds={["c", "d"]}
      />,
    );
    return { onClose, onSaved };
  };

  it("pregunta en un diálogo del panel, con el mensaje del back, y no con el confirm() del navegador", async () => {
    editMatchPlayers.mockRejectedValueOnce(new ApiError(NEEDS_FORCE, 409));
    const { onClose } = renderEdit();
    fireEvent.click(screen.getByRole("button", { name: /Guardar parejas/ }));

    const ask = await screen.findByRole("alertdialog", { name: "¿Cambiar las parejas igualmente?" });
    expect(within(ask).getByText(NEEDS_FORCE)).toBeInTheDocument();
    expect(confirmSpy).not.toHaveBeenCalled();
    // Sin aceptar no se repite nada, ni se cierra, ni se dice un error
    expect(editMatchPlayers).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
  });

  it("«Cambiar igualmente» repite el cambio con `force`, avisa y cierra", async () => {
    editMatchPlayers.mockRejectedValueOnce(new ApiError(NEEDS_FORCE, 409)).mockResolvedValueOnce({ success: true });
    const { onClose, onSaved } = renderEdit();
    fireEvent.click(screen.getByRole("button", { name: /Guardar parejas/ }));
    const ask = await screen.findByRole("alertdialog", { name: "¿Cambiar las parejas igualmente?" });
    fireEvent.click(within(ask).getByRole("button", { name: "Cambiar igualmente" }));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(editMatchPlayers).toHaveBeenCalledTimes(2);
    expect(editMatchPlayers).toHaveBeenNthCalledWith(1, "m1", { userId: "a", partnerId: "b" }, { userId: "c", partnerId: "d" }, false, undefined);
    expect(editMatchPlayers).toHaveBeenNthCalledWith(2, "m1", { userId: "a", partnerId: "b" }, { userId: "c", partnerId: "d" }, true, undefined);
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(toastSuccess).toHaveBeenCalledWith("Parejas actualizadas");
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it("«Cancelar» en la pregunta no cambia nada", async () => {
    editMatchPlayers.mockRejectedValueOnce(new ApiError(NEEDS_FORCE, 409));
    const { onClose, onSaved } = renderEdit();
    fireEvent.click(screen.getByRole("button", { name: /Guardar parejas/ }));
    const ask = await screen.findByRole("alertdialog", { name: "¿Cambiar las parejas igualmente?" });
    fireEvent.click(within(ask).getByRole("button", { name: "Cancelar" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(editMatchPlayers).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("si repetirlo forzado también falla, se dice el error del back", async () => {
    editMatchPlayers.mockRejectedValueOnce(new ApiError(NEEDS_FORCE, 409)).mockRejectedValueOnce(new ApiError("No se pudo guardar", 500));
    const { onClose } = renderEdit();
    fireEvent.click(screen.getByRole("button", { name: /Guardar parejas/ }));
    const ask = await screen.findByRole("alertdialog", { name: "¿Cambiar las parejas igualmente?" });
    fireEvent.click(within(ask).getByRole("button", { name: "Cambiar igualmente" }));

    await waitFor(() => expect(toastError).toHaveBeenCalledWith("No se pudo guardar"));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("un error que no pide confirmar se dice tal cual, sin preguntar", async () => {
    editMatchPlayers.mockRejectedValueOnce(new ApiError("El partido no existe", 404));
    renderEdit();
    fireEvent.click(screen.getByRole("button", { name: /Guardar parejas/ }));

    await waitFor(() => expect(toastError).toHaveBeenCalledWith("El partido no existe"));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});
