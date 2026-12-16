/**
 * «Tienda» de Cuentas en el tema A: los productos con su stock (bajo, sin
 * control, desactivados), el alta y la edición con sus errores, activar y
 * desactivar, borrar solo lo no usado, la compra de cajas (con «Pagado con»), el
 * recuento y el historial por páginas. Mismos casos que la parte de la tienda de
 * `accounts-shop-section.test.tsx`, con los controles de A.
 */
import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
const shop = vi.hoisted(() => ({
  products: { list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn(), addStock: vi.fn(), moves: vi.fn() },
}));
vi.mock("@/lib/services/shop", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/shop")>()),
  shopService: shop,
}));
const accounts = vi.hoisted(() => ({ partners: { list: vi.fn() } }));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: accounts,
}));
vi.mock("@/lib/use-club-time-zone", () => ({ useClubTimeZone: () => ({ timeZone: "Europe/Madrid", isError: false, refetch: vi.fn() }) }));

import { Shop } from "@/components/admin/cuentas-a/shop";
import { toast } from "@/lib/toast";
import type { ShopProduct } from "@/lib/services/shop";

const product = (patch: Partial<ShopProduct> = {}): ShopProduct => ({
  id: "p1", name: "Bolas", priceCents: 600, costCents: 375, unitsPerBox: 24, minStock: null,
  active: true, displayOrder: 0, stockTracked: true, stock: 48, lowStock: false, ...patch,
});
const LIST = [
  product(),
  product({ id: "p2", name: "Grips", priceCents: 300, costCents: null, unitsPerBox: 60, stock: 10, lowStock: true }),
  product({ id: "p3", name: "Cuerdas", active: false, stock: 0, lowStock: true }),
];

function renderShop() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={qc}>
      <Shop clubId="c1" />
    </QueryClientProvider>,
  );
  return { user, invalidate };
}

/** La fila de un producto, ya cargada. */
const rowOf = async (name: string) =>
  within(await screen.findByRole("table", { name: "Productos de la tienda" })).getByRole("rowheader", { name: new RegExp(name) }).closest("tr") as HTMLElement;
/** Abre el «⋯» de un producto y elige una de sus acciones. */
async function pick(user: ReturnType<typeof userEvent.setup>, name: string, item: string) {
  await user.click(within(await rowOf(name)).getByRole("button", { name: `Más acciones de ${name}` }));
  await user.click(await screen.findByRole("menuitem", { name: item }));
}

beforeAll(() => {
  // jsdom no trae matchMedia (el PC: segmentados, ventanas centradas)
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {},
  }));
});
afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  vi.clearAllMocks();
  shop.products.list.mockResolvedValue(LIST);
  shop.products.create.mockResolvedValue(product());
  shop.products.update.mockResolvedValue(product());
  shop.products.remove.mockResolvedValue(undefined);
  shop.products.addStock.mockResolvedValue(product());
  accounts.partners.list.mockResolvedValue([
    { id: "s1", name: "Marta", active: true },
    { id: "s2", name: "Antiguo", active: false },
  ]);
  shop.products.moves.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 30 });
});

