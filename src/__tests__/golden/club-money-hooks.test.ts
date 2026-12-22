/**
 * Dorados de los hooks del dinero común de R2b (E2), solos y con el aviso de
 * verdad (`notifyPaid` → `toast.undo` en un `<Toaster>` de sonner, con el reloj
 * simulado), sin ninguna pantalla de por medio:
 * - una doble llamada es una sola petición;
 * - el «Deshacer» del aviso deshace a los 9,9 s y a los 10,1 s ya no llama;
 * - un 409 al deshacer recarga y el aviso dice el mensaje del back;
 * - todo cobro y todo «Deshacer» recarga `["club-cash"]` (lección de R2a E1) y el cierre de caja
 *   (`["cash-closure", club]`: lo esperado de cada día cambia con cada cobro).
 *
 * Las tres operaciones son las de los tres hooks: cobrar una deuda
 * (`useDebtPayment.pay`), cobrar un bono (`useVoucherPayment.collect`) y vender
 * un producto (`useSale.sell`). Los servicios están simulados.
 *
 * Con el reloj simulado no sirven `findBy` ni `waitFor` (sondean con
 * setTimeout): se avanza el reloj dentro de `act` y se mira con `getBy`.
 */
import { createElement, type ReactNode } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => createElement("a", { href, ...rest }, children),
}));
const debtsApi = vi.hoisted(() => ({ pay: vi.fn(), undoPayMany: vi.fn() }));
vi.mock("@/lib/services/club-debts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-debts")>()),
  clubDebtsService: debtsApi,
}));
const vouchersApi = vi.hoisted(() => ({ setPayment: vi.fn(), cancel: vi.fn(), customer: { sell: vi.fn() } }));
vi.mock("@/lib/services/club-vouchers", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-vouchers")>()),
  clubVouchersService: vouchersApi,
}));
const shopApi = vi.hoisted(() => ({ sales: { sell: vi.fn(), pay: vi.fn(), cancel: vi.fn() } }));
vi.mock("@/lib/services/shop", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/shop")>()),
  shopService: shopApi,
}));

import { ApiError } from "@/lib/api";
import type { PaymentValues } from "@/components/admin/payment/use-payment-form";
import { notifyPaid } from "@/lib/notify-paid";
import { useDebtPayment } from "@/lib/use-debt-payment";
import { useSale } from "@/lib/use-sale";
import { useVoucherPayment } from "@/lib/use-voucher-payment";
import { PRODUCTS, debtOf, paidDebtsOf, paidVoucherOf, saleOf, voucherOf } from "./club-money-rows";

const T0 = new Date("2026-10-28T10:00:00Z").getTime();
const CLUB_ID = "c1";
const PLACE = "la Caja";
const HREF = "/mi-club/caja";
const CHANGED = new ApiError("Este cobro ha cambiado desde que lo viste: revisa lo cobrado", 409, "PAYMENT_CHANGED");

const values = (totalCents: number): PaymentValues => ({ method: "CASH", lines: [], totalCents });

type Hooks = {
  debts:    ReturnType<typeof useDebtPayment>;
  vouchers: ReturnType<typeof useVoucherPayment>;
  sales:    ReturnType<typeof useSale>;
};
type Outcome = { undo?: () => Promise<unknown> };

interface Operation {
  name: string;
  /** Prepara lo que contesta el back al cobrar. */
  serve: () => void;
  /** Lo que hace la pantalla al tocar «Cobrar» o «Vender». */
  charge: (h: Hooks) => Promise<Outcome>;
  /** La escritura de cobrar (la que no tiene que mandarse dos veces). */
  chargeWrite: () => ReturnType<typeof vi.fn>;
  /** La escritura del «Deshacer» del aviso, y cómo hacer que dé el 409. */
  undoWrite: () => ReturnType<typeof vi.fn>;
  rejectUndo: (error: Error) => void;
}

