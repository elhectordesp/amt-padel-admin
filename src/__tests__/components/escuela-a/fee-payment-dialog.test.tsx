/**
 * Cobrar una cuota de la escuela (R4 E2): la ventana de cobro de A con el importe
 * de lo pendiente (bajable, no subible), el camino rápido (Efectivo cobra a un
 * toque), el Bizum con su receptor solo con Cuentas, el aviso con «Deshacer» que
 * quita ese cobro y no otro, y lo que pasa cuando otro aparato ha movido la
 * cuota (409, «ya cobrada» y «archivada» en llano) o el back dice otra cosa.
 *
 * Hoy es el 15/12/2026 a las 11:00 de Madrid.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), undo: vi.fn() } }));
const admin = vi.hoisted(() => ({ clubs: { findOne: vi.fn() } }));
vi.mock("@/lib/services/admin", () => ({ adminService: admin }));
const accounts = vi.hoisted(() => ({ partners: { list: vi.fn() } }));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: accounts,
}));
const billing = vi.hoisted(() => ({ fees: { collect: vi.fn(), undoCollection: vi.fn() } }));
vi.mock("@/lib/services/school-billing", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/school-billing")>()),
  schoolBillingService: billing,
}));

import { FeePaymentDialog } from "@/components/admin/escuela-a/fee-payment-dialog";
import type { FeeToCollect } from "@/components/admin/escuela-a/fees-model";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";
import type { SchoolFee, SchoolFeePayment } from "@/types/school-billing";
import { feeOf } from "../../golden/school-fee-rows";

const NOW = "2026-12-15T10:00:00.000Z";
const FEE: FeeToCollect = {
  feeId: "f1", clubCustomerId: "cc1", customerName: "Ana López", groupName: "Iniciación", month: "2026-12", pendingCents: 4500,
};
const SUBJECT = "Cuota de Ana López (Iniciación, diciembre de 2026)";
const state = vi.hoisted(() => ({ accounts: true }));

const paymentOf = (collectionId: string, amountCents: number, method = "CASH"): SchoolFeePayment => ({
  id: `p-${collectionId}`, collectionId, amountCents, paymentMethod: method, bizumPartnerName: null, paidAt: NOW, paidByName: "Marta",
});
/** Lo que devuelve `fees/collect`: la cuota con el pago que acaba de entrar. */
const collected = (...payments: SchoolFeePayment[]): SchoolFee[] => [{ ...feeOf("pending"), payments }];

function renderDialog() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const onClose = vi.fn();
  const onDone = vi.fn();
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={qc}>
      <FeePaymentDialog clubId="c1" fee={FEE} onClose={onClose} onDone={onDone} />
    </QueryClientProvider>,
  );
  return { user, invalidate, onClose, onDone };
}

/** Lo último que se pasó a `toast.undo`: el texto y su «Deshacer». */
const lastUndo = () => vi.mocked(toast.undo).mock.calls.at(-1)![0];
const refreshed = (invalidate: { mock: { calls: unknown[][] } }, key = '["school-billing","c1"]') =>
  invalidate.mock.calls.some(([filters]) => JSON.stringify((filters as { queryKey: unknown }).queryKey) === key);

beforeAll(() => {
  // Solo el reloj: los temporizadores siguen siendo los de verdad (findBy, React Query)
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
});
afterAll(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  vi.clearAllMocks();
  state.accounts = true;
  admin.clubs.findOne.mockImplementation(async () => ({ id: "c1", timezone: "Europe/Madrid", accountsEnabled: state.accounts }));
  accounts.partners.list.mockResolvedValue([
    { id: "s1", name: "Marta", active: true },
    { id: "s2", name: "Antiguo", active: false },
  ]);
  billing.fees.collect.mockResolvedValue(collected(paymentOf("col-1", 4500)));
  billing.fees.undoCollection.mockResolvedValue([]);
});

