/**
 * notifyPaid: con «Deshacer» solo si el cobro se puede deshacer.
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
});
