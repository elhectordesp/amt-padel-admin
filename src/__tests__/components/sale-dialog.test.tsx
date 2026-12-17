/**
 * La ventana de venta de A, pestaña «Productos» (R2b E3, spec §4.19): los
 * productos activos en tarjetas, la cantidad, el aviso de stock, quién compra
 * (selector de persona, con nombre sin ficha) y cómo se cobra (la ventana de
 * cobro de R2a: un toque en «Efectivo» cobra; «Queda a deber» pide persona).
 * Los mismos casos que tenía `shop-sell-dialog.test.tsx` (ya borrado), con los
 * controles de A, más el aviso con «Deshacer», el doble toque, los estados y la
 * venta dentro de una reserva.
 */
import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const flags = vi.hoisted(() => ({ on: true, cashWrite: true, accountsWrite: true, settingsWrite: true }));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({
    roles: null,
    known: true,
    can: (area: string, level = "read") =>
      area === "cash" ? flags.cashWrite
      : area === "accounts" && level === "write" ? flags.accountsWrite
      : area === "settings" && level === "write" ? flags.settingsWrite
      : true,
  }),
}));
vi.mock("@/lib/use-accounts-enabled", () => ({
  useAccountsEnabled: () => flags.on,
  useClubAccounts: () => ({ on: flags.on, treasuryOn: false, known: true, isError: false, refetch: vi.fn() }),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn(), undo: vi.fn() } }));
const shop = vi.hoisted(() => ({ products: { list: vi.fn() }, sales: { sell: vi.fn(), cancel: vi.fn(), pay: vi.fn(), list: vi.fn() } }));
vi.mock("@/lib/services/shop", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/shop")>()),
  shopService: shop,
}));
const accounts = vi.hoisted(() => ({ partners: { list: vi.fn() } }));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: accounts,
}));
const customers = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn() }));
vi.mock("@/lib/services/club-customers", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-customers")>()),
  clubCustomersService: customers,
}));
const vouchers = vi.hoisted(() => ({ types: { list: vi.fn() }, customer: { sell: vi.fn() }, setPayment: vi.fn(), cancel: vi.fn() }));
vi.mock("@/lib/services/club-vouchers", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-vouchers")>()),
  clubVouchersService: vouchers,
}));

import { SaleDialog, type SaleDialogProps } from "@/components/admin/sale/sale-dialog";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";
import type { ClubCustomer } from "@/lib/services/club-customers";
import type { ShopProduct, ShopSale } from "@/lib/services/shop";

const product = (patch: Partial<ShopProduct> = {}): ShopProduct => ({
  id: "p1", name: "Bolas", priceCents: 600, costCents: null, unitsPerBox: 24, minStock: null,
  active: true, displayOrder: 0, stockTracked: true, stock: 48, lowStock: false, ...patch,
});
const PRODUCTS = [
  product(),
  product({ id: "p2", name: "Grips", priceCents: 300, unitsPerBox: 60, stock: 70 }),
  product({ id: "p3", name: "Viejo", active: false }),
];
const sold = (patch: Partial<ShopSale> = {}): ShopSale =>
  ({ id: "s1", productName: "Bolas", quantity: 1, unitPriceCents: 600, amountCents: 600, status: "PAID", paymentMethod: "CASH", ...patch }) as ShopSale;
const HUGO = {
  id: "cc1", name: "Hugo", phone: null, email: null, archivedAt: null, hasAccount: true, isMember: false, isMinor: false,
} as ClubCustomer;

function renderDialog(props: Partial<SaleDialogProps> = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const user = userEvent.setup();
  const onClose = vi.fn();
  const onSold = vi.fn();
  render(
    <QueryClientProvider client={qc}>
      <SaleDialog open clubId="c1" onClose={onClose} onSold={onSold} {...props} />
    </QueryClientProvider>,
  );
  return { user, onClose, onSold };
}

const pickProduct = async (user: ReturnType<typeof userEvent.setup>, name: string) =>
  user.click(await screen.findByRole("button", { name: new RegExp(name) }));