describe("lista", () => {
  it("lista los productos con su precio, su caja, su coste y su stock, y marca los de stock bajo y los desactivados", async () => {
    renderShop();
    const bolas = await rowOf("Bolas");
    expect(bolas).toHaveTextContent("6,00 €");
    expect(bolas).toHaveTextContent("Caja de 24 · coste 3,75 €");
    expect(bolas).toHaveTextContent("Stock 48");
    expect(bolas).not.toHaveTextContent("bajo");
    const grips = await rowOf("Grips");
    expect(grips).toHaveTextContent("Caja de 60");
    expect(grips).not.toHaveTextContent("coste");
    expect(grips).toHaveTextContent("Stock 10 · bajo");
    const cuerdas = await rowOf("Cuerdas");
    expect(cuerdas).toHaveTextContent("Desactivado");
    expect(bolas).not.toHaveTextContent("Desactivado");
  });

  it("un producto sin caja ni coste lo dice con un guion", async () => {
    shop.products.list.mockResolvedValue([product({ unitsPerBox: null, costCents: null })]);
    renderShop();
    expect(await rowOf("Bolas")).toHaveTextContent("—");
  });

  it("un producto sin control de stock no enseña cifra y «Empezar a controlar» abre el recuento", async () => {
    shop.products.list.mockResolvedValue([product({ id: "p9", name: "Cintas", stockTracked: false, stock: null, lowStock: false })]);
    const { user } = renderShop();
    const row = await rowOf("Cintas");
    expect(row).toHaveTextContent("Sin control de stock");
    expect(row).not.toHaveTextContent("Stock 0");
    await user.click(within(row).getByRole("button", { name: "Empezar a controlar el stock" }));

    const dialog = await screen.findByRole("dialog", { name: "Recuento" });
    expect(dialog).toHaveAccessibleDescription("Cintas · el stock aún no se controla");
    await user.type(within(dialog).getByLabelText("Unidades contadas"), "30");
    expect(within(dialog).getByText(/se empieza a controlar el stock de Cintas con 30 unidades/)).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("Nota del recuento"), "Primer recuento");
    await user.click(within(dialog).getByRole("button", { name: "Guardar recuento" }));
    await waitFor(() =>
      expect(shop.products.addStock).toHaveBeenCalledWith("c1", "p9", { kind: "ADJUSTMENT", countedUnits: 30, notes: "Primer recuento" }),
    );
  });

  it("sin productos lo dice y ofrece añadir el primero", async () => {
    shop.products.list.mockResolvedValue([]);
    const { user } = renderShop();
    expect(await screen.findByText("Todavía no hay ningún producto")).toBeInTheDocument();
    const buttons = screen.getAllByRole("button", { name: "Nuevo producto" });
    expect(buttons).toHaveLength(2);
    await user.click(buttons[1]);
    expect(await screen.findByRole("dialog", { name: "Nuevo producto" })).toBeInTheDocument();
  });

  it("mientras carga enseña el esqueleto", () => {
    shop.products.list.mockReturnValueOnce(new Promise(() => {}));
    renderShop();
    expect(screen.getByText("Cargando…")).toBeInTheDocument();
  });

  it("si la lista falla, dice qué no ha cargado y «Reintentar» la pide otra vez", async () => {
    shop.products.list.mockRejectedValueOnce(new Error("x"));
    const { user } = renderShop();
    expect(await screen.findByText("No se pudieron cargar los productos")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await rowOf("Bolas")).toBeInTheDocument();
  });
});

