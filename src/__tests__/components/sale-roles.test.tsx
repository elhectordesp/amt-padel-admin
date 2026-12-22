/**
 * Quién ve «Vender» y qué puede vender (R2b E3): con los permisos de verdad
 * (`useClubAccess` sobre la tabla de `club-permissions`), no simulados. Escribir
 * en la caja (propietario, gestor y recepción) da «Vender»; con el módulo
 * Cuentas encendido, también productos; apagado, solo bonos. Torneos,
 * Resultados y Entrenador no ven el botón. Dentro de una reserva, solo productos.
 */
import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ClubStaffRole } from "@/lib/club-permissions";

// `gap`: como el de verdad, el rol sale del token tras el primer pintado de cada componente (en ese primer pintado, ni rol ni club)
const gap = vi.hoisted(() => ({ on: false }));
vi.mock("@/lib/use-role", async () => {
  const { useEffect, useState } = await import("react");
  return {
    useRole: () => {
      const [read, setRead] = useState(!gap.on);
      useEffect(() => {
        setRead(true);
      }, []);
      return read ? { role: "club", clubId: "c1" } : { role: null, clubId: null };
    },
    isClub: (role: string) => role === "club",
  };
});
const me = vi.hoisted(() => ({ data: undefined as Record<string, unknown> | undefined }));
vi.mock("@/lib/use-me", () => ({ useMe: () => me }));
const admin = vi.hoisted(() => ({ clubs: { findOne: vi.fn() } }));
vi.mock("@/lib/services/admin", () => ({ adminService: admin }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn(), undo: vi.fn() } }));
const shop = vi.hoisted(() => ({ products: { list: vi.fn() }, sales: { list: vi.fn(), sell: vi.fn(), pay: vi.fn(), cancel: vi.fn() } }));
vi.mock("@/lib/services/shop", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/shop")>()),
  shopService: shop,
}));
const accounts = vi.hoisted(() => ({ partners: { list: vi.fn() } }));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: accounts,
}));
const vouchers = vi.hoisted(() => ({ types: { list: vi.fn() }, customer: { sell: vi.fn() }, setPayment: vi.fn(), cancel: vi.fn() }));
vi.mock("@/lib/services/club-vouchers", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-vouchers")>()),
  clubVouchersService: vouchers,
}));
vi.mock("@/lib/services/club-customers", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-customers")>()),
  clubCustomersService: { list: vi.fn().mockResolvedValue({ items: [], total: 0 }), create: vi.fn() },
}));

import { BookingSales } from "@/components/admin/sale/booking-sales";
import { SellButton } from "@/components/admin/sale/sell-button";

const ROLES: ClubStaffRole[] = ["OWNER", "MANAGER", "RECEPTION", "TOURNAMENTS", "RESULTS", "COACH"];
const SELLERS: ClubStaffRole[] = ["OWNER", "MANAGER", "RECEPTION"];

function as(role: ClubStaffRole, accountsEnabled: boolean) {
  me.data = { id: "staff", name: "Equipo", activeClubId: "c1", clubs: [{ clubId: "c1", clubName: "Club", roles: [role] }] };
  admin.clubs.findOne.mockResolvedValue({ id: "c1", name: "Club", timezone: "Europe/Madrid", accountsEnabled, treasuryEnabled: false });
}

function renderUi(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const user = userEvent.setup();
  render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
  return user;
}

beforeAll(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {},
  }));
});
afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  vi.clearAllMocks();
  gap.on = false;
  shop.products.list.mockResolvedValue([]);
  shop.sales.list.mockResolvedValue([]);
  vouchers.types.list.mockResolvedValue([]);
  accounts.partners.list.mockResolvedValue([]);
});

describe("«Vender» según el rol, con Cuentas encendido", () => {
  it.each(ROLES)("%s", async (role) => {
    as(role, true);
    const user = renderUi(<SellButton clubId="c1" />);
    if (!SELLERS.includes(role)) {
      // Sin escritura en la caja no hay botón, ni mientras llega el club ni después
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(screen.queryByRole("button", { name: "Vender" })).not.toBeInTheDocument();
      return;
    }
    await user.click(screen.getByRole("button", { name: "Vender" }));
    expect(await screen.findByRole("tab", { name: "Productos" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Bonos" })).toBeInTheDocument();
  });
});

describe("«Vender» según el rol, con Cuentas apagado", () => {
  it.each(ROLES)("%s", async (role) => {
    as(role, false);
    const user = renderUi(<SellButton clubId="c1" />);
    if (!SELLERS.includes(role)) {
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(screen.queryByRole("button", { name: "Vender" })).not.toBeInTheDocument();
      return;
    }
    // Solo bonos: sin pestañas y sin pedir los productos
    await user.click(screen.getByRole("button", { name: "Vender" }));
    expect(await screen.findByRole("dialog", { name: "Vender" })).toBeInTheDocument();
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(shop.products.list).not.toHaveBeenCalled();
    expect(vouchers.types.list).toHaveBeenCalledWith("c1");
  });
});

describe("«Vender en esta reserva» según el rol", () => {
  it("con Cuentas apagado no pide las ventas ni siquiera quien lee la caja", async () => {
    as("OWNER", false);
    renderUi(<BookingSales clubId="c1" bookingId="b1" status="CONFIRMED" onChanged={vi.fn()} />);
    await waitFor(() => expect(admin.clubs.findOne).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(shop.sales.list).not.toHaveBeenCalled();
    expect(screen.queryByText("Tienda")).not.toBeInTheDocument();
  });

  it("el entrenador, con Cuentas ya en la caché y su rol aún sin leer (el primer pintado): no pide las ventas", async () => {
    as("COACH", true);
    gap.on = true;
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    qc.setQueryData(["my-club", "c1"], { id: "c1", name: "Club", timezone: "Europe/Madrid", accountsEnabled: true, treasuryEnabled: false });
    render(
      <QueryClientProvider client={qc}>
        <BookingSales clubId="c1" bookingId="b1" status="CONFIRMED" onChanged={vi.fn()} />
      </QueryClientProvider>,
    );
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(shop.sales.list).not.toHaveBeenCalled();
    expect(screen.queryByText("Tienda")).not.toBeInTheDocument();
  });

  it.each(ROLES)("%s", async (role) => {
    as(role, true);
    shop.sales.list.mockResolvedValue([]);
    const user = renderUi(<BookingSales clubId="c1" bookingId="b1" status="CONFIRMED" onChanged={vi.fn()} />);
    if (!SELLERS.includes(role)) {
      // Sin leer la caja las ventas no son suyas (el back da 403): ni se piden ni se ve la sección
      await waitFor(() => expect(admin.clubs.findOne).toHaveBeenCalled());
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(shop.sales.list).not.toHaveBeenCalled();
      expect(screen.queryByText("Tienda")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Vender en esta reserva" })).not.toBeInTheDocument();
      return;
    }
    await user.click(await screen.findByRole("button", { name: "Vender en esta reserva" }));
    // Dentro de una reserva, solo productos
    expect(await screen.findByRole("dialog", { name: "Vender en esta reserva" })).toBeInTheDocument();
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(vouchers.types.list).not.toHaveBeenCalled();
  });
});
