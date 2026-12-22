/**
 * El cuerpo HTTP de «Deshacer» una parte de reserva (R2b fix 12): `POST
 * …/parts/:partId/undo` con `expected`. Una cobrada lleva, con el estado, el
 * método y la fecha del cobro que se ve; el back da 409 PAYMENT_CHANGED si no
 * coinciden. A deber o invitada, solo el estado.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const postMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ api: { post: postMock } }));

import { bookingPartsService } from "@/lib/services/booking-parts";

const URL = "/admin/clubs/c1/bookings/b1/parts/p1/undo";

describe("bookingPartsService.undo", () => {
  beforeEach(() => {
    postMock.mockReset();
    postMock.mockResolvedValue({ data: { bookingId: "b1" } });
  });

  it("una parte cobrada manda el estado, el método y la fecha del cobro, tal como la dio el back", async () => {
    await bookingPartsService.undo("c1", "b1", "p1", { status: "PAID", method: "CASH", paidAt: "2026-12-11T10:15:30.250Z" });
    expect(postMock).toHaveBeenCalledWith(URL, { expected: { status: "PAID", method: "CASH", paidAt: "2026-12-11T10:15:30.250Z" } });
  });

  it("un cobro sin fecha va con paidAt null (nunca se omite ni se inventa)", async () => {
    await bookingPartsService.undo("c1", "b1", "p1", { status: "PAID", method: "BIZUM", paidAt: null });
    expect(postMock).toHaveBeenCalledWith(URL, { expected: { status: "PAID", method: "BIZUM", paidAt: null } });
  });

  it.each(["DEBT", "INVITED"] as const)("una parte %s manda solo el estado", async (status) => {
    await bookingPartsService.undo("c1", "b1", "p1", { status });
    expect(postMock).toHaveBeenCalledWith(URL, { expected: { status } });
  });

  it("devuelve la hoja que contesta el back", async () => {
    await expect(bookingPartsService.undo("c1", "b1", "p1", { status: "DEBT" })).resolves.toEqual({ bookingId: "b1" });
  });
});