const OPERATIONS: Operation[] = [
  {
    name: "cobrar una deuda",
    serve: () => {
      debtsApi.pay.mockResolvedValue(paidDebtsOf(["d1"], "CASH"));
      debtsApi.undoPayMany.mockResolvedValue({ undone: 1, totalCents: 600, debts: [debtOf("d1", 600)] });
    },
    charge: (h) => h.debts.pay([debtOf("d1", 600)], values(600)),
    chargeWrite: () => debtsApi.pay,
    undoWrite: () => debtsApi.undoPayMany,
    rejectUndo: (error) => debtsApi.undoPayMany.mockRejectedValue(error),
  },
  {
    name: "cobrar un bono",
    serve: () => {
      vouchersApi.setPayment.mockResolvedValueOnce(paidVoucherOf("CASH")).mockResolvedValue(voucherOf("unpaid"));
    },
    charge: (h) => h.vouchers.collect(voucherOf("unpaid"), values(12000)),
    chargeWrite: () => vouchersApi.setPayment,
    undoWrite: () => vouchersApi.setPayment,
    rejectUndo: (error) => vouchersApi.setPayment.mockRejectedValueOnce(error),
  },
  {
    name: "vender un producto cobrado",
    serve: () => {
      shopApi.sales.sell.mockResolvedValue({ sale: saleOf("paidToday"), stockAfter: 40 });
      shopApi.sales.cancel.mockResolvedValue(saleOf("paidToday", { cancelledAt: "2026-10-28T10:00:05.000Z" }));
    },
    charge: (h) => h.sales.sell({ productId: "p1", quantity: 1, payment: { method: "CASH" } }, PRODUCTS[0]),
    chargeWrite: () => shopApi.sales.sell,
    undoWrite: () => shopApi.sales.cancel,
    rejectUndo: (error) => shopApi.sales.cancel.mockRejectedValue(error),
  },
];

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const hooks = renderHook(
    (): Hooks => ({
      debts: useDebtPayment(CLUB_ID), vouchers: useVoucherPayment(CLUB_ID), sales: useSale(CLUB_ID),
    }),
    { wrapper: ({ children }) => createElement(QueryClientProvider, { client: qc }, children) },
  );
  render(createElement(Toaster));
  return {
    hooks,
    reloaded: () => invalidate.mock.calls.map(([filters]) => (filters as { queryKey: readonly unknown[] }).queryKey),
    clearReloaded: () => invalidate.mockClear(),
  };
}

/** Avanza el reloj (sonner publica cada aviso con un setTimeout de 0). */
function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

/** Deja que acaben las promesas y que sonner pinte lo que venga después. */
async function settle() {
  await act(async () => {});
  advance(0);
}

/** Hace lo que hace una pantalla tras cobrar: el aviso de verdad, con «Deshacer». */
function showNotice(outcome: Outcome) {
  act(() => {
    notifyPaid({ message: "Cobrado: 6,00 €", undo: outcome.undo, href: HREF, hrefLabel: "Abrir la Caja", place: PLACE });
  });
  advance(0);
}

const undoButton = () => screen.getByRole("button", { name: "Deshacer" });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
  vi.resetAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
});