describe("Cobrar una cuota", () => {
  it("lleva el título, el alumno, el grupo y el mes, y el importe de lo que falta", async () => {
    renderDialog();
    const dialog = await screen.findByRole("dialog", { name: "Cobrar cuota" });
    expect(dialog).toHaveAccessibleDescription("Ana López · Iniciación · Diciembre de 2026");
    expect(screen.getByRole("textbox", { name: "Importe de Ana López" })).toHaveValue("45,00");
    expect(screen.getByRole("button", { name: "Cobrar 45,00 €" })).toBeEnabled();
  });

  it("Efectivo cobra a un toque la cuota con su id, se cierra y avisa con «Deshacer», que quita ese cobro y no otro", async () => {
    const { user, onClose, onDone, invalidate } = renderDialog();
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));

    await waitFor(() =>
      expect(billing.fees.collect).toHaveBeenCalledWith("c1", {
        clubCustomerId: "cc1", amountCents: 4500, paymentMethod: "CASH", feeIds: ["f1"],
      }),
    );
    await waitFor(() => expect(toast.undo).toHaveBeenCalledTimes(1));
    expect(lastUndo()).toMatchObject({
      message: `Cobrado: 45,00 € en efectivo · ${SUBJECT}`,
      href: "/mi-club/escuela?tab=cuotas",
      hrefLabel: "Abrir las cuotas",
      place: "la lista de cuotas",
    });
    expect(onClose).toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledTimes(1);
    // Recarga la escuela y la Caja de una vez, y el cierre de caja: su esperado incluye esta cuota
    expect(refreshed(invalidate)).toBe(true);
    expect(refreshed(invalidate, '["club-cash","c1"]')).toBe(true);
    expect(refreshed(invalidate, '["cash-closure","c1"]')).toBe(true);

    await lastUndo().onUndo();
    expect(billing.fees.undoCollection).toHaveBeenCalledWith("c1", "col-1");
  });

  it("si no se sabe cuál es el cobro que se acaba de hacer, avisa sin «Deshacer» antes que deshacer el de otro", async () => {
    // Otro aparato cobró lo mismo a la vez: dos cobros de 45,00 € iguales
    billing.fees.collect.mockResolvedValue(collected(paymentOf("col-1", 4500), paymentOf("col-2", 4500)));
    const { user } = renderDialog();
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(`Cobrado: 45,00 € en efectivo · ${SUBJECT}`));
    expect(toast.undo).not.toHaveBeenCalled();
  });

  it("un cobro parcial: bajar el importe lo manda tal cual y «Cobrar 20,00 €» lo cobra", async () => {
    billing.fees.collect.mockResolvedValue(collected(paymentOf("col-9", 2000, "CARD")));
    const { user } = renderDialog();
    const amount = await screen.findByRole("textbox", { name: "Importe de Ana López" });
    await user.clear(amount);
    await user.type(amount, "20");
    await user.click(screen.getByRole("radio", { name: "Tarjeta" }));
    // Con el importe cambiado, el método solo elige: no se cobra solo
    expect(billing.fees.collect).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Cobrar 20,00 €" }));
    await waitFor(() =>
      expect(billing.fees.collect).toHaveBeenCalledWith("c1", {
        clubCustomerId: "cc1", amountCents: 2000, paymentMethod: "CARD", feeIds: ["f1"],
      }),
    );
    await waitFor(() => expect(lastUndo().message).toBe(`Cobrado: 20,00 € con tarjeta · ${SUBJECT}`));
  });

  it("el importe no puede pasar de lo pendiente: lo dice dentro de la ventana y no cobra", async () => {
    const { user, invalidate } = renderDialog();
    const amount = await screen.findByRole("textbox", { name: "Importe de Ana López" });
    await user.clear(amount);
    await user.type(amount, "50");
    await user.click(screen.getByRole("radio", { name: "Efectivo" }));
    await user.click(screen.getByRole("button", { name: "Cobrar 50,00 €" }));

    expect(await screen.findByText("No puede pasar de lo que falta por cobrar (45,00 €)")).toBeInTheDocument();
    expect(billing.fees.collect).not.toHaveBeenCalled();
    expect(toast.undo).not.toHaveBeenCalled();
    expect(refreshed(invalidate)).toBe(false);
  });

  it("sin importe válido, no cobra y dice qué escribir", async () => {
    const { user } = renderDialog();
    const amount = await screen.findByRole("textbox", { name: "Importe de Ana López" });
    await user.clear(amount);
    await user.type(amount, "abc");
    await user.click(screen.getByRole("radio", { name: "Efectivo" }));
    await user.click(screen.getByRole("button", { name: "Cobrar" }));

    expect(await screen.findByText("Escribe un importe válido (por ejemplo 12,50)")).toBeInTheDocument();
    expect(billing.fees.collect).not.toHaveBeenCalled();
  });

  it("con Cuentas, el Bizum pregunta a qué móvil llegó (solo socios activos) y cobra al elegirlo", async () => {
    const { user } = renderDialog();
    await user.click(await screen.findByRole("radio", { name: "Bizum" }));
    const receivers = screen.getByRole("radiogroup", { name: "¿A qué móvil llegó?" });
    expect(within(receivers).getAllByRole("radio").map((r) => r.textContent)).toEqual(["Móvil del club", "Marta"]);
    expect(billing.fees.collect).not.toHaveBeenCalled();

    billing.fees.collect.mockResolvedValue(collected(paymentOf("col-3", 4500, "BIZUM")));
    await user.click(within(receivers).getByRole("radio", { name: "Marta" }));
    await waitFor(() =>
      expect(billing.fees.collect).toHaveBeenCalledWith("c1", {
        clubCustomerId: "cc1", amountCents: 4500, paymentMethod: "BIZUM", bizumPartnerId: "s1", feeIds: ["f1"],
      }),
    );
    await waitFor(() => expect(lastUndo().message).toBe(`Cobrado: 45,00 € por Bizum a Marta · ${SUBJECT}`));
  });

  it("con Cuentas, el Bizum al móvil del club manda el receptor vacío (null) y no se queda sin ofrecer", async () => {
    const { user } = renderDialog();
    await user.click(await screen.findByRole("radio", { name: "Bizum" }));
    billing.fees.collect.mockResolvedValue(collected(paymentOf("col-4", 4500, "BIZUM")));
    await user.click(within(screen.getByRole("radiogroup", { name: "¿A qué móvil llegó?" })).getByRole("radio", { name: "Móvil del club" }));

    await waitFor(() =>
      expect(billing.fees.collect).toHaveBeenCalledWith("c1", expect.objectContaining({ paymentMethod: "BIZUM", bizumPartnerId: null })),
    );
    await waitFor(() => expect(lastUndo().message).toBe(`Cobrado: 45,00 € por Bizum al móvil del club · ${SUBJECT}`));
  });

  it("sin Cuentas, el Bizum no pregunta nada y cobra a un toque sin receptor", async () => {
    state.accounts = false;
    billing.fees.collect.mockResolvedValue(collected(paymentOf("col-5", 4500, "BIZUM")));
    const { user } = renderDialog();
    await user.click(await screen.findByRole("radio", { name: "Bizum" }));

    await waitFor(() =>
      expect(billing.fees.collect).toHaveBeenCalledWith("c1", {
        clubCustomerId: "cc1", amountCents: 4500, paymentMethod: "BIZUM", feeIds: ["f1"],
      }),
    );
    expect(screen.queryByRole("radiogroup", { name: "¿A qué móvil llegó?" })).not.toBeInTheDocument();
    expect(accounts.partners.list).not.toHaveBeenCalled();
  });

  it("no ofrece «Bono» ni «Queda a deber»: no valen para una cuota", async () => {
    renderDialog();
    await screen.findByRole("radio", { name: "Efectivo" });
    expect(screen.queryByRole("radio", { name: "Bono" })).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Queda a deber" })).not.toBeInTheDocument();
  });
});

