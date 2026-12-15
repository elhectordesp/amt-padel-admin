/**
 * notifyPaid: con «Deshacer» solo si el cobro se puede deshacer, y con lo que
 * dice el aviso fuera de las reservas (R2b: `hrefLabel`, `place`, `doneText`).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const toastMock = vi.hoisted(() => ({ undo: vi.fn(), success: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast: toastMock }));

import { notifyPaid } from "@/lib/notify-paid";

beforeEach(() => {
  toastMock.undo.mockReset();
  toastMock.success.mockReset();
});

describe("notifyPaid", () => {
  it("con undo: el aviso con «Deshacer», con el enlace a la reserva", () => {
    const undo = vi.fn().mockResolvedValue(undefined);
    notifyPaid({ message: "Cobrado: 20,00 € en efectivo", undo, href: "/mi-club/reservas/bookings/b1" });
    expect(toastMock.undo).toHaveBeenCalledWith({
      message: "Cobrado: 20,00 € en efectivo",
      onUndo: undo,
      href: "/mi-club/reservas/bookings/b1",
    });
    expect(toastMock.success).not.toHaveBeenCalled();
  });

  it("sin undo (el back no sabe deshacerlo): un aviso de éxito normal", () => {
    notifyPaid({ message: "Cobrado con bono", href: "/mi-club/reservas/bookings/b1" });
    expect(toastMock.success).toHaveBeenCalledWith("Cobrado con bono");
    expect(toastMock.undo).not.toHaveBeenCalled();
  });

  it("las opciones de R2b pasan tal cual a toast.undo, sin tocar las de R2a", () => {
    const undo = vi.fn().mockResolvedValue(undefined);
    notifyPaid({
      message: "Vendido: 2 × Bolas Head · 12,00 € en efectivo",
      undo,
      href: "/mi-club/clientes/cc1",
      hrefLabel: "Abrir la ficha",
      place: "la ficha del cliente",
      doneText: "Venta anulada",
    });
    expect(toastMock.undo).toHaveBeenCalledWith({
      message: "Vendido: 2 × Bolas Head · 12,00 € en efectivo",
      onUndo: undo,
      href: "/mi-club/clientes/cc1",
      hrefLabel: "Abrir la ficha",
      place: "la ficha del cliente",
      doneText: "Venta anulada",
    });
  });

  it("sin href (no hay ficha donde deshacerlo a mano): el aviso con «Deshacer» sin enlace", () => {
    const undo = vi.fn().mockResolvedValue(undefined);
    notifyPaid({ message: "Vendido: 1 × Grip · 3,00 € con tarjeta", undo, doneText: "Venta anulada" });
    expect(toastMock.undo).toHaveBeenCalledTimes(1);
    const options = toastMock.undo.mock.calls[0][0];
    expect(options).toEqual({ message: "Vendido: 1 × Grip · 3,00 € con tarjeta", onUndo: undo, doneText: "Venta anulada" });
    expect(options).not.toHaveProperty("href");
  });

  it("sin undo, las opciones de dónde deshacer no cuentan: aviso de éxito normal", () => {
    notifyPaid({ message: "Vendido a deber: 2 × Bolas Head", href: "/mi-club/clientes/cc1", place: "la ficha del cliente" });
    expect(toastMock.success).toHaveBeenCalledWith("Vendido a deber: 2 × Bolas Head");
    expect(toastMock.undo).not.toHaveBeenCalled();
  });
});
