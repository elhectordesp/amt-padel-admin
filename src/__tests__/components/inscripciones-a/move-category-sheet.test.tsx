/**
 * «Cambiar categoría» en A (R3 E2): elige el destino (sin la actual) viendo el
 * precio de cada una, dice que la pareja se mueve y que los horarios se borran,
 * avisa si lo ya pagado no coincide con el precio de destino, y mueve la inscripción.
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
import { TOURNAMENT_ID, registrationFor, type PaidState } from "../../golden/registration-money-rows";
import { renderA } from "./render-a";

// La inscripción vale 30 € (la categoría cat-1); cat-2 cuesta 40 €, cat-3 lo mismo que la actual
const CATEGORIES = [
  { id: "cat-1", gender: "F", level: "3a", totalSpots: 8, occupiedCount: 3, waitlistCount: 0, price: 30 },
  { id: "cat-2", gender: "F", level: "2a", totalSpots: 8, occupiedCount: 8, waitlistCount: 2, price: 40 },
  { id: "cat-3", gender: "M", level: "3a", totalSpots: 6, occupiedCount: 1, waitlistCount: 0, price: 30 },
] as unknown as TournamentCategory[];

function show(paid: PaidState = "none", paidAmountCents?: number) {
  const base = registrationFor({ status: "CONFIRMED", paid });
  const primary = paidAmountCents === undefined ? base : { ...base, paidAmountCents };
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
      "Femenina · 2ª · 40,00 € (8/8 plazas, 2 en espera)",
      "Masculina · 3ª · 30,00 € (1/6 plazas)",
    ]);
    expect(d).toHaveTextContent("La pareja (Bea Ruiz) también se mueve a la categoría de destino.");
    expect(d).toHaveTextContent("Los horarios de disponibilidad se borran");
  });

  describe("aviso del precio", () => {
    const pick = async (user: ReturnType<typeof show>["user"], category: string) =>
      user.selectOptions(within(await dialog()).getByRole("combobox", { name: "Categoría de destino" }), category);

    it("con un cobro y otro precio de destino dice lo pagado y lo que cuesta ahora", async () => {
      const { user } = show("titular");
      await pick(user, "cat-2");
      expect(await dialog()).toHaveTextContent("Ya ha pagado 15,00 €; en la nueva categoría la inscripción cuesta 40,00 €.");
    });

    it("suma lo pagado por los dos jugadores", async () => {
      const { user } = show("both");
      await pick(user, "cat-2");
      expect(await dialog()).toHaveTextContent("Ya ha pagado 30,00 €; en la nueva categoría la inscripción cuesta 40,00 €.");
    });

    it("cuenta lo cobrado de verdad, no la mitad del precio, cuando el cobro lleva importe", async () => {
      const { user } = show("titular", 1000);
      await pick(user, "cat-2");
      expect(await dialog()).toHaveTextContent("Ya ha pagado 10,00 €; en la nueva categoría");
    });

    it("sin elegir destino no avisa de nada", async () => {
      show("both");
      expect(await dialog()).not.toHaveTextContent("Ya ha pagado");
    });

    it("si el precio de destino es el mismo, no avisa", async () => {
      const { user } = show("both");
      await pick(user, "cat-3");
      expect(await dialog()).not.toHaveTextContent("Ya ha pagado");
    });

    it("si nadie ha pagado, no avisa aunque el precio cambie", async () => {
      const { user } = show("none");
      await pick(user, "cat-2");
      expect(await dialog()).not.toHaveTextContent("Ya ha pagado");
    });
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