describe("Cuando otro aparato ha movido la cuota", () => {
  it("ya cobrada (409): lo dice en llano, recarga, cierra la ventana y no avisa de cobro", async () => {
    billing.fees.collect.mockRejectedValueOnce(new ApiError("La cuota ya está cobrada: quítale el cobro antes", 409, "SCHOOL_FEE_PAID"));
    const { user, onClose, onDone, invalidate } = renderDialog();
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Esta cuota ya estaba cobrada: otro aparato la ha cobrado. Hemos recargado la lista."),
    );
    expect(onClose).toHaveBeenCalled();
    expect(refreshed(invalidate)).toBe(true);
    expect(toast.undo).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("anulada (409): lo dice en llano y recarga", async () => {
    billing.fees.collect.mockRejectedValueOnce(new ApiError("Alguna cuota está anulada", 409, "SCHOOL_FEE_CANCELLED"));
    const { user, onClose, invalidate } = renderDialog();
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Esta cuota se ha anulado desde otro aparato. Hemos recargado la lista."),
    );
    expect(onClose).toHaveBeenCalled();
    expect(refreshed(invalidate)).toBe(true);
  });

  it("archivada (409): lo dice en llano", async () => {
    billing.fees.collect.mockRejectedValueOnce(
      new ApiError("La cuota tiene más de 6 años: está archivada y solo se puede consultar", 409, "SCHOOL_FEE_ARCHIVED"),
    );
    const { user } = renderDialog();
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("La cuota tiene más de 6 años: está archivada y solo se puede consultar."),
    );
  });

  it("ya sin nada pendiente (400 del cobro por importe: otro aparato la cobró): recarga, lo dice en llano y cierra, como con un 409", async () => {
    billing.fees.collect.mockRejectedValueOnce(
      new ApiError("El alumno no tiene nada pendiente en esas cuotas", 400, "SCHOOL_FEE_INVALID"),
    );
    const { user, onClose, invalidate } = renderDialog();
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Ya no queda nada pendiente en esas cuotas: otro aparato las ha cobrado. Hemos recargado la lista.",
      ),
    );
    expect(refreshed(invalidate)).toBe(true);
    expect(onClose).toHaveBeenCalled();
    expect(toast.undo).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("queda menos de lo que se cobra (400 SCHOOL_FEE_OVERPAID): recarga y dice cuánto queda, sin cerrar para poder bajar el importe", async () => {
    billing.fees.collect.mockRejectedValueOnce(
      new ApiError("El importe supera lo pendiente (25,00 €) en 20,00 €", 400, "SCHOOL_FEE_OVERPAID"),
    );
    const { user, onClose, invalidate } = renderDialog();
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));

    expect(await screen.findByText("El importe supera lo pendiente (25,00 €) en 20,00 €")).toBeInTheDocument();
    expect(refreshed(invalidate)).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("otro error (500): lo dice dentro de la ventana, sin recargar ni avisar", async () => {
    billing.fees.collect.mockRejectedValueOnce(new ApiError("Error del servidor", 500));
    const { user, onClose, invalidate } = renderDialog();
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));

    expect(await screen.findByText("Error del servidor")).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
    expect(refreshed(invalidate)).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("«Deshacer» del aviso", () => {
  it("si el back dice que ya no se puede (403 de otro día), rechaza para que el aviso diga el motivo y recarga igual", async () => {
    const { user, invalidate } = renderDialog();
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));
    await waitFor(() => expect(toast.undo).toHaveBeenCalled());
    invalidate.mockClear();

    billing.fees.undoCollection.mockRejectedValueOnce(new ApiError("Ese cobro ya no existe", 404, "SCHOOL_FEE_COLLECTION_NOT_FOUND"));
    await expect(lastUndo().onUndo()).rejects.toThrow("Ese cobro ya no existe");
    expect(refreshed(invalidate)).toBe(true);
  });
});