describe("alta y edición", () => {
  it("alta: manda precio y coste en céntimos y lo opcional vacío como null", async () => {
    const { user } = renderShop();
    await user.click(await screen.findByRole("button", { name: "Nuevo producto" }));
    const dialog = await screen.findByRole("dialog", { name: "Nuevo producto" });
    await user.type(within(dialog).getByLabelText("Nombre"), " Overgrip ");
    await user.type(within(dialog).getByLabelText("Precio de venta"), "3,5");
    await user.type(within(dialog).getByLabelText(/^Unidades por caja/), "60");
    await user.click(within(dialog).getByRole("button", { name: "Añadir producto" }));

    await waitFor(() =>
      expect(shop.products.create).toHaveBeenCalledWith("c1", { name: "Overgrip", priceCents: 350, costCents: null, unitsPerBox: 60, minStock: null }),
    );
    expect(toast.success).toHaveBeenCalledWith("Producto añadido");
  });

  it("con coste y aviso de stock manda todo, también el cero del aviso", async () => {
    const { user } = renderShop();
    await user.click(await screen.findByRole("button", { name: "Nuevo producto" }));
    const dialog = await screen.findByRole("dialog", { name: "Nuevo producto" });
    await user.type(within(dialog).getByLabelText("Nombre"), "Cinta");
    await user.type(within(dialog).getByLabelText("Precio de venta"), "2");
    await user.type(within(dialog).getByLabelText(/^Coste por unidad/), "1,25");
    await user.type(within(dialog).getByLabelText(/^Avisar por debajo de/), "0");
    await user.click(within(dialog).getByRole("button", { name: "Añadir producto" }));
    await waitFor(() =>
      expect(shop.products.create).toHaveBeenCalledWith("c1", { name: "Cinta", priceCents: 200, costCents: 125, unitsPerBox: null, minStock: 0 }),
    );
  });

  it("vacío no se manda y dice qué falta; un precio a 0 y unas unidades que no son un entero, tampoco", async () => {
    const { user } = renderShop();
    await user.click(await screen.findByRole("button", { name: "Nuevo producto" }));
    const dialog = await screen.findByRole("dialog", { name: "Nuevo producto" });
    await user.click(within(dialog).getByRole("button", { name: "Añadir producto" }));
    expect(await within(dialog).findByText("Escribe el nombre")).toBeInTheDocument();
    expect(within(dialog).getByText("Escribe un precio válido (por ejemplo 6,00)")).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText("Nombre"), "X");
    await user.type(within(dialog).getByLabelText("Precio de venta"), "0");
    await user.type(within(dialog).getByLabelText(/^Unidades por caja/), "1,5");
    await user.type(within(dialog).getByLabelText(/^Coste por unidad/), "abc");
    await user.type(within(dialog).getByLabelText(/^Avisar por debajo de/), "-2");
    await user.click(within(dialog).getByRole("button", { name: "Añadir producto" }));
    expect(within(dialog).getByText("Escribe un precio válido (por ejemplo 6,00)")).toBeInTheDocument();
    expect(within(dialog).getByText("Escribe un número entero de 1 o más")).toBeInTheDocument();
    expect(within(dialog).getByText("Escribe un importe válido (por ejemplo 3,75)")).toBeInTheDocument();
    expect(within(dialog).getByText("Escribe un número entero (0 o más)")).toBeInTheDocument();
    expect(shop.products.create).not.toHaveBeenCalled();
  });

  it("si el back dice que no, lo enseña y el formulario sigue abierto", async () => {
    shop.products.create.mockRejectedValueOnce(new Error("Ya hay un producto con ese nombre"));
    const { user } = renderShop();
    await user.click(await screen.findByRole("button", { name: "Nuevo producto" }));
    const dialog = await screen.findByRole("dialog", { name: "Nuevo producto" });
    await user.type(within(dialog).getByLabelText("Nombre"), "Bolas");
    await user.type(within(dialog).getByLabelText("Precio de venta"), "6");
    await user.click(within(dialog).getByRole("button", { name: "Añadir producto" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Ya hay un producto con ese nombre"));
    expect(screen.getByRole("dialog", { name: "Nuevo producto" })).toBeInTheDocument();
  });

  it("editar rellena el formulario y guarda con PUT sin tocar si está activo", async () => {
    const { user } = renderShop();
    await pick(user, "Bolas", "Editar el producto");
    const dialog = await screen.findByRole("dialog", { name: "Editar producto" });
    expect(within(dialog).getByLabelText("Precio de venta")).toHaveValue("6,00");
    expect(within(dialog).getByLabelText(/^Coste por unidad/)).toHaveValue("3,75");
    expect(within(dialog).getByLabelText(/^Unidades por caja/)).toHaveValue("24");
    const price = within(dialog).getByLabelText("Precio de venta");
    await user.clear(price);
    await user.type(price, "6,5");
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));

    await waitFor(() =>
      expect(shop.products.update).toHaveBeenCalledWith("c1", "p1", { name: "Bolas", priceCents: 650, costCents: 375, unitsPerBox: 24, minStock: null }),
    );
    expect(toast.success).toHaveBeenCalledWith("Producto guardado");
  });
});

