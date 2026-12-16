/**
 * El aviso de stock bajo de la portada (`ShopLowStockNotice`, M4): los productos activos por
 * debajo de su aviso, y nada si no hay ninguno, si el módulo está apagado o si no se puede leer
 * el catálogo. Salía del test de `AccountsShopSection` (tema anterior).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const shop = vi.hoisted(() => ({ products: { list: vi.fn() } }));
vi.mock("@/lib/services/shop", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/shop")>()),
  shopService: shop,
}));
const flags = vi.hoisted(() => ({ on: true, settingsRead: true, settingsWrite: true }));
vi.mock("@/lib/use-accounts-enabled", () => ({ useAccountsEnabled: () => flags.on }));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({
    roles: null,
    can: (area: string, level = "read") => (area === "settings" ? (level === "write" ? flags.settingsWrite : flags.settingsRead) : true),
  }),
}));

import { ShopLowStockNotice } from "@/components/admin/shop-low-stock-notice";
import type { ShopProduct } from "@/lib/services/shop";

const product = (patch: Partial<ShopProduct> = {}): ShopProduct => ({
  id: "p1", name: "Bolas", priceCents: 600, costCents: 375, unitsPerBox: 24, minStock: null,
  active: true, displayOrder: 0, stockTracked: true, stock: 48, lowStock: false, ...patch,
});
const LIST = [
  product(),
  product({ id: "p2", name: "Grips", priceCents: 300, unitsPerBox: 60, stock: 10, lowStock: true }),
  product({ id: "p3", name: "Cuerdas", active: false, stock: 0, lowStock: true }),
];

const wrap = (ui: React.ReactNode) =>
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>{ui}</QueryClientProvider>);

describe("ShopLowStockNotice (portada)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    flags.on = true;
    flags.settingsRead = true;
    flags.settingsWrite = true;
    shop.products.list.mockResolvedValue(LIST);
  });

  it("avisa de los productos activos por debajo de su aviso; los desactivados no", async () => {
    wrap(<ShopLowStockNotice clubId="c1" />);
    const notice = await screen.findByRole("region", { name: "Stock bajo" });
    expect(within(notice).getByText(/Grips/)).toHaveTextContent("quedan 10");
    expect(within(notice).queryByText(/Cuerdas/)).not.toBeInTheDocument();
    expect(within(notice).queryByText(/Bolas/)).not.toBeInTheDocument();
  });

  it("«Apuntar una compra» lleva a la pestaña Tienda de Cuentas, no a la primera; sin permiso de edición no sale", async () => {
    wrap(<ShopLowStockNotice clubId="c1" />);
    const link = await screen.findByRole("link", { name: "Apuntar una compra en Cuentas" });
    expect(link).toHaveAttribute("href", "/mi-club/cuentas?tab=tienda");

    flags.settingsWrite = false;
    wrap(<ShopLowStockNotice clubId="c1" />);
    await waitFor(() => expect(screen.getAllByRole("region", { name: "Stock bajo" })).toHaveLength(2));
    expect(screen.getAllByRole("link", { name: "Apuntar una compra en Cuentas" })).toHaveLength(1);
  });

  it("un producto sin control de stock no sale en el aviso", async () => {
    shop.products.list.mockResolvedValue([product({ stockTracked: false, stock: null, lowStock: false })]);
    const { container } = wrap(<ShopLowStockNotice clubId="c1" />);
    await waitFor(() => expect(shop.products.list).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("sin nada bajo, con el módulo apagado o sin acceso al catálogo, no pinta nada ni lo pide", async () => {
    shop.products.list.mockResolvedValue([product()]);
    const { container } = wrap(<ShopLowStockNotice clubId="c1" />);
    await waitFor(() => expect(shop.products.list).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();

    vi.clearAllMocks();
    flags.on = false;
    const off = wrap(<ShopLowStockNotice clubId="c1" />);
    expect(off.container).toBeEmptyDOMElement();
    expect(shop.products.list).not.toHaveBeenCalled();
  });
});
