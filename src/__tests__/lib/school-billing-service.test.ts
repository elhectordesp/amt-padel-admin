/**
 * Lo que el servicio de cuotas de la escuela manda al back (R4, arreglos de la
 * revisión): la guarda de «Cobrar todo lo pendiente» (`expectedTotalCents` y
 * `expectedFees`, siempre en el cuerpo) y la cuota de un solo alumno
 * (`clubCustomerId`, opcional: sin él el cuerpo es el de siempre).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const postMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ api: { post: postMock } }));

import { schoolBillingService } from "@/lib/services/school-billing";
import type { ExpectedPendingFee } from "@/types/school-billing";

beforeEach(() => {
  postMock.mockReset();
  postMock.mockResolvedValue({ data: {} });
});

const SEEN: ExpectedPendingFee[] = [
  { feeId: "f1", pendingCents: 4500 },
  { feeId: "f2", pendingCents: 9000 },
];

describe("fees.payPending", () => {
  it("con lo que se veía, manda el total y la lista de cuotas con lo que falta de cada una", async () => {
    await schoolBillingService.fees.payPending("c1", "2026-12", "CASH", "g1", undefined, 13500, SEEN);
    expect(postMock).toHaveBeenCalledWith("/admin/clubs/c1/school/fees/pay-pending", {
      month: "2026-12",
      paymentMethod: "CASH",
      groupId: "g1",
      expectedTotalCents: 13500,
      expectedFees: [
        { feeId: "f1", pendingCents: 4500 },
        { feeId: "f2", pendingCents: 9000 },
      ],
    });
  });

  it("un tope de 0 y una lista vacía también se mandan, no se omiten", async () => {
    await schoolBillingService.fees.payPending("c1", "2026-12", "CASH", undefined, undefined, 0, []);
    expect(postMock.mock.calls[0][1]).toEqual({
      month: "2026-12", paymentMethod: "CASH", expectedTotalCents: 0, expectedFees: [],
    });
  });

  it("con Bizum, el receptor (null: la cuenta del club) va junto a la guarda", async () => {
    await schoolBillingService.fees.payPending("c1", "2026-12", "BIZUM", "g1", null, 13500, SEEN);
    expect(postMock).toHaveBeenCalledWith("/admin/clubs/c1/school/fees/pay-pending", {
      month: "2026-12",
      paymentMethod: "BIZUM",
      groupId: "g1",
      bizumPartnerId: null,
      expectedTotalCents: 13500,
      expectedFees: SEEN,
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