describe("activar, desactivar y borrar", () => {
  it("desactivar manda el producto entero con active al revés", async () => {
    const { user } = renderShop();
    await pick(user, "Bolas", "Desactivar");
    await waitFor(() =>
      expect(shop.products.update).toHaveBeenCalledWith("c1", "p1", {
        name: "Bolas", priceCents: 600, costCents: 375, unitsPerBox: 24, minStock: null, active: false,
      }),
    );
  });

  it("uno desactivado ofrece «Activar»", async () => {
    const { user } = renderShop();
    await pick(user, "Cuerdas", "Activar");
    await waitFor(() =>
      expect(shop.products.update).toHaveBeenCalledWith("c1", "p3", expect.objectContaining({ name: "Cuerdas", active: true })),
    );
  });

  it("si activar o desactivar falla, lo dice", async () => {
    shop.products.update.mockRejectedValueOnce(new Error("No se ha podido"));
    const { user } = renderShop();
    await pick(user, "Bolas", "Desactivar");
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se ha podido"));
  });

  it("borrar pide confirmación y, con ella, borra", async () => {
    const { user, invalidate } = renderShop();
    await pick(user, "Bolas", "Borrar el producto");
    const dialog = await screen.findByRole("alertdialog", { name: "Borrar el producto" });
    expect(dialog).toHaveAccessibleDescription(/Bolas se borra del todo/);
    expect(shop.products.remove).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Borrar" }));
    await waitFor(() => expect(shop.products.remove).toHaveBeenCalledWith("c1", "p1"));
    expect(toast.success).toHaveBeenCalledWith("Producto borrado");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["club-shop", "c1"] });
  });

  it("cancelar no borra nada", async () => {
    const { user } = renderShop();
    await pick(user, "Bolas", "Borrar el producto");
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancelar" }));
    expect(shop.products.remove).not.toHaveBeenCalled();
  });

  it("si ya se usó (409), explica que hay que desactivarlo", async () => {
    shop.products.remove.mockRejectedValue(Object.assign(new Error("x"), { code: "ACCOUNTS_IN_USE" }));
    const { user } = renderShop();
    await pick(user, "Bolas", "Borrar el producto");
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Borrar" }));
    await waitFor(() => expect(shop.products.remove).toHaveBeenCalledWith("c1", "p1"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("Desactívalo")));
  });
});

