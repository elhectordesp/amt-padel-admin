/**
 * Dorados del reparto de un cobro entre las cuotas de un alumno (R4, E0;
 * contrato §7): `allocateFeePayment` y `pendingFeesOf` (`school-billing.ts`),
 * que ya existían. Es lo que la ventana «Cobrar al alumno» enseña antes de
 * cobrar y lo que hace el back con `fees/collect` (`allocatePayment`: la más
 * antigua primero, y si el importe pasa de lo pendiente, 400 SCHOOL_FEE_OVERPAID).
 * Cifras en céntimos fijas.
 */
import { describe, it, expect } from "vitest";
import { allocateFeePayment, pendingFeesOf } from "@/lib/utils/school-billing";
import type { SchoolFee } from "@/types/school-billing";

/** Tres cuotas de Marta con algo pendiente, ya en el orden en que se cobran. */
const PENDING = [
  { id: "nov", pendingCents: 4500 },
  { id: "dic", pendingCents: 4500 },
  { id: "ene", pendingCents: 8000 },
];

describe("allocateFeePayment: el reparto", () => {
  it.each<[string, number, ReturnType<typeof allocateFeePayment>]>([
    [
      "justo la primera: se cobra la más antigua y nada más",
      4500,
      { shares: [{ feeId: "nov", amountCents: 4500 }], changeCents: 0 },
    ],
    [
      "más que la primera: lo que sobra va a la siguiente, a medias",
      6000,
      { shares: [{ feeId: "nov", amountCents: 4500 }, { feeId: "dic", amountCents: 1500 }], changeCents: 0 },
    ],
    [
      "menos que la primera: una parte de la más antigua",
      2000,
      { shares: [{ feeId: "nov", amountCents: 2000 }], changeCents: 0 },
    ],
    [
      "todo lo que debe: las tres enteras y ningún cambio (el máximo)",
      17000,
      {
        shares: [
          { feeId: "nov", amountCents: 4500 },
          { feeId: "dic", amountCents: 4500 },
          { feeId: "ene", amountCents: 8000 },
        ],
        changeCents: 0,
      },
    ],
    [
      "más de lo que debe: se cobra lo que debe y el resto es cambio",
      20000,
      {
        shares: [
          { feeId: "nov", amountCents: 4500 },
          { feeId: "dic", amountCents: 4500 },
          { feeId: "ene", amountCents: 8000 },
        ],
        changeCents: 3000,
      },
    ],
    ["importe 0: no se cobra nada", 0, { shares: [], changeCents: 0 }],
    ["un céntimo: una parte mínima de la más antigua", 1, { shares: [{ feeId: "nov", amountCents: 1 }], changeCents: 0 }],
  ])("%s", (_name, amountCents, expected) => {
    expect(allocateFeePayment(PENDING, amountCents)).toEqual(expected);
  });

  it("una sola cuota: una parte, la cuota entera o más de lo que falta (cambio)", () => {
    const one = [{ id: "nov", pendingCents: 4500 }];
    expect(allocateFeePayment(one, 3000)).toEqual({ shares: [{ feeId: "nov", amountCents: 3000 }], changeCents: 0 });
    expect(allocateFeePayment(one, 4500)).toEqual({ shares: [{ feeId: "nov", amountCents: 4500 }], changeCents: 0 });
    expect(allocateFeePayment(one, 5000)).toEqual({ shares: [{ feeId: "nov", amountCents: 4500 }], changeCents: 500 });
  });

  it("lo cobrado más el cambio es siempre lo que se entrega", () => {
    for (const given of [0, 1, 4499, 4500, 4501, 9000, 16999, 17000, 17001, 50000]) {
      const { shares, changeCents } = allocateFeePayment(PENDING, given);
      expect(shares.reduce((sum, s) => sum + s.amountCents, 0) + changeCents).toBe(given);
    }
  });

  it("nunca cobra a una cuota más de lo que le falta", () => {
    for (const given of [1, 5000, 9000, 17000, 30000]) {
      for (const share of allocateFeePayment(PENDING, given).shares) {
        const fee = PENDING.find((f) => f.id === share.feeId);
        expect(share.amountCents).toBeLessThanOrEqual(fee?.pendingCents ?? 0);
        expect(share.amountCents).toBeGreaterThan(0);
      }
    }
  });

  it("una cuota sin nada pendiente no recibe nada y no corta el reparto", () => {
    const withPaid = [{ id: "oct", pendingCents: 0 }, ...PENDING];
    expect(allocateFeePayment(withPaid, 4500)).toEqual({ shares: [{ feeId: "nov", amountCents: 4500 }], changeCents: 0 });
  });

  it("un importe negativo no cobra nada ni inventa cambio", () => {
    expect(allocateFeePayment(PENDING, -100)).toEqual({ shares: [], changeCents: 0 });
  });

  it("sin cuotas pendientes, todo es cambio", () => {
    expect(allocateFeePayment([], 3000)).toEqual({ shares: [], changeCents: 3000 });
  });
});

describe("pendingFeesOf: las cuotas que se cobran, en el orden del reparto", () => {
  const fee = (id: string, month: string, groupName: string, patch: Partial<SchoolFee> = {}) =>
    ({ id, month, groupName, status: "PENDING", pendingCents: 4500, ...patch }) as SchoolFee;

  it("de la más antigua a la más nueva, y dentro del mes, por grupo (con tildes) y por id", () => {
    const fees = [
      fee("c", "2026-12", "Iniciación"),
      fee("b", "2026-11", "Óptimo"),
      fee("a", "2026-11", "Avanzado"),
      fee("d", "2026-11", "Avanzado"),
    ];
    expect(pendingFeesOf(fees).map((f) => f.id)).toEqual(["a", "d", "b", "c"]);
  });

  it("deja fuera las anuladas y las que no deben nada", () => {
    const fees = [
      fee("x", "2026-10", "Iniciación", { status: "CANCELLED" }),
      fee("y", "2026-10", "Avanzado", { status: "PAID", pendingCents: 0 }),
      fee("z", "2026-11", "Iniciación"),
    ];
    expect(pendingFeesOf(fees).map((f) => f.id)).toEqual(["z"]);
  });

  it("una parcial y una atrasada cuentan por lo que les falta", () => {
    const fees = [
      fee("p", "2026-11", "Iniciación", { status: "PARTIAL", pendingCents: 2500 }),
      fee("o", "2026-10", "Iniciación", { status: "OVERDUE", pendingCents: 4500 }),
    ];
    const pending = pendingFeesOf(fees);
    expect(pending.map((f) => [f.id, f.pendingCents])).toEqual([["o", 4500], ["p", 2500]]);
    expect(allocateFeePayment(pending, 5000)).toEqual({
      shares: [{ feeId: "o", amountCents: 4500 }, { feeId: "p", amountCents: 500 }],
      changeCents: 0,
    });
  });
});
