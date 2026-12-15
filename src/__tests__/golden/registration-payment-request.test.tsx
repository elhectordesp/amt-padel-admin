/**
 * Dorados del cuerpo de «Cobrar pareja» y de corregir el cobro (R3, E1): lo que
 * sale hacia `payPair` y `updatePayment`. Cada fila de `PAY_PAIR_ROWS` se hace
 * de dos formas: contra `buildPayPairRequest` (la lógica común) y, si no lleva
 * `today: false`, también en la ventana de hoy (`PayPairModal`), para que lo
 * que se movió a `lib/` mande lo mismo que mandaba. Las dos formas, mismas filas.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/services/admin", () => ({
  adminService: { registrations: { payPair: vi.fn(), transferPayment: vi.fn() } },
  registrationsQK: { list: (tournamentId: string) => ["registrations", tournamentId] },
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
// Los socios a cuyo móvil puede llegar un Bizum (undefined: el módulo Cuentas apagado)
const bizum = vi.hoisted(() => ({ receivers: undefined as { id: string; name: string; active: boolean }[] | undefined }));
vi.mock("@/lib/use-bizum-receivers", () => ({ useBizumReceivers: () => bizum.receivers }));

import PayPairModal from "../../../components/admin/pay-pair-modal";
import { ApiError } from "@/lib/api";
import { adminService } from "@/lib/services/admin";
import { centsToEurosInput, playerShareCents } from "@/lib/utils/payment-methods";
import { pairPlayers, type PaymentPlayer } from "@/lib/utils/registration-pairs";
import { buildPayPairRequest, buildUpdatePaymentRequest } from "@/lib/utils/registration-payment";
import {
  CANCELLED_PAYMENTS, PARTNER_ID, PAY_PAIR_ROWS, REGISTRATION_ID, TITULAR_ID, TOURNAMENT_ID, UPDATE_PAYMENT_ROWS,
  registrationFor, type PayPairRow,
} from "./registration-money-rows";

const METHOD_LABEL = { CASH: "Efectivo", CARD: "Tarjeta", BIZUM: "Bizum", TRANSFER: "Transferencia", OTHER: "Otro" } as const;
const PLAYER_NAME: Record<PaymentPlayer, string> = { titular: "Ana López", partner: "Bea Ruiz" };
const PAID = { registrationId: REGISTRATION_ID, confirmed: true, status: "CONFIRMED" as const };

describe("buildPayPairRequest: el cuerpo de «Cobrar pareja»", () => {
  it.each(PAY_PAIR_ROWS.map((row) => [row.name, row] as const))("%s", (_name, row) => {
    const body = buildPayPairRequest({
      registration: registrationFor(row.registration),
      players: row.action.players,
      method: row.action.method,
      amounts: row.action.amounts,
      receivers: row.action.receivers,
      confirmNewPayment: row.action.confirmNewPayment,
      skip: row.action.skip,
    });
    expect(body).toEqual(row.body);
  });

  it("un lado marcado sin importe no cobra el del otro: falla en vez de adivinar", () => {
    expect(() => buildPayPairRequest({
      registration: registrationFor({ status: "PENDING", paid: "none" }),
      players: ["titular", "partner"], method: "CASH", amounts: { titular: 1500 },
    })).toThrow("Falta el importe del compañero");
  });

  it("los lados traspasados no necesitan importe: se dejan fuera", () => {
    const body = buildPayPairRequest({
      registration: registrationFor({ status: "PENDING", paid: "none" }),
      players: ["titular", "partner"], method: "CASH", amounts: { titular: 1500 }, skip: ["partner"],
    });
    expect(body).toEqual({ players: ["titular"], paymentMethod: "CASH", paidAmountCents: 1500, titularId: TITULAR_ID, partnerId: PARTNER_ID });
  });

  it("`titularId` y `partnerId` van siempre (si la pareja cambió entretanto, el back da 409); sin compañero, no hay `partnerId`", () => {
    for (const row of PAY_PAIR_ROWS) {
      const body = buildPayPairRequest({
        registration: registrationFor(row.registration), players: row.action.players, method: row.action.method, amounts: row.action.amounts,
      });
      expect(body.titularId).toBe(TITULAR_ID);
      expect(body.partnerId).toBe(row.registration.solo ? undefined : PARTNER_ID);
    }
  });

  it("un Bizum sin la lista de móviles (sin Cuentas) no manda ninguno", () => {
    const body = buildPayPairRequest({
      registration: registrationFor({ status: "PENDING", paid: "none" }),
      players: ["titular", "partner"], method: "BIZUM", amounts: { titular: 1500, partner: 1500 },
    });
    expect(body).not.toHaveProperty("bizumPartnerId");
    expect(body).not.toHaveProperty("partnerBizumPartnerId");
  });

  it("con otro método que Bizum, los móviles que sobren no salen", () => {
    const body = buildPayPairRequest({
      registration: registrationFor({ status: "PENDING", paid: "none" }),
      players: ["titular"], method: "CASH", amounts: { titular: 1500 }, receivers: { titular: "s1" },
    });
    expect(body).not.toHaveProperty("bizumPartnerId");
  });
});

describe("PayPairModal (hoy): lo mismo, hecho en la ventana", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    bizum.receivers = undefined;
  });

  /** Hace la fila en la ventana de hoy: marcas, método, móviles del Bizum, importe y «Cobrar». */
  function doRow(row: PayPairRow) {
    bizum.receivers = row.accounts ? [{ id: "s1", name: "Marta", active: true }] : undefined;
    const registration = registrationFor(row.registration);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <PayPairModal registration={registration} tournamentId={TOURNAMENT_ID} clubId="c1" perPlayer={row.perPlayer} onClose={vi.fn()} />
      </QueryClientProvider>,
    );

    // Marcados por defecto los que no han pagado: se desmarca a quien no se cobra
    for (const p of pairPlayers(registration)) {
      if (!p.payment.paid && !row.action.players.includes(p.player)) fireEvent.click(screen.getByRole("checkbox", { name: new RegExp(p.name) }));
    }
    fireEvent.click(screen.getByRole("button", { name: METHOD_LABEL[row.action.method] }));
    for (const [player, receiver] of Object.entries(row.action.receivers ?? {}) as [PaymentPlayer, string | null][]) {
      const group = screen.getByRole("group", { name: `Móvil al que llegó el Bizum de ${PLAYER_NAME[player]}` });
      fireEvent.click(within(group).getByRole("button", { name: receiver === null ? "Club" : "Marta" }));
    }
    // Hoy hay un solo importe por jugador: solo se escribe si no es el de por defecto
    const cents = row.action.amounts[row.action.players[0]]!;
    if (cents !== playerShareCents(registration.category.price)) {
      fireEvent.change(screen.getByLabelText("Importe por jugador"), { target: { value: centsToEurosInput(cents) } });
    }
    fireEvent.click(screen.getByRole("button", { name: /^Cobrar/ }));
  }

  const direct = PAY_PAIR_ROWS.filter((row) => row.today === undefined);
  const viaNotice = PAY_PAIR_ROWS.flatMap((row) => (row.today ? [{ row, ...row.today.conflict }] : []));

  it("hay filas que se hacen en la ventana de hoy y filas que pasan por el aviso", () => {
    expect(direct.length).toBeGreaterThan(8);
    expect(viaNotice.map((v) => v.choose).sort()).toEqual(["anyway", "transfer"]);
  });

  it.each(direct.map((row) => [row.name, row] as const))("%s", async (_name, row) => {
    vi.mocked(adminService.registrations.payPair).mockResolvedValue(PAID);
    doRow(row);
    await waitFor(() => expect(adminService.registrations.payPair).toHaveBeenCalledTimes(1));
    expect(adminService.registrations.payPair).toHaveBeenCalledWith(REGISTRATION_ID, row.body);
  });

  it.each(viaNotice.map((v) => [v.row.name, v] as const))("%s", async (_name, { row, sides, choose }) => {
    // La primera llamada sale como siempre y el back dice que alguien ya pagó en una cancelada
    const payments = CANCELLED_PAYMENTS.filter((p) => sides.includes(p.player as PaymentPlayer));
    vi.mocked(adminService.registrations.payPair)
      .mockRejectedValueOnce(new ApiError("Bea Ruiz ya pagó en una inscripción anulada", 409, "PAYMENT_IN_CANCELLED_REGISTRATION", { cancelledPayments: payments }))
      .mockResolvedValue(PAID);
    vi.mocked(adminService.registrations.transferPayment).mockResolvedValue({});
    doRow(row);

    await waitFor(() => expect(adminService.registrations.payPair).toHaveBeenCalledTimes(1));
    expect(adminService.registrations.payPair).toHaveBeenNthCalledWith(1, REGISTRATION_ID, expect.not.objectContaining({ confirmNewPayment: true }));

    fireEvent.click(await screen.findByRole("button", { name: choose === "transfer" ? "Traspasar ese cobro aquí" : "Cobrar igualmente" }));

    await waitFor(() => expect(adminService.registrations.payPair).toHaveBeenCalledTimes(2));
    expect(adminService.registrations.payPair).toHaveBeenNthCalledWith(2, REGISTRATION_ID, row.body);
    if (choose === "transfer") {
      expect(adminService.registrations.transferPayment).toHaveBeenCalledWith(REGISTRATION_ID, {
        fromRegistrationId: "reg-old", player: "partner", playerId: PARTNER_ID,
      });
    } else {
      expect(adminService.registrations.transferPayment).not.toHaveBeenCalled();
    }
  });
});

describe("buildUpdatePaymentRequest: el cuerpo de corregir el cobro de un jugador", () => {
  it.each(UPDATE_PAYMENT_ROWS.map((row) => [row.name, row] as const))("%s", (_name, row) => {
    expect(buildUpdatePaymentRequest(row.input)).toEqual(row.body);
  });
});