const method = (name: string) => screen.getByRole("radio", { name });
const footer = (name: string | RegExp) => screen.getByRole("button", { name });
const lastUndo = () => vi.mocked(toast.undo).mock.calls.at(-1)![0];

/** Escribe un nombre en el selector de persona y elige «Usar "…" sin ficha». */
async function pickFreeName(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.type(screen.getByRole("combobox", { name: /Cliente/ }), name);
  await user.click(await screen.findByRole("option", { name: `Usar "${name}" sin ficha` }));
}

/** Busca a Hugo en el selector de persona y lo elige. */
async function pickHugo(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByRole("combobox", { name: /Cliente/ }), "Hu");
  await user.click(await screen.findByRole("option", { name: /Hugo/ }));
}

beforeAll(() => {
  // jsdom no trae matchMedia (el PC: ventanas centradas)
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {},
  }));
});
afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  vi.clearAllMocks();
  flags.on = true;
  flags.cashWrite = true;
  flags.accountsWrite = true;
  flags.settingsWrite = true;
  shop.products.list.mockResolvedValue(PRODUCTS);
  shop.sales.sell.mockResolvedValue({ sale: sold(), stockAfter: 47 });
  shop.sales.cancel.mockResolvedValue(sold({ cancelledAt: "2026-11-20T11:00:00.000Z" }));
  accounts.partners.list.mockResolvedValue([
    { id: "m1", name: "Marta", active: true },
    { id: "m2", name: "Baja", active: false },
  ]);
  customers.list.mockResolvedValue({ items: [HUGO], total: 1, page: 1, pageSize: 6 });
  vouchers.types.list.mockResolvedValue([]);
});

