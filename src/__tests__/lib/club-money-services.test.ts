/**
 * Servicios del dinero de R2b: deshacer deudas por lotes con guarda
 * (`undoPayMany`) y la guarda obligatoria al cobrar o quitar el cobro de un
 * bono (`setPayment` con `expected`).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const postMock = vi.hoisted(() => vi.fn());
const patchMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ api: { post: postMock, patch: patchMock } }));

import { clubDebtsService } from "@/lib/services/club-debts";
import { clubVouchersService } from "@/lib/services/club-vouchers";
import { shopService } from "@/lib/services/shop";

beforeEach(() => {
  postMock.mockReset();
  patchMock.mockReset();
});

describe("clubDebtsService.undoPayMany", () => {
  it("manda el lote con lo que se vio de cada cobro a /accounts/debts/undo-pay y devuelve el resultado", async () => {
    const answer = { undone: 2, totalCents: 1800, debts: [{ id: "d1" }, { id: "d2" }] };
    postMock.mockResolvedValue({ data: answer });
    const debts = [
      { debtId: "d1", expected: { method: "CASH" as const, paidAt: "2026-12-15T09:30:00.000Z" } },
      { debtId: "d2", expected: { method: "BIZUM" as const, paidAt: null, bizumPartnerId: null } },
    ];

    await expect(clubDebtsService.undoPayMany("c1", debts)).resolves.toBe(answer);
    expect(postMock).toHaveBeenCalledTimes(1);
    expect(postMock).toHaveBeenCalledWith("/admin/clubs/c1/accounts/debts/undo-pay", { debts });
  });

  it("un error del back (409 del lote) sale tal cual, sin tragarlo", async () => {
    const conflict = Object.assign(new Error("Este cobro ha cambiado desde que lo viste: revisa las deudas"), { code: "PAYMENT_CHANGED" });
    postMock.mockRejectedValue(conflict);
    await expect(clubDebtsService.undoPayMany("c1", [{ debtId: "d1", expected: { method: "CASH", paidAt: null } }])).rejects.toBe(conflict);
  });

  it("cobrar sigue mandando solo lo de siempre", async () => {
    postMock.mockResolvedValue({ data: { paid: 1, totalCents: 600, debts: [] } });
    await clubDebtsService.pay("c1", { debtIds: ["d1"], method: "BIZUM", bizumPartnerId: "s1" });
    expect(postMock).toHaveBeenCalledWith("/admin/clubs/c1/accounts/debts/pay", { debtIds: ["d1"], method: "BIZUM", bizumPartnerId: "s1" });
  });
});

describe("clubVouchersService.setPayment", () => {
  beforeEach(() => patchMock.mockResolvedValue({ data: { id: "v1" } }));

  it("la guarda va siempre en el cuerpo, con el método y el receptor del Bizum si lo hay", async () => {
    const expected = { method: "PENDING" as const };
    await clubVouchersService.setPayment("c1", "v1", "CASH", undefined, expected);
    expect(patchMock).toHaveBeenLastCalledWith("/admin/clubs/c1/vouchers/v1/payment", { method: "CASH", expected });
    await clubVouchersService.setPayment("c1", "v1", "BIZUM", "s1", expected);
    expect(patchMock).toHaveBeenLastCalledWith("/admin/clubs/c1/vouchers/v1/payment", { method: "BIZUM", bizumPartnerId: "s1", expected });
    await clubVouchersService.setPayment("c1", "v1", "BIZUM", null, expected);
    expect(patchMock).toHaveBeenLastCalledWith("/admin/clubs/c1/vouchers/v1/payment", { method: "BIZUM", bizumPartnerId: null, expected });
    await clubVouchersService.setPayment("c1", "v1", "PENDING", undefined, expected);
    expect(patchMock).toHaveBeenLastCalledWith("/admin/clubs/c1/vouchers/v1/payment", { method: "PENDING", expected });
    expect(patchMock).toHaveBeenCalledTimes(4);
    for (const [, body] of patchMock.mock.calls) expect(body).toHaveProperty("expected", expected);
  });

  it("cobrar solo si sigue sin cobrar: expected PENDING como quinto parámetro", async () => {
    await clubVouchersService.setPayment("c1", "v1", "CARD", undefined, { method: "PENDING" });
    expect(patchMock).toHaveBeenCalledWith("/admin/clubs/c1/vouchers/v1/payment", { method: "CARD", expected: { method: "PENDING" } });
  });

  it("cobrar por Bizum a un socio con la guarda: el receptor y la guarda juntos", async () => {
    await clubVouchersService.setPayment("c1", "v1", "BIZUM", "s1", { method: "PENDING" });
    expect(patchMock).toHaveBeenCalledWith("/admin/clubs/c1/vouchers/v1/payment", {
      method: "BIZUM", bizumPartnerId: "s1", expected: { method: "PENDING" },
    });
  });

  it("quitar el cobro con el cobro que se ve (método, fecha y receptor)", async () => {
    const expected = { method: "BIZUM" as const, paidAt: "2026-12-15T09:30:00.000Z", bizumPartnerId: "s1" };
    await clubVouchersService.setPayment("c1", "v1", "PENDING", undefined, expected);
    expect(patchMock).toHaveBeenCalledWith("/admin/clubs/c1/vouchers/v1/payment", { method: "PENDING", expected });
  });

  it("un cobro sin fecha va con paidAt null: la guarda no lo cambia", async () => {
    await clubVouchersService.setPayment("c1", "v1", "PENDING", undefined, { method: "CASH", paidAt: null });
    expect(patchMock.mock.calls[0][1]).toEqual({ method: "PENDING", expected: { method: "CASH", paidAt: null } });
  });
});

describe("shopService.sales.pay", () => {
  it("cobra una venta pendiente con el método y, si lo hay, el receptor del Bizum", async () => {
    postMock.mockResolvedValue({ data: { id: "sl1" } });
    await shopService.sales.pay("c1", "sl1", { method: "BIZUM", bizumPartnerId: null });
    expect(postMock).toHaveBeenCalledWith("/admin/clubs/c1/accounts/sales/sl1/pay", { method: "BIZUM", bizumPartnerId: null });
  });
});
