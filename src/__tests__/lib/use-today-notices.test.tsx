/**
 * Los datos de los avisos de «Hoy» (spec R1 §2.9): qué se pide y quién ve cada
 * aviso. Los pinta `today-notices.tsx`.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { canAccess, type ClubArea, type ClubStaffRole } from "@/lib/club-permissions";

const state = vi.hoisted(() => ({ accounts: true, roles: ["OWNER"] as string[] | null, known: true }));
vi.mock("@/lib/use-accounts-enabled", () => ({ useAccountsEnabled: () => state.accounts }));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({
    roles: state.roles,
    // Sin saber los roles, `can` lo concede todo (como el de verdad): por eso lo que se pide mira `known`
    can: (area: ClubArea, level: "read" | "write" = "read") =>
      state.roles ? canAccess(state.roles as ClubStaffRole[], area, level) : true,
    known: state.known,
  }),
}));
const api = vi.hoisted(() => ({
  unclosed: vi.fn(),
  warnings: vi.fn(),
  products: vi.fn(),
  attention: vi.fn(),
  amtPlan: vi.fn(),
}));
vi.mock("@/lib/services/cash-closure", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/cash-closure")>()),
  cashClosureService: { unclosed: api.unclosed },
}));
vi.mock("@/lib/services/club-debts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-debts")>()),
  clubDebtsService: { warnings: api.warnings },
}));
vi.mock("@/lib/services/shop", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/shop")>()),
  shopService: { products: { list: api.products } },
}));
vi.mock("@/lib/services/club-reports", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-reports")>()),
  reportsService: { attention: api.attention },
}));
vi.mock("@/lib/services/admin", () => ({ adminService: { clubs: { amtPlan: api.amtPlan } } }));

import {
  UNCLOSED_DAYS_WINDOW, useAccountsAttention, useDebtWarnings, useLowStock, useUnclosedDays,
} from "@/lib/use-today-notices";
import { useAmtFeeOverdue } from "@/components/admin/club-amt-plan-card";

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

const settle = () => new Promise((r) => setTimeout(r, 30));

const product = (over: Record<string, unknown>) => ({
  id: "p", name: "Bolas", priceCents: 500, costCents: null, unitsPerBox: null, minStock: 2,
  active: true, displayOrder: 0, stockTracked: true, stock: 1, lowStock: true, ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  state.accounts = true;
  state.roles = ["OWNER"];
  state.known = true;
});

describe("antes de saber qué puede quien mira", () => {
  it("sin los roles aún (`known` false, `can` lo concede todo): ningún aviso pide nada, ni siquiera a quien después lo vería", async () => {
    state.roles = null;
    state.known = false;
    const hooks = renderHook(
      () => ({
        unclosed: useUnclosedDays("c1"),
        warnings: useDebtWarnings("c1"),
        stock: useLowStock("c1"),
        attention: useAccountsAttention("c1"),
      }),
      { wrapper },
    );
    await settle();
    expect(api.unclosed).not.toHaveBeenCalled();
    expect(api.warnings).not.toHaveBeenCalled();
    expect(api.products).not.toHaveBeenCalled();
    expect(api.attention).not.toHaveBeenCalled();
    expect(hooks.result.current.unclosed.visible).toBe(false);
    expect(hooks.result.current.warnings).toMatchObject({ failed: false, visible: false });
    expect(hooks.result.current.stock.visible).toBe(false);
    expect(hooks.result.current.attention.visible).toBe(false);
  });
});

describe("useUnclosedDays", () => {
  it("con Cuentas y la caja: los días de la ventana de 14", async () => {
    api.unclosed.mockResolvedValue([{ date: "2026-10-26", totalCents: 4500, changedSinceClose: false }]);
    const { result } = renderHook(() => useUnclosedDays("c1"), { wrapper });
    await waitFor(() => expect(result.current.visible).toBe(true));
    expect(api.unclosed).toHaveBeenCalledWith("c1", UNCLOSED_DAYS_WINDOW);
    expect(result.current.days).toHaveLength(1);
  });

  it("sin la caja (entrenador) o sin Cuentas: ni se pide ni se ve", async () => {
    state.roles = ["COACH"];
    const coach = renderHook(() => useUnclosedDays("c1"), { wrapper });
    state.roles = ["OWNER"];
    state.accounts = false;
    const noAccounts = renderHook(() => useUnclosedDays("c1"), { wrapper });
    await settle();
    expect(api.unclosed).not.toHaveBeenCalled();
    expect(coach.result.current.visible).toBe(false);
    expect(noAccounts.result.current.visible).toBe(false);
  });
});

describe("useDebtWarnings", () => {
  it("un fallo es `failed`, no «no hay avisos»; `retry` lo vuelve a pedir", async () => {
    api.warnings.mockRejectedValueOnce(new Error("caída")).mockResolvedValueOnce([
      { id: "d1", name: "Sergio Mora", amountCents: 2000, dayNumber: 7, lastDay: false, concept: "Reserva" },
    ]);
    const { result } = renderHook(() => useDebtWarnings("c1"), { wrapper });
    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current.visible).toBe(false);
    result.current.retry();
    await waitFor(() => expect(result.current.visible).toBe(true));
    expect(result.current.failed).toBe(false);
    expect(result.current.warnings.map((w) => w.id)).toEqual(["d1"]);
  });

  it("sin la caja: ni se pide ni sale el error", async () => {
    state.roles = ["COACH"];
    const { result } = renderHook(() => useDebtWarnings("c1"), { wrapper });
    await settle();
    expect(api.warnings).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ failed: false, visible: false });
  });
});

describe("useLowStock", () => {
  it("solo los activos que se controlan y están bajos; `canEdit` con escritura en ajustes", async () => {
    api.products.mockResolvedValue([
      product({ id: "bajo" }),
      product({ id: "inactivo", active: false }),
      product({ id: "sin-control", stockTracked: false, stock: null }),
      product({ id: "bien", lowStock: false }),
    ]);
    const { result } = renderHook(() => useLowStock("c1"), { wrapper });
    await waitFor(() => expect(result.current.visible).toBe(true));
    expect(result.current.products.map((p) => p.id)).toEqual(["bajo"]);
    expect(result.current.canEdit).toBe(true);
  });

  it("recepción (lee los ajustes, no los cambia): lo ve, sin «Apuntar una compra»", async () => {
    state.roles = ["RECEPTION"];
    api.products.mockResolvedValue([product({ id: "bajo" })]);
    const { result } = renderHook(() => useLowStock("c1"), { wrapper });
    await waitFor(() => expect(result.current.visible).toBe(true));
    expect(result.current.canEdit).toBe(false);
  });

  it("sin leer los ajustes (entrenador): ni se pide ni se ve", async () => {
    state.roles = ["COACH"];
    const { result } = renderHook(() => useLowStock("c1"), { wrapper });
    await settle();
    expect(api.products).not.toHaveBeenCalled();
    expect(result.current.visible).toBe(false);
  });
});

describe("useAccountsAttention", () => {
  it("no cuenta los avisos que la portada ya enseña con su propio bloque", async () => {
    api.attention.mockResolvedValue({
      items: [
        { key: "DEBTS_WARN" }, { key: "UNCLOSED_DAYS" }, { key: "LOW_STOCK" },
        { key: "MISSING_RECEIPTS" }, { key: "OVERDUE_FEES" },
      ],
    });
    const { result } = renderHook(() => useAccountsAttention("c1"), { wrapper });
    await waitFor(() => expect(result.current.visible).toBe(true));
    expect(result.current.count).toBe(2);
    expect(api.attention).toHaveBeenCalledWith("c1");
  });

  it("recepción (no lleva las cuentas del club) y gestor sin Cuentas: no se pide, que el back da 403", async () => {
    state.roles = ["RECEPTION"];
    const reception = renderHook(() => useAccountsAttention("c1"), { wrapper });
    state.roles = ["OWNER"];
    state.accounts = false;
    const noAccounts = renderHook(() => useAccountsAttention("c1"), { wrapper });
    await settle();
    expect(api.attention).not.toHaveBeenCalled();
    expect(reception.result.current).toEqual({ visible: false, count: 0 });
    expect(noAccounts.result.current).toEqual({ visible: false, count: 0 });
  });

  it("solo con los que piden atención fuera de la portada: no se ve", async () => {
    api.attention.mockResolvedValue({ items: [{ key: "DEBTS_WARN" }] });
    const { result } = renderHook(() => useAccountsAttention("c1"), { wrapper });
    await waitFor(() => expect(api.attention).toHaveBeenCalled());
    await settle();
    expect(result.current).toEqual({ visible: false, count: 0 });
  });
});

describe("useAmtFeeOverdue", () => {
  it("al propietario, la cuota vencida", async () => {
    api.amtPlan.mockResolvedValue({ overdue: true, feePaidUntil: null });
    const { result } = renderHook(() => useAmtFeeOverdue("c1"), { wrapper });
    await waitFor(() => expect(result.current.visible).toBe(true));
    expect(result.current.notice).toBe("Cuota pendiente. Escríbenos a info@amtpadel.com");
  });

  it("al gestor, ni se pide ni se avisa (el back le niega el plan)", async () => {
    state.roles = ["MANAGER"];
    const { result } = renderHook(() => useAmtFeeOverdue("c1"), { wrapper });
    await settle();
    expect(api.amtPlan).not.toHaveBeenCalled();
    expect(result.current).toEqual({ visible: false, notice: null });
  });
});