describe("compra de cajas", () => {
  it("calcula las unidades y manda cajas, lo pagado en céntimos, con qué y la nota", async () => {
    const { user } = renderShop();
    await user.click(within(await rowOf("Bolas")).getByRole("button", { name: "Comprar cajas de Bolas" }));
    const dialog = await screen.findByRole("dialog", { name: "Compra de cajas" });
    expect(dialog).toHaveAccessibleDescription("Bolas · stock ahora 48");
    await user.type(within(dialog).getByLabelText("Cajas compradas"), "2");
    expect(within(dialog).getByText(/Entran 48 unidades: el stock pasa a 96/)).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/^Lo pagado en total/), "90");
    await user.type(within(dialog).getByLabelText(/^Nota de la compra/), "Pedido de noviembre");
    // Con coste, hay que decir con qué se pagó
    await user.click(within(dialog).getByRole("button", { name: "Apuntar compra" }));
    expect(await within(dialog).findByText("Elige de dónde salió el dinero")).toBeInTheDocument();
    expect(shop.products.addStock).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("radio", { name: "Banco" }));
    await user.click(within(dialog).getByRole("button", { name: "Apuntar compra" }));

    await waitFor(() =>
      expect(shop.products.addStock).toHaveBeenCalledWith("c1", "p1", {
        kind: "PURCHASE", boxes: 2, costCents: 9000, payment: "BANK", notes: "Pedido de noviembre",
      }),
    );
    expect(toast.success).toHaveBeenCalledWith("Compra apuntada");
  });

  it("«Pagado con» ofrece caja, banco, tarjeta y los socios activos; el de un socio manda su id", async () => {
    const { user } = renderShop();
    await user.click(within(await rowOf("Bolas")).getByRole("button", { name: "Comprar cajas de Bolas" }));
    const dialog = await screen.findByRole("dialog", { name: "Compra de cajas" });
    // Sin coste no hay nada que pagar: no se pregunta
    expect(within(dialog).queryByRole("radiogroup", { name: "Pagado con" })).not.toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("Cajas compradas"), "1");
    await user.type(within(dialog).getByLabelText(/^Lo pagado en total/), "45");
    const group = within(dialog).getByRole("radiogroup", { name: "Pagado con" });
    await within(group).findByRole("radio", { name: "Bolsillo de Marta" });
    expect(within(group).getAllByRole("radio").map((r) => r.textContent)).toEqual(["Caja", "Banco", "Tarjeta", "Bolsillo de Marta"]);
    await user.click(within(group).getByRole("radio", { name: "Bolsillo de Marta" }));
    expect(within(dialog).getByText("Lo puso el socio de su bolsillo: el club se lo debe.")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Apuntar compra" }));
    await waitFor(() =>
      expect(shop.products.addStock).toHaveBeenCalledWith("c1", "p1", { kind: "PURCHASE", boxes: 1, costCents: 4500, payment: "PARTNER", partnerId: "s1" }),
    );
  });

  it("un importe de lo pagado que no vale lo dice y no deja apuntar", async () => {
    const { user } = renderShop();
    await user.click(within(await rowOf("Bolas")).getByRole("button", { name: "Comprar cajas de Bolas" }));
    const dialog = await screen.findByRole("dialog", { name: "Compra de cajas" });
    await user.type(within(dialog).getByLabelText("Cajas compradas"), "1");
    await user.type(within(dialog).getByLabelText(/^Lo pagado en total/), "abc");
    expect(within(dialog).getByText("Escribe un importe válido (por ejemplo 90,00)")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Apuntar compra" }));
    expect(shop.products.addStock).not.toHaveBeenCalled();
  });

  it("sin cantidad no se apunta y dice qué falta", async () => {
    const { user } = renderShop();
    await user.click(within(await rowOf("Bolas")).getByRole("button", { name: "Comprar cajas de Bolas" }));
    const dialog = await screen.findByRole("dialog", { name: "Compra de cajas" });
    await user.click(within(dialog).getByRole("button", { name: "Apuntar compra" }));
    expect(await within(dialog).findByText("Escribe cuántas cajas (un número entero)")).toBeInTheDocument();
    expect(shop.products.addStock).not.toHaveBeenCalled();
  });

  it("se puede comprar por unidades sueltas aunque el producto tenga caja", async () => {
    const { user } = renderShop();
    await user.click(within(await rowOf("Bolas")).getByRole("button", { name: "Comprar cajas de Bolas" }));
    const dialog = await screen.findByRole("dialog", { name: "Compra de cajas" });
    await user.click(within(dialog).getByRole("button", { name: "Unidades sueltas" }));
    await user.type(within(dialog).getByLabelText("Unidades compradas"), "5");
    await user.click(within(dialog).getByRole("button", { name: "Apuntar compra" }));
    await waitFor(() => expect(shop.products.addStock).toHaveBeenCalledWith("c1", "p1", { kind: "PURCHASE", units: 5 }));
  });

  it("un producto sin caja solo compra unidades sueltas", async () => {
    shop.products.list.mockResolvedValue([product({ unitsPerBox: null })]);
    const { user } = renderShop();
    await user.click(within(await rowOf("Bolas")).getByRole("button", { name: "Comprar cajas de Bolas" }));
    const dialog = await screen.findByRole("dialog", { name: "Compra de cajas" });
    expect(within(dialog).queryByRole("group", { name: "Qué se compra" })).not.toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("Unidades compradas"), "10");
    await user.click(within(dialog).getByRole("button", { name: "Apuntar compra" }));
    await waitFor(() => expect(shop.products.addStock).toHaveBeenCalledWith("c1", "p1", { kind: "PURCHASE", units: 10 }));
  });

  it("si el producto aún no controla el stock, la compra lo empieza a controlar", async () => {
    shop.products.list.mockResolvedValue([product({ stockTracked: false, stock: null })]);
    const { user } = renderShop();
    await user.click(within(await rowOf("Bolas")).getByRole("button", { name: "Comprar cajas de Bolas" }));
    const dialog = await screen.findByRole("dialog", { name: "Compra de cajas" });
    expect(dialog).toHaveAccessibleDescription("Bolas · el stock aún no se controla");
    await user.type(within(dialog).getByLabelText("Cajas compradas"), "1");
    expect(within(dialog).getByText(/desde ahora se controla el stock/)).toBeInTheDocument();
  });

  it("si el back dice que no, lo enseña y la ventana sigue abierta", async () => {
    shop.products.addStock.mockRejectedValueOnce(new Error("No se ha podido apuntar"));
    const { user } = renderShop();
    await user.click(within(await rowOf("Bolas")).getByRole("button", { name: "Comprar cajas de Bolas" }));
    const dialog = await screen.findByRole("dialog", { name: "Compra de cajas" });
    await user.type(within(dialog).getByLabelText("Cajas compradas"), "1");
    await user.click(within(dialog).getByRole("button", { name: "Apuntar compra" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se ha podido apuntar"));
    expect(screen.getByRole("dialog", { name: "Compra de cajas" })).toBeInTheDocument();
  });
});

describe("recuento", () => {
  it("enseña la diferencia, no deja guardar una diferencia 0 ni sin nota", async () => {
    const { user } = renderShop();
    await pick(user, "Bolas", "Recuento");
    const dialog = await screen.findByRole("dialog", { name: "Recuento" });
    expect(dialog).toHaveAccessibleDescription("Bolas · el stock dice 48");
    const save = within(dialog).getByRole("button", { name: "Guardar recuento" });
    await user.type(within(dialog).getByLabelText("Nota del recuento"), "Recuento de noviembre");
    await user.type(within(dialog).getByLabelText("Unidades contadas"), "48");
    expect(within(dialog).getByText("Coincide con el stock: no hay nada que ajustar.")).toBeInTheDocument();
    await user.click(save);
    expect(await within(dialog).findByText("Coincide con el stock: no hay nada que guardar")).toBeInTheDocument();
    expect(shop.products.addStock).not.toHaveBeenCalled();

    const counted = within(dialog).getByLabelText("Unidades contadas");
    await user.clear(counted);
    await user.type(counted, "45");
    expect(within(dialog).getByText(/Se guarda una diferencia de −3 unidades/)).toBeInTheDocument();
    await user.click(save);
    await waitFor(() =>
      expect(shop.products.addStock).toHaveBeenCalledWith("c1", "p1", { kind: "ADJUSTMENT", countedUnits: 45, notes: "Recuento de noviembre" }),
    );
    expect(toast.success).toHaveBeenCalledWith("Recuento guardado");
  });

  it("sin nota (o de menos de 3 letras) no se guarda y lo dice", async () => {
    const { user } = renderShop();
    await pick(user, "Bolas", "Recuento");
    const dialog = await screen.findByRole("dialog", { name: "Recuento" });
    await user.type(within(dialog).getByLabelText("Unidades contadas"), "45");
    await user.type(within(dialog).getByLabelText("Nota del recuento"), "ab");
    await user.click(within(dialog).getByRole("button", { name: "Guardar recuento" }));
    expect(await within(dialog).findByText("Escribe una nota de al menos 3 letras")).toBeInTheDocument();
    expect(shop.products.addStock).not.toHaveBeenCalled();
  });

  it("unas unidades contadas que no son un número no se aceptan", async () => {
    const { user } = renderShop();
    await pick(user, "Bolas", "Recuento");
    const dialog = await screen.findByRole("dialog", { name: "Recuento" });
    await user.type(within(dialog).getByLabelText("Unidades contadas"), "4,5");
    await user.type(within(dialog).getByLabelText("Nota del recuento"), "Recuento");
    await user.click(within(dialog).getByRole("button", { name: "Guardar recuento" }));
    expect(await within(dialog).findByText("Escribe las unidades contadas (un número entero)")).toBeInTheDocument();
    expect(shop.products.addStock).not.toHaveBeenCalled();
  });
});

describe("historial", () => {
  it("pide los movimientos del producto y los enseña, con su cantidad con signo", async () => {
    shop.products.moves.mockResolvedValue({
      items: [
        { kind: "SALE", id: "s1", at: "2026-11-05T10:00:00.000Z", units: -2, boxes: null, costCents: null, amountCents: 1200, payment: null, partnerName: null, notes: null, byName: "Recepción", cancelled: false },
        { kind: "PURCHASE", id: "m1", at: "2026-11-01T10:00:00.000Z", units: 48, boxes: 2, costCents: 9000, amountCents: null, payment: "PARTNER", partnerName: "Marta", notes: "Pedido", byName: "Marta", cancelled: false },
        { kind: "SALE", id: "s2", at: "2026-11-02T10:00:00.000Z", units: -1, boxes: null, costCents: null, amountCents: 600, payment: null, partnerName: null, notes: null, byName: "Recepción", cancelled: true },
      ],
      total: 3, page: 1, pageSize: 30,
    });
    const { user } = renderShop();
    await pick(user, "Bolas", "Historial");
    const dialog = await screen.findByRole("dialog", { name: "Historial" });
    expect(await within(dialog).findByText("Compra de 2 cajas")).toBeInTheDocument();
    expect(within(dialog).getByText("+48")).toBeInTheDocument();
    expect(within(dialog).getByText("−2")).toBeInTheDocument();
    expect(within(dialog).getByText("Venta anulada")).toBeInTheDocument();
    expect(within(dialog).getByText(/pagado 90,00 € con Marta \(socio\)/)).toBeInTheDocument();
    expect(shop.products.moves).toHaveBeenCalledWith("c1", "p1", 1);
    // Una sola página: sin paginación
    expect(within(dialog).queryByRole("button", { name: "Siguientes" })).not.toBeInTheDocument();
  });

  it("sin movimientos lo dice", async () => {
    const { user } = renderShop();
    await pick(user, "Bolas", "Historial");
    expect(await within(await screen.findByRole("dialog", { name: "Historial" })).findByText("Todavía no hay movimientos.")).toBeInTheDocument();
  });

  it("con más de una página, «Siguientes» pide la siguiente y «Anteriores» vuelve", async () => {
    shop.products.moves.mockResolvedValue({
      items: [{ kind: "PURCHASE", id: "m1", at: "2026-11-01T10:00:00.000Z", units: 24, boxes: 1, costCents: null, amountCents: null, payment: null, partnerName: null, notes: null, byName: "Marta", cancelled: false }],
      total: 70, page: 1, pageSize: 30,
    });
    const { user } = renderShop();
    await pick(user, "Bolas", "Historial");
    const dialog = await screen.findByRole("dialog", { name: "Historial" });
    expect(await within(dialog).findByText("Página 1 de 3")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Anteriores" })).toBeDisabled();
    await user.click(within(dialog).getByRole("button", { name: "Siguientes" }));
    await waitFor(() => expect(shop.products.moves).toHaveBeenCalledWith("c1", "p1", 2));
    expect(await within(dialog).findByText("Página 2 de 3")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Anteriores" }));
    await waitFor(() => expect(within(dialog).getByText("Página 1 de 3")).toBeInTheDocument());
  });

  it("si el historial falla, dice qué no ha cargado y deja reintentar", async () => {
    shop.products.moves.mockRejectedValueOnce(new Error("x"));
    const { user } = renderShop();
    await pick(user, "Bolas", "Historial");
    const dialog = await screen.findByRole("dialog", { name: "Historial" });
    expect(await within(dialog).findByText("No se pudo cargar el historial")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: /Reintentar/ }));
    expect(await within(dialog).findByText("Todavía no hay movimientos.")).toBeInTheDocument();
  });
});
