/**
 * La ventana de venta de A, pestaña «Bonos» y las pestañas (R2b E3, spec
 * §4.19): los tipos del catálogo, el cliente (obligatorio), «Cobrar ahora» o
 * «Cobrar más tarde», el cobro con la ventana de R2a y los estados (cargando,
 * sin tipos, error). Mismos casos que el «Vender bono» de la ficha del cliente
 * (`customer-vouchers-section.test.tsx`), con los controles de A.
 */
import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const flags = vi.hoisted(() => ({ on: true, cashWrite: true, settingsWrite: true }));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({
    roles: null,
    known: true,
    can: (area: string, level = "read") =>
      area === "cash" ? flags.cashWrite : area === "settings" && level === "write" ? flags.settingsWrite : true,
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
import type { ClubVoucher, ClubVoucherType } from "@/lib/services/club-vouchers";

const type = (patch: Partial<ClubVoucherType> = {}): ClubVoucherType => ({
  id: "t1", clubId: "c1", name: "Bono 10", kind: "COURT", sessions: 10, priceCents: 12000, validDays: 30, active: true,
  createdAt: "2026-10-01T00:00:00.000Z", updatedAt: "2026-10-01T00:00:00.000Z", ...patch,
});
const TYPES = [
  type(),
  type({ id: "t2", name: "Clases 5", kind: "PRIVATE_CLASS", sessions: 5, priceCents: 15000, validDays: null }),
  type({ id: "t3", name: "Viejo", active: false }),
];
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
      <SaleDialog open clubId="c1" defaultTab="vouchers" onClose={onClose} onSold={onSold} {...props} />
    </QueryClientProvider>,
  );
  return { user, onClose, onSold };
}

const method = (name: string) => screen.getByRole("radio", { name });
const footer = (name: string | RegExp) => screen.getByRole("button", { name });
const pickType = async (user: ReturnType<typeof userEvent.setup>, name: RegExp) =>
  user.click(await screen.findByRole("radio", { name }));
async function pickHugo(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByRole("combobox", { name: /Cliente/ }), "Hu");
  await user.click(await screen.findByRole("option", { name: /Hugo/ }));
}

beforeAll(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {},
  }));
});
afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  vi.clearAllMocks();
  flags.on = true;
  flags.cashWrite = true;
  flags.settingsWrite = true;
  shop.products.list.mockResolvedValue([]);
  accounts.partners.list.mockResolvedValue([{ id: "m1", name: "Marta", active: true }]);
  customers.list.mockResolvedValue({ items: [HUGO], total: 1, page: 1, pageSize: 6 });
  vouchers.types.list.mockResolvedValue(TYPES);
  vouchers.customer.sell.mockResolvedValue({ id: "v1" } as ClubVoucher);
});