describe("SaleDialog · productos", () => {
  it("solo ofrece los productos activos, con su precio y lo que queda", async () => {
    renderDialog();
    const bolas = await screen.findByRole("button", { name: /Bolas/ });
    expect(bolas).toHaveTextContent("6,00");
    expect(bolas).toHaveTextContent("Quedan 48");
    expect(screen.getByRole("button", { name: /Grips/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Viejo/ })).not.toBeInTheDocument();
  });

  it("el stock por debajo del mínimo sale en aviso: «Quedan 3» y «Sin stock»", async () => {
    shop.products.list.mockResolvedValue([product({ stock: 3 }), product({ id: "p2", name: "Grips", stock: 0 })]);
    renderDialog();
    expect(await screen.findByRole("button", { name: /Bolas/ })).toHaveTextContent("Quedan 3");
    expect(screen.getByText("Quedan 3")).toHaveClass("text-warning");
    expect(screen.getByRole("button", { name: /Grips/ })).toHaveTextContent("Sin stock");
  });

  it("sin producto elegido, el botón principal responde: dice que falta el producto, no manda nada y lleva el foco ahí", async () => {
    const { user } = renderDialog();
    await screen.findByRole("button", { name: /Bolas/ });
    await user.click(footer("Cobrar"));
    expect(screen.getByText("Elige un producto")).toBeInTheDocument();
    expect(shop.sales.sell).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /Bolas/ })).toHaveFocus();
    // Elegir uno quita el aviso
    await pickProduct(user, "Bolas");
    expect(screen.queryByText("Elige un producto")).not.toBeInTheDocument();
  });

  it("cobra en efectivo con un toque: la cantidad con + y −, el aviso con «Deshacer» y, al deshacer, anula con el motivo fijo", async () => {
    shop.sales.sell.mockResolvedValue({ sale: sold({ quantity: 2, amountCents: 1200 }), stockAfter: 47 });
    const { user, onClose, onSold } = renderDialog();
    await pickProduct(user, "Bolas");
    await user.click(screen.getByRole("button", { name: "Una más" }));
    await user.click(screen.getByRole("button", { name: "Una más" }));
    await user.click(screen.getByRole("button", { name: "Una menos" }));
    expect(within(screen.getByRole("group", { name: "Cantidad" })).getByText("2")).toBeInTheDocument();
    expect(screen.getByText("Total a cobrar").nextSibling).toHaveTextContent("12,00 €");

    await user.click(method("Efectivo"));

    await waitFor(() =>
      expect(shop.sales.sell).toHaveBeenCalledWith("c1", { productId: "p1", quantity: 2, payment: { method: "CASH" } }),
    );
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onSold).toHaveBeenCalled();
    expect(toast.warning).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.undo).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Vendido: 2 × Bolas · 12,00 € en efectivo", doneText: "Venta anulada", href: "/caja" }),
    );
    await lastUndo().onUndo();
    expect(shop.sales.cancel).toHaveBeenCalledWith("c1", "s1", "Deshecha desde el aviso");
  });

  it("el aviso enseña el importe que devolvió el servidor, no el calculado", async () => {
    shop.sales.sell.mockResolvedValue({ sale: sold({ quantity: 2, amountCents: 1150 }), stockAfter: 47 });
    const { user } = renderDialog();
    await pickProduct(user, "Bolas");
    await user.click(method("Tarjeta"));
    await waitFor(() => expect(toast.undo).toHaveBeenCalled());
    expect(lastUndo().message).toBe("Vendido: 2 × Bolas · 11,50 € con tarjeta");
  });

  it("avisa antes de vender si queda poco o no queda, y deja vender igual", async () => {
    shop.products.list.mockResolvedValue([product({ stock: 25 }), product({ id: "p2", name: "Grips", stock: 0 })]);
    const { user } = renderDialog();
    await pickProduct(user, "Bolas");
    await user.click(screen.getByRole("button", { name: "Una más" }));
    expect(screen.getByText(/Stock bajo: quedarán 23/)).toBeInTheDocument();

    await pickProduct(user, "Grips");
    expect(screen.getByText(/Sin stock según el recuento/)).toBeInTheDocument();
    await user.click(method("Tarjeta"));
    await waitFor(() => expect(shop.sales.sell).toHaveBeenCalled());
  });

  it("un producto sin control de stock no avisa ni antes ni después de vender", async () => {
    shop.products.list.mockResolvedValue([product({ stockTracked: false, stock: null })]);
    shop.sales.sell.mockResolvedValue({ sale: sold(), stockAfter: null });
    const { user } = renderDialog();
    await pickProduct(user, "Bolas");
    expect(screen.queryByText(/Sin stock|Quedan|Stock bajo/)).not.toBeInTheDocument();
    await user.click(method("Tarjeta"));
    await waitFor(() => expect(shop.sales.sell).toHaveBeenCalled());
    await waitFor(() => expect(toast.undo).toHaveBeenCalled());
    expect(toast.warning).not.toHaveBeenCalled();
  });

  it("tras vender sin stock, el aviso dice lo que devuelve el back", async () => {
    shop.sales.sell.mockResolvedValue({ sale: sold(), stockAfter: -1 });
    const { user } = renderDialog();
    await pickProduct(user, "Bolas");
    await user.click(method("Efectivo"));
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining("sin stock")));
  });

  it("Bizum: pregunta a qué móvil llegó (solo socios activos) y manda el socio o null para el club", async () => {
    const { user } = renderDialog();
    await pickProduct(user, "Grips");
    await user.click(await screen.findByRole("radio", { name: "Bizum" }));
    // Elegir Bizum no cobra: falta el móvil
    expect(shop.sales.sell).not.toHaveBeenCalled();
    expect(await screen.findByRole("radio", { name: "Marta" })).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Baja" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Móvil del club" }));

    await waitFor(() =>
      expect(shop.sales.sell).toHaveBeenCalledWith("c1", {
        productId: "p2", quantity: 1, payment: { method: "BIZUM", bizumPartnerId: null },
      }),
    );
    await waitFor(() => expect(toast.undo).toHaveBeenCalled());
    expect(lastUndo().message).toBe("Vendido: 1 × Bolas · 6,00 € por Bizum al móvil del club");
  });

  it("Bizum a un socio: lo manda y el aviso dice a quién", async () => {
    const { user } = renderDialog();
    await pickProduct(user, "Bolas");
    await user.click(await screen.findByRole("radio", { name: "Bizum" }));
    await user.click(await screen.findByRole("radio", { name: "Marta" }));
    await waitFor(() =>
      expect(shop.sales.sell).toHaveBeenCalledWith("c1", {
        productId: "p1", quantity: 1, payment: { method: "BIZUM", bizumPartnerId: "m1" },
      }),
    );
    await waitFor(() => expect(toast.undo).toHaveBeenCalled());
    expect(lastUndo().message).toBe("Vendido: 1 × Bolas · 6,00 € por Bizum a Marta");
  });

  it("«Queda a deber» sin persona no se manda y dice por qué; con un nombre sin ficha, lo manda y el aviso no lleva «Deshacer»", async () => {
    shop.sales.sell.mockResolvedValue({ sale: sold({ status: "DEBT", paymentMethod: null }), stockAfter: 47 });
    const { user, onClose } = renderDialog();
    await pickProduct(user, "Bolas");
    await user.click(method("Queda a deber"));
    expect(screen.getByText("Elige a quién se le apunta la deuda.")).toBeInTheDocument();
    await user.click(footer("Apuntar deuda de 6,00 €"));
    expect(await screen.findByText("Elige a quién se le apunta")).toBeInTheDocument();
    expect(shop.sales.sell).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("combobox", { name: /Cliente/ })).toHaveFocus();

    await pickFreeName(user, "Pablo");
    expect(screen.queryByText("Elige a quién se le apunta")).not.toBeInTheDocument();
    await user.click(footer("Apuntar deuda de 6,00 €"));

    await waitFor(() =>
      expect(shop.sales.sell).toHaveBeenCalledWith("c1", { productId: "p1", quantity: 1, label: "Pablo", payment: { debt: true } }),
    );
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(toast.success).toHaveBeenCalledWith("Vendido: 1 × Bolas · 6,00 €");
    expect(toast.undo).not.toHaveBeenCalled();
  });

  it("a deber con un cliente del club manda su id y nunca el nombre", async () => {
    shop.sales.sell.mockResolvedValue({ sale: sold({ status: "DEBT", paymentMethod: null }), stockAfter: 47 });
    const { user } = renderDialog();
    await pickProduct(user, "Bolas");
    await pickHugo(user);
    await user.click(method("Queda a deber"));
    await user.click(footer("Apuntar deuda de 6,00 €"));
    await waitFor(() =>
      expect(shop.sales.sell).toHaveBeenCalledWith("c1", { productId: "p1", quantity: 1, clubCustomerId: "cc1", payment: { debt: true } }),
    );
  });

  it("un nombre sin ficha de más de 80 letras no se manda y lo dice", async () => {
    const { user } = renderDialog();
    await pickProduct(user, "Bolas");
    await user.click(screen.getByRole("combobox", { name: /Cliente/ }));
    await user.paste("x".repeat(81));
    await user.click(await screen.findByRole("option", { name: /sin ficha/ }));
    await user.click(method("Efectivo"));
    expect(await screen.findByText("El nombre admite hasta 80 letras")).toBeInTheDocument();
    expect(shop.sales.sell).not.toHaveBeenCalled();
  });

  it("el botón principal sin método dice «Elige cómo paga»; con Bizum sin móvil, «Elige a qué móvil llegó»", async () => {
    const { user } = renderDialog();
    await pickProduct(user, "Bolas");
    await user.click(footer("Cobrar 6,00 €"));
    expect(screen.getByText("Elige cómo paga")).toBeInTheDocument();
    expect(shop.sales.sell).not.toHaveBeenCalled();
    await user.click(await screen.findByRole("radio", { name: "Bizum" }));
    await user.click(footer("Cobrar 6,00 €"));
    expect(screen.getByText("Elige a qué móvil llegó")).toBeInTheDocument();
    expect(shop.sales.sell).not.toHaveBeenCalled();
  });

  it("doble toque en «Efectivo» = una sola petición", async () => {
    let release!: (value: unknown) => void;
    shop.sales.sell.mockReturnValue(new Promise((resolve) => { release = resolve; }));
    const { user, onClose } = renderDialog();
    await pickProduct(user, "Bolas");
    const cash = method("Efectivo");
    fireEvent.click(cash);
    fireEvent.click(cash);
    await waitFor(() => expect(shop.sales.sell).toHaveBeenCalledTimes(1));
    release({ sale: sold(), stockAfter: 47 });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(shop.sales.sell).toHaveBeenCalledTimes(1);
  });

  it("doble toque en el botón principal de «Queda a deber» = una sola petición", async () => {
    let release!: (value: unknown) => void;
    shop.sales.sell.mockReturnValue(new Promise((resolve) => { release = resolve; }));
    const { user, onClose } = renderDialog();
    await pickProduct(user, "Bolas");
    await pickFreeName(user, "Pablo");
    await user.click(method("Queda a deber"));
    const submit = footer("Apuntar deuda de 6,00 €");
    fireEvent.click(submit);
    fireEvent.click(submit);
    await waitFor(() => expect(shop.sales.sell).toHaveBeenCalledTimes(1));
    release({ sale: sold({ status: "DEBT", paymentMethod: null }), stockAfter: 47 });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(shop.sales.sell).toHaveBeenCalledTimes(1);
  });

  it("si el back rechaza, la ventana sigue abierta y dice el error junto al cobro", async () => {
    shop.sales.sell.mockRejectedValue(new ApiError("El producto está desactivado", 400, "ACCOUNTS_SHOP_INVALID"));
    const { user, onClose } = renderDialog();
    await pickProduct(user, "Bolas");
    await user.click(method("Efectivo"));
    expect(await screen.findByText("El producto está desactivado")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(toast.undo).not.toHaveBeenCalled();
    // Y se puede volver a intentar
    expect(footer("Cobrar 6,00 €")).toBeEnabled();
  });
});