describe.each(OPERATIONS)("Dorados de los hooks del dinero: $name", (op) => {
  it("una doble llamada es una sola petición", async () => {
    op.serve();
    const { hooks } = setup();
    let first!: Promise<Outcome>, second!: Promise<Outcome>;
    act(() => {
      first = op.charge(hooks.result.current);
      second = op.charge(hooks.result.current);
    });
    expect(op.chargeWrite()).toHaveBeenCalledTimes(1);
    await act(async () => {
      await Promise.all([first, second]);
    });
    expect(op.chargeWrite()).toHaveBeenCalledTimes(1);
  });

  it("cobrar recarga la Caja entera (`[\"club-cash\"]`, sin el club) y el cierre de caja, y el «Deshacer» también", async () => {
    op.serve();
    const { hooks, reloaded, clearReloaded } = setup();
    let outcome!: Outcome;
    await act(async () => {
      outcome = await op.charge(hooks.result.current);
    });
    expect(reloaded()).toContainEqual(["club-cash"]);
    expect(reloaded()).toContainEqual(["cash-closure", CLUB_ID]);
    expect(outcome.undo).toBeTypeOf("function");

    clearReloaded();
    await act(() => outcome.undo!() as Promise<void>);
    expect(reloaded()).toContainEqual(["club-cash"]);
    expect(reloaded()).toContainEqual(["cash-closure", CLUB_ID]);
  });

  it("a los 9,9 s el aviso deshace con una sola petición, aunque se toque dos veces", async () => {
    op.serve();
    const { hooks } = setup();
    let outcome!: Outcome;
    await act(async () => {
      outcome = await op.charge(hooks.result.current);
    });
    showNotice(outcome);
    const writesBefore = op.undoWrite().mock.calls.length;

    advance(9_900);
    fireEvent.click(undoButton());
    fireEvent.click(undoButton());
    await settle();

    expect(op.undoWrite().mock.calls.length - writesBefore).toBe(1);
    expect(screen.getByText("Cobro deshecho")).toBeInTheDocument();
  });

  it("a los 10,1 s el aviso ya no llama: dice dónde hacerlo a mano y no deshace", async () => {
    op.serve();
    const { hooks } = setup();
    let outcome!: Outcome;
    await act(async () => {
      outcome = await op.charge(hooks.result.current);
    });
    showNotice(outcome);
    const button = undoButton();
    const writesBefore = op.undoWrite().mock.calls.length;

    advance(10_100);
    fireEvent.click(button);
    await settle();

    expect(op.undoWrite().mock.calls.length).toBe(writesBefore);
    expect(screen.getByText(`Ya no se puede deshacer desde aquí: hazlo desde ${PLACE}`)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Deshacer" })).not.toBeInTheDocument();
  });

  it("un 409 al deshacer recarga lo que se ve y el aviso dice el mensaje del back, con el enlace a la Caja", async () => {
    op.serve();
    const { hooks, reloaded, clearReloaded } = setup();
    let outcome!: Outcome;
    await act(async () => {
      outcome = await op.charge(hooks.result.current);
    });
    showNotice(outcome);
    op.rejectUndo(CHANGED);
    clearReloaded();

    fireEvent.click(undoButton());
    await settle();

    expect(reloaded()).toContainEqual(["club-cash"]);
    expect(screen.getByText(CHANGED.message)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir la Caja" })).toHaveAttribute("href", HREF);
  });
});

describe("Dorados de los hooks del dinero: el 409 de la ventana de cobro", () => {
  it("cobrar rechaza sin recargar ni avisar; `onConflict` recarga, avisa con el mensaje del back y dice que ya está atendido", async () => {
    debtsApi.pay.mockRejectedValue(new ApiError("Alguna deuda ya no está abierta: no se ha cobrado ninguna", 409, "CLUB_DEBT_STATE"));
    const { hooks, reloaded } = setup();
    let error: unknown;
    await act(async () => {
      error = await hooks.result.current.debts.pay([debtOf("d1", 600)], values(600)).catch((e: unknown) => e);
    });
    expect(reloaded()).toEqual([]);
    expect(screen.queryByText(/Alguna deuda ya no está abierta/)).not.toBeInTheDocument();

    let handled = false;
    act(() => {
      handled = hooks.result.current.debts.onConflict(error);
    });
    advance(0);
    expect(handled).toBe(true);
    expect(reloaded()).toContainEqual(["club-cash"]);
    expect(screen.getByText("Alguna deuda ya no está abierta: no se ha cobrado ninguna")).toBeInTheDocument();
  });

  it("un error que no es un conflicto del dinero no lo atiende `onConflict`: lo sigue pintando la ventana", () => {
    const { hooks, reloaded } = setup();
    const down = new ApiError("Sin conexión", 500, "INTERNAL");
    let handled = true;
    act(() => {
      handled = hooks.result.current.vouchers.onConflict(down);
    });
    expect(handled).toBe(false);
    expect(reloaded()).toEqual([]);
  });
});
