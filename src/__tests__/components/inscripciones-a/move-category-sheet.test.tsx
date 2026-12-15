/**
 * «Cambiar categoría» en A (R3 E2): elige el destino (sin la actual), dice que la
 * pareja se mueve y que los horarios se borran, y mueve la inscripción.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";

const registrations = vi.hoisted(() => ({ moveCategory: vi.fn() }));
vi.mock("@/lib/services/admin", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/admin")>()),
  adminService: { registrations },
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), undo: vi.fn() } }));

import { MoveCategorySheet } from "@/components/admin/inscripciones-a/move-category-sheet";
import { toast } from "@/lib/toast";
import type { PairRegistration } from "@/lib/utils/registration-pairs";
import type { TournamentCategory } from "@/types";
import { TOURNAMENT_ID, registrationFor } from "../../golden/registration-money-rows";
import { renderA } from "./render-a";

const CATEGORIES = [
  { id: "cat-1", gender: "F", level: "3a", totalSpots: 8, occupiedCount: 3, waitlistCount: 0 },
  { id: "cat-2", gender: "F", level: "2a", totalSpots: 8, occupiedCount: 8, waitlistCount: 2 },
  { id: "cat-3", gender: "M", level: "3a", totalSpots: 6, occupiedCount: 1, waitlistCount: 0 },
] as unknown as TournamentCategory[];

function show() {
  const primary = registrationFor({ status: "CONFIRMED", paid: "none" });
  const pair: PairRegistration = { pairKey: "k", ids: [primary.id], primary, status: "CONFIRMED" };
  const onClose = vi.fn();
  return { ...renderA(<MoveCategorySheet pair={pair} categories={CATEGORIES} tournamentId={TOURNAMENT_ID} onClose={onClose} />), onClose };
}
const dialog = () => screen.findByRole("dialog", { name: "Cambiar categoría" });

beforeEach(() => {
  vi.clearAllMocks();
  registrations.moveCategory.mockResolvedValue({});
});

describe("MoveCategorySheet", () => {
  it("ofrece las otras categorías con sus plazas, nunca la actual, y avisa de lo que pasa", async () => {
    show();
    const d = await dialog();
    const options = within(within(d).getByRole("combobox", { name: "Categoría de destino" })).getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual([
      "Elige una categoría",
      "Femenina · 2ª (8/8 plazas, 2 en espera)",
      "Masculina · 3ª (1/6 plazas)",
    ]);
    expect(d).toHaveTextContent("La pareja (Bea Ruiz) también se mueve a la categoría de destino.");
    expect(d).toHaveTextContent("Los horarios de disponibilidad se borran");
  });

  it("mover sin elegir destino lo dice y no llama al back", async () => {
    const { user, onClose } = show();
    await user.click(within(await dialog()).getByRole("button", { name: "Mover" }));
    expect(await screen.findByText("Elige la categoría de destino")).toBeInTheDocument();
    expect(registrations.moveCategory).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("mueve la inscripción a la categoría elegida, recarga y cierra", async () => {
    const { user, onClose, invalidate } = show();
    const d = await dialog();
    await user.selectOptions(within(d).getByRole("combobox", { name: "Categoría de destino" }), "cat-2");
    await user.click(within(d).getByRole("button", { name: "Mover" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(registrations.moveCategory).toHaveBeenCalledWith("reg-1", "cat-2");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["registrations", TOURNAMENT_ID] });
    expect(toast.success).toHaveBeenCalledWith("Inscripción movida a la nueva categoría");
  });

  it("si el back lo rechaza, el motivo queda en la hoja abierta", async () => {
    registrations.moveCategory.mockRejectedValue(new Error("La categoría de destino no admite ese género"));
    const { user, onClose } = show();
    const d = await dialog();
    await user.selectOptions(within(d).getByRole("combobox", { name: "Categoría de destino" }), "cat-3");
    await user.click(within(d).getByRole("button", { name: "Mover" }));

    expect(await screen.findByText("La categoría de destino no admite ese género")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});
