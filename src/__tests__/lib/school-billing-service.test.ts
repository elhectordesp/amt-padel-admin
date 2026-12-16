/**
 * Lo que el servicio de cuotas de la escuela manda al back (R4, arreglos de la
 * revisión): el tope de «Cobrar todo lo pendiente» (`expectedTotalCents`) y la
 * cuota de un solo alumno (`clubCustomerId`). Los dos son opcionales: sin ellos
 * el cuerpo es el de siempre, por compatibilidad con el panel que ya hay.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const postMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ api: { post: postMock } }));

import { schoolBillingService } from "@/lib/services/school-billing";

beforeEach(() => {
  postMock.mockReset();
  postMock.mockResolvedValue({ data: {} });
});

describe("fees.payPending", () => {
  it("con el total que se veía, lo manda como tope", async () => {
    await schoolBillingService.fees.payPending("c1", "2026-12", "CASH", "g1", undefined, 13500);
    expect(postMock).toHaveBeenCalledWith("/admin/clubs/c1/school/fees/pay-pending", {
      month: "2026-12",
      paymentMethod: "CASH",
      groupId: "g1",
      expectedTotalCents: 13500,
    });
  });

  it("un tope de 0 también se manda (hay una diferencia entre 0 y no pedir guarda)", async () => {
    await schoolBillingService.fees.payPending("c1", "2026-12", "CASH", undefined, undefined, 0);
    expect(postMock.mock.calls[0][1]).toEqual({ month: "2026-12", paymentMethod: "CASH", expectedTotalCents: 0 });
  });

  it("sin tope, el cuerpo es el de siempre", async () => {
    await schoolBillingService.fees.payPending("c1", "2026-12", "BIZUM", "g1", null);
    expect(postMock).toHaveBeenCalledWith("/admin/clubs/c1/school/fees/pay-pending", {
      month: "2026-12",
      paymentMethod: "BIZUM",
      groupId: "g1",
      bizumPartnerId: null,
    });
  });
});

describe("fees.generate", () => {
  it("con un alumno, manda su id para generar solo su cuota", async () => {
    await schoolBillingService.fees.generate("c1", "2026-11", "g1", "cc-9");
    expect(postMock).toHaveBeenCalledWith("/admin/clubs/c1/school/fees/generate", {
      month: "2026-11",
      groupId: "g1",
      clubCustomerId: "cc-9",
    });
  });

  it("sin alumno, el cuerpo es el de siempre", async () => {
    await schoolBillingService.fees.generate("c1", "2026-11");
    expect(postMock).toHaveBeenCalledWith("/admin/clubs/c1/school/fees/generate", { month: "2026-11" });
  });
});