describe("SaleDialog · dentro de una reserva", () => {
  it("lleva el id de la reserva, solo hay productos y el aviso de una venta cobrada enlaza a la reserva", async () => {
    const { user } = renderDialog({ bookingId: "b9", bookingHasCustomer: false });
    expect(await screen.findByRole("dialog", { name: "Vender en esta reserva" })).toBeInTheDocument();
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    await pickProduct(user, "Bolas");
    await user.click(method("Efectivo"));
    await waitFor(() =>
      expect(shop.sales.sell).toHaveBeenCalledWith("c1", { productId: "p1", quantity: 1, bookingId: "b9", payment: { method: "CASH" } }),
    );
    await waitFor(() => expect(toast.undo).toHaveBeenCalled());
    expect(lastUndo().href).toBe("/mi-club/reservas/bookings/b9");
  });

  it("sin cliente en la reserva, «Queda a deber» pide elegir a alguien y no promete «quien reservó»", async () => {
    const { user } = renderDialog({ bookingId: "b9", bookingHasCustomer: false });
    await pickProduct(user, "Bolas");
    await user.click(method("Queda a deber"));
    expect(screen.getByText("Elige a quién se le apunta la deuda.")).toBeInTheDocument();
    expect(screen.queryByText(/de quien reservó/)).not.toBeInTheDocument();
    await user.click(footer("Apuntar deuda de 6,00 €"));
    expect(await screen.findByText("Elige a quién se le apunta")).toBeInTheDocument();
    expect(shop.sales.sell).not.toHaveBeenCalled();
  });

  it("con cliente en la reserva, «Queda a deber» sin elegir a nadie cae en quien reservó (no manda persona)", async () => {
    shop.sales.sell.mockResolvedValue({ sale: sold({ status: "DEBT", paymentMethod: null }), stockAfter: 47 });
    const { user } = renderDialog({ bookingId: "b9", bookingHasCustomer: true });
    await pickProduct(user, "Bolas");
    await user.click(method("Queda a deber"));
    expect(screen.getByText("Si no eliges a nadie, la deuda es de quien reservó.")).toBeInTheDocument();
    await user.click(footer("Apuntar deuda de 6,00 €"));
    await waitFor(() =>
      expect(shop.sales.sell).toHaveBeenCalledWith("c1", { productId: "p1", quantity: 1, bookingId: "b9", payment: { debt: true } }),
    );
  });

  it("«Con la reserva» deja la venta sin cobrar, sin «Deshacer», y el pie dice «Vender sin cobrar»", async () => {
    shop.sales.sell.mockResolvedValue({ sale: sold({ status: "PENDING", paymentMethod: null }), stockAfter: 47 });
    const { user, onClose, onSold } = renderDialog({ bookingId: "b9", bookingHasCustomer: true });
    await pickProduct(user, "Bolas");
    await user.click(screen.getByRole("radio", { name: /Con la reserva/ }));
    expect(screen.getByText("Se cobra junto con la reserva, desde su ficha.")).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Efectivo" })).not.toBeInTheDocument();
    await user.click(footer("Vender sin cobrar"));
    await waitFor(() =>
      expect(shop.sales.sell).toHaveBeenCalledWith("c1", { productId: "p1", quantity: 1, bookingId: "b9", payment: { pending: true } }),
    );
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onSold).toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("Vendido: 1 × Bolas · 6,00 €");
    expect(toast.undo).not.toHaveBeenCalled();
  });

  it("«Con la reserva»: un error del back se dice en la ventana y no la cierra", async () => {
    shop.sales.sell.mockRejectedValue(new ApiError("La reserva ya no admite ventas", 400, "ACCOUNTS_SHOP_INVALID"));
    const { user, onClose } = renderDialog({ bookingId: "b9" });
    await pickProduct(user, "Bolas");
    await user.click(screen.getByRole("radio", { name: /Con la reserva/ }));
    await user.click(footer("Vender sin cobrar"));
    expect(await screen.findByText("La reserva ya no admite ventas")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("SaleDialog · estados", () => {
  it("mientras llegan los productos, tarjetas de esqueleto y un solo aviso de «Cargando…» para el lector de pantalla", async () => {
    shop.products.list.mockReturnValue(new Promise(() => {}));
    renderDialog();
    const dialog = await screen.findByRole("dialog", { name: "Vender" });
    const loading = within(dialog).getAllByRole("status");
    expect(loading).toHaveLength(1);
    expect(loading[0]).toHaveTextContent("Cargando…");
    expect(screen.queryByRole("button", { name: /Bolas/ })).not.toBeInTheDocument();
  });

  it("sin productos activos lo dice y, con el área «accounts», dónde se dan de alta", async () => {
    shop.products.list.mockResolvedValue([product({ active: false })]);
    renderDialog();
    expect(await screen.findByText("No hay productos a la venta")).toBeInTheDocument();
    expect(screen.getByText("Se dan de alta en Cuentas › Tienda")).toBeInTheDocument();
  });

  it("sin el área «accounts», no manda a Cuentas", async () => {
    flags.accountsWrite = false;
    shop.products.list.mockResolvedValue([]);
    renderDialog();
    expect(await screen.findByText("No hay productos a la venta")).toBeInTheDocument();
    expect(screen.queryByText(/Cuentas › Tienda/)).not.toBeInTheDocument();
  });

  it("si no cargan los productos, el error con «Reintentar»", async () => {
    shop.products.list.mockRejectedValueOnce(new Error("sin red"));
    const { user } = renderDialog();
    expect(await screen.findByText("No se pudieron cargar los productos")).toBeInTheDocument();
    shop.products.list.mockResolvedValue(PRODUCTS);
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("button", { name: /Bolas/ })).toBeInTheDocument();
  });
});

describe("SaleDialog · cliente ya elegido", () => {
  it("con `defaultCustomer` sale elegido y su id es el que se manda", async () => {
    const { user } = renderDialog({ defaultCustomer: HUGO });
    await pickProduct(user, "Bolas");
    expect(screen.getByText("Hugo")).toBeInTheDocument();
    await user.click(method("Efectivo"));
    await waitFor(() =>
      expect(shop.sales.sell).toHaveBeenCalledWith("c1", { productId: "p1", quantity: 1, clubCustomerId: "cc1", payment: { method: "CASH" } }),
    );
  });
});