describe("SaleDialog · pestañas", () => {
  it("con Cuentas y la caja, dos pestañas: «Productos» y «Bonos», y se abre en la que se pide", async () => {
    renderDialog({ defaultTab: "vouchers" });
    expect(await screen.findByRole("tab", { name: "Productos" })).toHaveAttribute("aria-selected", "false");
    expect(screen.getByRole("tab", { name: "Bonos" })).toHaveAttribute("aria-selected", "true");
    expect(await screen.findByRole("radio", { name: /Bono 10/ })).toBeInTheDocument();
  });

  it("se abre en «Productos» si no se pide otra, y cambiar de pestaña conserva lo elegido en la otra", async () => {
    shop.products.list.mockResolvedValue([
      { id: "p1", name: "Bolas", priceCents: 600, costCents: null, unitsPerBox: null, minStock: null, active: true, displayOrder: 0, stockTracked: false, stock: null, lowStock: false },
    ]);
    const { user } = renderDialog({ defaultTab: undefined });
    await user.click(await screen.findByRole("button", { name: /Bolas/ }));
    await user.click(screen.getByRole("tab", { name: "Bonos" }));
    await pickType(user, /Bono 10/);
    await user.click(screen.getByRole("tab", { name: "Productos" }));
    expect(screen.getByRole("button", { name: /Bolas/ })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("tab", { name: "Bonos" }));
    expect(screen.getByRole("radio", { name: /Bono 10/ })).toBeChecked();
  });

  it("sin el módulo Cuentas solo hay bonos y no hay pestañas", async () => {
    flags.on = false;
    renderDialog({ defaultTab: "products" });
    expect(await screen.findByRole("radio", { name: /Bono 10/ })).toBeInTheDocument();
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(shop.products.list).not.toHaveBeenCalled();
  });

  it("dentro de una reserva solo hay productos, aunque se pida «Bonos»", async () => {
    renderDialog({ bookingId: "b1", defaultTab: "vouchers" });
    expect(await screen.findByRole("dialog", { name: "Vender en esta reserva" })).toBeInTheDocument();
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(vouchers.types.list).not.toHaveBeenCalled();
  });

  it("sin nada que vender (sin escritura en la caja) no hay ventana", () => {
    flags.cashWrite = false;
    renderDialog();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("SaleDialog · bonos", () => {
  it("ofrece los tipos activos con su precio y de qué son", async () => {
    renderDialog();
    const ten = await screen.findByRole("radio", { name: /Bono 10/ });
    expect(ten).toHaveAccessibleName("Bono 10 · 120,00 €");
    expect(ten).toHaveAccessibleDescription("10 sesiones · 30 días");
    expect(screen.getByRole("radio", { name: /Clases 5/ })).toHaveAccessibleDescription("5 sesiones · Sin caducidad · clases privadas");
    expect(screen.queryByRole("radio", { name: /Viejo/ })).not.toBeInTheDocument();
  });

  it("vende cobrado con un toque: el tipo, el cliente y el método llegan al back", async () => {
    const { user, onClose, onSold } = renderDialog();
    await pickType(user, /Bono 10/);
    await pickHugo(user);
    expect(screen.getByRole("radio", { name: /Cobrar ahora/ })).toBeChecked();
    await user.click(method("Efectivo"));

    await waitFor(() => expect(vouchers.customer.sell).toHaveBeenCalledWith("c1", "cc1", { typeId: "t1", method: "CASH" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onSold).toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("Bono vendido y cobrado");
    // Un bono vendido no se deshace desde el aviso: se cancela con su confirmación
    expect(toast.undo).not.toHaveBeenCalled();
  });

  it("Bizum con Cuentas: elegir el móvil cobra y manda el socio", async () => {
    const { user } = renderDialog();
    await pickType(user, /Bono 10/);
    await pickHugo(user);
    await user.click(await screen.findByRole("radio", { name: "Bizum" }));
    expect(vouchers.customer.sell).not.toHaveBeenCalled();
    await user.click(await screen.findByRole("radio", { name: "Marta" }));
    await waitFor(() =>
      expect(vouchers.customer.sell).toHaveBeenCalledWith("c1", "cc1", { typeId: "t1", method: "BIZUM", bizumPartnerId: "m1" }),
    );
  });

  it("sin Cuentas, Bizum no pregunta a qué móvil llegó", async () => {
    flags.on = false;
    const { user } = renderDialog();
    await pickType(user, /Bono 10/);
    await pickHugo(user);
    await user.click(method("Bizum"));
    await waitFor(() => expect(vouchers.customer.sell).toHaveBeenCalledWith("c1", "cc1", { typeId: "t1", method: "BIZUM" }));
  });

  it("sin cliente no se manda nada y lo dice, con el foco en el selector", async () => {
    const { user, onClose } = renderDialog();
    await pickType(user, /Bono 10/);
    await user.click(method("Efectivo"));
    expect(await screen.findByText("Elige el cliente")).toBeInTheDocument();
    expect(vouchers.customer.sell).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("combobox", { name: /Cliente/ })).toHaveFocus();
    // Elegirlo quita el aviso
    await pickHugo(user);
    expect(screen.queryByText("Elige el cliente")).not.toBeInTheDocument();
  });

  it("sin tipo elegido, el botón principal dice que falta y no manda nada", async () => {
    const { user } = renderDialog();
    await screen.findByRole("radio", { name: /Bono 10/ });
    await user.click(footer("Vender bono"));
    expect(await screen.findByText("Elige el bono")).toBeInTheDocument();
    expect(vouchers.customer.sell).not.toHaveBeenCalled();
  });

  it("«Cobrar más tarde» vende el bono sin cobrar y el pie dice «Vender sin cobrar»", async () => {
    const { user, onClose } = renderDialog();
    await pickType(user, /Bono 10/);
    await pickHugo(user);
    await user.click(screen.getByRole("radio", { name: /Cobrar más tarde/ }));
    expect(screen.getByRole("radio", { name: /Cobrar más tarde/ })).toHaveAccessibleDescription(
      "El bono se puede usar ya y queda pendiente de cobro",
    );
    expect(screen.queryByRole("radio", { name: "Efectivo" })).not.toBeInTheDocument();
    await user.click(footer("Vender sin cobrar"));

    await waitFor(() => expect(vouchers.customer.sell).toHaveBeenCalledWith("c1", "cc1", { typeId: "t1" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(toast.success).toHaveBeenCalledWith("Bono vendido, sin cobrar");
  });

  it("«Cobrar más tarde» sin cliente tampoco manda nada", async () => {
    const { user } = renderDialog();
    await pickType(user, /Bono 10/);
    await user.click(screen.getByRole("radio", { name: /Cobrar más tarde/ }));
    await user.click(footer("Vender sin cobrar"));
    expect(await screen.findByText("Elige el cliente")).toBeInTheDocument();
    expect(vouchers.customer.sell).not.toHaveBeenCalled();
  });

  it("con `defaultCustomer` el cliente sale elegido", async () => {
    const { user } = renderDialog({ defaultCustomer: HUGO });
    await pickType(user, /Bono 10/);
    expect(screen.getByText("Hugo")).toBeInTheDocument();
    await user.click(method("Efectivo"));
    await waitFor(() => expect(vouchers.customer.sell).toHaveBeenCalledWith("c1", "cc1", { typeId: "t1", method: "CASH" }));
  });

  it("doble toque en «Efectivo» = una sola petición", async () => {
    let release!: (value: unknown) => void;
    vouchers.customer.sell.mockReturnValue(new Promise((resolve) => { release = resolve; }));
    const { user, onClose } = renderDialog({ defaultCustomer: HUGO });
    await pickType(user, /Bono 10/);
    const cash = method("Efectivo");
    fireEvent.click(cash);
    fireEvent.click(cash);
    await waitFor(() => expect(vouchers.customer.sell).toHaveBeenCalledTimes(1));
    release({ id: "v1" });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(vouchers.customer.sell).toHaveBeenCalledTimes(1);
  });

  it("doble toque en «Vender sin cobrar» = una sola petición", async () => {
    let release!: (value: unknown) => void;
    vouchers.customer.sell.mockReturnValue(new Promise((resolve) => { release = resolve; }));
    const { user, onClose } = renderDialog({ defaultCustomer: HUGO });
    await pickType(user, /Bono 10/);
    await user.click(screen.getByRole("radio", { name: /Cobrar más tarde/ }));
    const submit = footer("Vender sin cobrar");
    fireEvent.click(submit);
    fireEvent.click(submit);
    await waitFor(() => expect(vouchers.customer.sell).toHaveBeenCalledTimes(1));
    release({ id: "v1" });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(vouchers.customer.sell).toHaveBeenCalledTimes(1);
  });

  it("si el back rechaza el cobro, la ventana sigue abierta y dice el error", async () => {
    vouchers.customer.sell.mockRejectedValue(new ApiError("El bono ya no está en el catálogo", 400, "CLUB_VOUCHER_TYPE_INVALID"));
    const { user, onClose } = renderDialog({ defaultCustomer: HUGO });
    await pickType(user, /Bono 10/);
    await user.click(method("Efectivo"));
    expect(await screen.findByText("El bono ya no está en el catálogo")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("si el back rechaza «Cobrar más tarde», lo dice en la ventana y no la cierra", async () => {
    vouchers.customer.sell.mockRejectedValue(new ApiError("El bono ya no está en el catálogo", 400, "CLUB_VOUCHER_TYPE_INVALID"));
    const { user, onClose } = renderDialog({ defaultCustomer: HUGO });
    await pickType(user, /Bono 10/);
    await user.click(screen.getByRole("radio", { name: /Cobrar más tarde/ }));
    await user.click(footer("Vender sin cobrar"));
    expect(await screen.findByText("El bono ya no está en el catálogo")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("SaleDialog · estados de los bonos", () => {
  it("mientras llegan los tipos, esqueleto con un solo «Cargando…»", async () => {
    vouchers.types.list.mockReturnValue(new Promise(() => {}));
    renderDialog();
    const dialog = await screen.findByRole("dialog", { name: "Vender" });
    const loading = within(dialog).getAllByRole("status");
    expect(loading).toHaveLength(1);
    expect(loading[0]).toHaveTextContent("Cargando…");
  });

  it("sin tipos de bono lo dice y, con permiso de ajustes, dónde se crean", async () => {
    vouchers.types.list.mockResolvedValue([type({ active: false })]);
    renderDialog();
    expect(await screen.findByText("No hay tipos de bono")).toBeInTheDocument();
    expect(screen.getByText("Se crean en Mi club › Reservas › Precios")).toBeInTheDocument();
  });

  it("sin permiso de ajustes, no manda a Precios", async () => {
    flags.settingsWrite = false;
    vouchers.types.list.mockResolvedValue([]);
    renderDialog();
    expect(await screen.findByText("No hay tipos de bono")).toBeInTheDocument();
    expect(screen.queryByText(/Mi club › Reservas › Precios/)).not.toBeInTheDocument();
  });

  it("si no cargan los tipos, el error con «Reintentar»", async () => {
    vouchers.types.list.mockRejectedValueOnce(new Error("sin red"));
    const { user } = renderDialog();
    expect(await screen.findByText("No se pudieron cargar los bonos")).toBeInTheDocument();
    vouchers.types.list.mockResolvedValue(TYPES);
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("radio", { name: /Bono 10/ })).toBeInTheDocument();
  });
});
