/**
 * «Precios especiales» de Ajustes en el tema A: la lista con sus franjas, el
 * alta y la edición (días, desde, hasta y precio, con las mismas comprobaciones
 * del back), activar y desactivar, y borrar solo lo no usado (si ya se usó, se
 * propone desactivarlo). Sin test viejo con el que comparar: se cubre lo que hace
 * `accounts-part-prices-section.tsx`.
 */
import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
const accounts = vi.hoisted(() => ({ partPrices: { list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() } }));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: accounts,
}));

import { PartPrices } from "@/components/admin/cuentas-a/part-prices";
import { toast } from "@/lib/toast";
import type { PartPrice } from "@/lib/services/accounts";

const SLOT = { daysOfWeek: [1, 2, 3, 4, 5], startTime: "09:00", endTime: "14:00", priceCents: 500 };
const ALUMNO: PartPrice = { id: "pp1", name: "Alumno", kind: "STUDENT", perCourt: false, active: true, displayOrder: 1, slots: [SLOT] };
const AMIGO: PartPrice = {
  id: "pp2", name: "Amigo del club", kind: "SPECIAL", perCourt: true, active: false, displayOrder: 2,
  slots: [{ daysOfWeek: [6, 7], startTime: "10:00", endTime: "12:00", priceCents: 1200 }],
};

function renderSection() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={qc}>
      <PartPrices clubId="c1" />
    </QueryClientProvider>,
  );
  return { user };
}

const rowOf = async (name: string) =>
  within(await screen.findByRole("table", { name: "Precios especiales" })).getByRole("rowheader", { name: new RegExp(name) }).closest("tr") as HTMLElement;
async function pick(user: ReturnType<typeof userEvent.setup>, name: string, item: string) {
  await user.click(within(await rowOf(name)).getByRole("button", { name: `Más acciones de ${name}` }));
  await user.click(await screen.findByRole("menuitem", { name: item }));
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
  accounts.partPrices.list.mockResolvedValue([ALUMNO, AMIGO]);
  accounts.partPrices.create.mockResolvedValue(ALUMNO);
  accounts.partPrices.update.mockResolvedValue(ALUMNO);
  accounts.partPrices.remove.mockResolvedValue(undefined);
});

/** Rellena la franja `n` (1 es la primera) del formulario abierto. */
function fillSlot(dialog: HTMLElement, n: number, { days, start, end, price }: { days: string[]; start: string; end: string; price: string }) {
  const group = within(dialog).getByRole("group", { name: `Días de la franja ${n}` });
  for (const d of days) fireEvent.click(within(group).getByRole("checkbox", { name: d }));
  fireEvent.change(within(dialog).getByLabelText(`Desde de la franja ${n}`), { target: { value: start } });
  fireEvent.change(within(dialog).getByLabelText(`Hasta de la franja ${n}`), { target: { value: end } });
  fireEvent.change(within(dialog).getByLabelText(`Precio de la franja ${n}`), { target: { value: price } });
}

describe("lista", () => {
  it("enseña cada precio con su tipo, a quién se aplica, si está desactivado y sus franjas", async () => {
    renderSection();
    const alumno = await rowOf("Alumno");
    expect(alumno).toHaveTextContent("Alumno");
    expect(alumno).toHaveTextContent("Por jugador");
    expect(alumno).toHaveTextContent(/Lun–Vie · 09:00–14:00 · 5,00/);
    expect(alumno).not.toHaveTextContent("Desactivado");
    const amigo = await rowOf("Amigo del club");
    expect(amigo).toHaveTextContent("Especial");
    expect(amigo).toHaveTextContent("Pista entera");
    expect(amigo).toHaveTextContent("Desactivado");
    expect(amigo).toHaveTextContent(/Sáb, Dom · 10:00–12:00 · 12,00/);
  });

  it("sin precios lo dice", async () => {
    accounts.partPrices.list.mockResolvedValue([]);
    renderSection();
    expect(await screen.findByText("Todavía no hay precios especiales")).toBeInTheDocument();
  });

  it("mientras carga enseña el esqueleto", () => {
    accounts.partPrices.list.mockReturnValueOnce(new Promise(() => {}));
    renderSection();
    expect(screen.getByText("Cargando…")).toBeInTheDocument();
  });

  it("si la lista falla, dice qué no ha cargado y «Reintentar» la pide otra vez", async () => {
    accounts.partPrices.list.mockRejectedValueOnce(new Error("x"));
    const { user } = renderSection();
    expect(await screen.findByText("No se pudieron cargar los precios")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await rowOf("Alumno")).toBeInTheDocument();
  });
});

describe("alta", () => {
  it("manda el nombre, el tipo, a quién se aplica y las franjas con los días ordenados y el precio en céntimos", async () => {
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Nuevo precio" }));
    const dialog = await screen.findByRole("dialog", { name: "Nuevo precio" });
    await user.type(within(dialog).getByLabelText("Nombre"), " Profesor ");
    await user.selectOptions(within(dialog).getByLabelText("Tipo"), "STUDENT");
    await user.selectOptions(within(dialog).getByLabelText("Se aplica"), "court");
    fillSlot(dialog, 1, { days: ["Vie", "Lun"], start: "09:00", end: "14:00", price: "5,5" });
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));

    await waitFor(() =>
      expect(accounts.partPrices.create).toHaveBeenCalledWith("c1", {
        name: "Profesor", kind: "STUDENT", perCourt: true,
        slots: [{ daysOfWeek: [1, 5], startTime: "09:00", endTime: "14:00", priceCents: 550 }],
      }),
    );
    expect(toast.success).toHaveBeenCalledWith("Precio guardado");
  });

  it("por defecto es «Especial» y «Por jugador»", async () => {
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Nuevo precio" }));
    const dialog = await screen.findByRole("dialog", { name: "Nuevo precio" });
    await user.type(within(dialog).getByLabelText("Nombre"), "Amigo");
    fillSlot(dialog, 1, { days: ["Sáb"], start: "10:00", end: "12:00", price: "8" });
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(accounts.partPrices.create).toHaveBeenCalledWith("c1", expect.objectContaining({ kind: "SPECIAL", perCourt: false })),
    );
  });

  it("sin nombre ni franja válida no se manda y dice qué falta", async () => {
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Nuevo precio" }));
    const dialog = await screen.findByRole("dialog", { name: "Nuevo precio" });
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    expect(await within(dialog).findByText("Escribe el nombre")).toBeInTheDocument();
    expect(within(dialog).getByText("Franja 1: elige al menos un día.")).toBeInTheDocument();
    expect(accounts.partPrices.create).not.toHaveBeenCalled();
  });

  it("dos franjas que se pisan un mismo día no se aceptan", async () => {
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Nuevo precio" }));
    const dialog = await screen.findByRole("dialog", { name: "Nuevo precio" });
    await user.type(within(dialog).getByLabelText("Nombre"), "Alumno 2");
    fillSlot(dialog, 1, { days: ["Lun"], start: "09:00", end: "12:00", price: "5" });
    await user.click(within(dialog).getByRole("button", { name: "Añadir franja" }));
    fillSlot(dialog, 2, { days: ["Lun"], start: "11:00", end: "13:00", price: "6" });
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    expect(await within(dialog).findByText("Las franjas 1 y 2 se pisan en un mismo día. Ajusta las horas.")).toBeInTheDocument();
    expect(accounts.partPrices.create).not.toHaveBeenCalled();
  });

  it("una hora de inicio que no es anterior a la de fin no se acepta", async () => {
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Nuevo precio" }));
    const dialog = await screen.findByRole("dialog", { name: "Nuevo precio" });
    await user.type(within(dialog).getByLabelText("Nombre"), "X");
    fillSlot(dialog, 1, { days: ["Lun"], start: "14:00", end: "09:00", price: "5" });
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    expect(await within(dialog).findByText("Franja 1: la hora de inicio tiene que ser anterior a la de fin.")).toBeInTheDocument();
  });

  it("«Quitar la franja» no deja sin ninguna, y quita la que se pide", async () => {
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Nuevo precio" }));
    const dialog = await screen.findByRole("dialog", { name: "Nuevo precio" });
    expect(within(dialog).getByRole("button", { name: "Quitar la franja 1" })).toBeDisabled();
    await user.click(within(dialog).getByRole("button", { name: "Añadir franja" }));
    expect(within(dialog).getByText("Franja 2")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Quitar la franja 2" }));
    expect(within(dialog).queryByText("Franja 2")).not.toBeInTheDocument();
  });

  it("si el back dice que no, lo enseña y la ventana sigue abierta", async () => {
    accounts.partPrices.create.mockRejectedValueOnce(new Error("Ya hay un precio con ese nombre"));
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Nuevo precio" }));
    const dialog = await screen.findByRole("dialog", { name: "Nuevo precio" });
    await user.type(within(dialog).getByLabelText("Nombre"), "Alumno");
    fillSlot(dialog, 1, { days: ["Lun"], start: "09:00", end: "10:00", price: "5" });
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Ya hay un precio con ese nombre"));
    expect(screen.getByRole("dialog", { name: "Nuevo precio" })).toBeInTheDocument();
  });
});

describe("edición, activar y borrar", () => {
  it("editar rellena el formulario y guarda con PUT conservando si está activo y su orden", async () => {
    const { user } = renderSection();
    await user.click(within(await rowOf("Amigo del club")).getByRole("button", { name: "Editar Amigo del club" }));
    const dialog = await screen.findByRole("dialog", { name: "Editar precio" });
    expect(within(dialog).getByLabelText("Nombre")).toHaveValue("Amigo del club");
    expect(within(dialog).getByLabelText("Tipo")).toHaveValue("SPECIAL");
    expect(within(dialog).getByLabelText("Se aplica")).toHaveValue("court");
    expect(within(dialog).getByLabelText("Desde de la franja 1")).toHaveValue("10:00");
    expect(within(dialog).getByLabelText("Precio de la franja 1")).toHaveValue("12,00");
    expect(within(within(dialog).getByRole("group", { name: "Días de la franja 1" })).getByRole("checkbox", { name: "Sáb" })).toBeChecked();
    fireEvent.change(within(dialog).getByLabelText("Precio de la franja 1"), { target: { value: "13" } });
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));

    await waitFor(() =>
      expect(accounts.partPrices.update).toHaveBeenCalledWith("c1", "pp2", {
        name: "Amigo del club", kind: "SPECIAL", perCourt: true,
        slots: [{ daysOfWeek: [6, 7], startTime: "10:00", endTime: "12:00", priceCents: 1300 }],
        active: false, displayOrder: 2,
      }),
    );
  });

  it("desactivar manda el precio entero con active al revés, y uno desactivado ofrece «Activar»", async () => {
    const { user } = renderSection();
    await pick(user, "Alumno", "Desactivar");
    await waitFor(() =>
      expect(accounts.partPrices.update).toHaveBeenCalledWith("c1", "pp1", {
        name: "Alumno", kind: "STUDENT", perCourt: false, slots: [SLOT], active: false, displayOrder: 1,
      }),
    );
    await pick(user, "Amigo del club", "Activar");
    await waitFor(() =>
      expect(accounts.partPrices.update).toHaveBeenCalledWith("c1", "pp2", expect.objectContaining({ active: true })),
    );
  });

  it("borrar pide confirmación y, con ella, borra", async () => {
    const { user } = renderSection();
    await pick(user, "Alumno", "Borrar el precio");
    const dialog = await screen.findByRole("alertdialog", { name: "¿Borrar «Alumno»?" });
    expect(accounts.partPrices.remove).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Sí, borrar" }));
    await waitFor(() => expect(accounts.partPrices.remove).toHaveBeenCalledWith("c1", "pp1"));
    expect(toast.success).toHaveBeenCalledWith("Precio borrado");
  });

  it("«No, volver» no borra nada", async () => {
    const { user } = renderSection();
    await pick(user, "Alumno", "Borrar el precio");
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "No, volver" }));
    expect(accounts.partPrices.remove).not.toHaveBeenCalled();
  });

  it("si ya se usó (409), propone desactivarlo y, si se acepta, lo desactiva", async () => {
    accounts.partPrices.remove.mockRejectedValueOnce(Object.assign(new Error("x"), { code: "ACCOUNTS_IN_USE" }));
    const { user } = renderSection();
    await pick(user, "Alumno", "Borrar el precio");
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Sí, borrar" }));
    const offer = await screen.findByRole("alertdialog", { name: "Este precio ya se ha usado" });
    expect(toast.error).not.toHaveBeenCalled();
    await user.click(within(offer).getByRole("button", { name: "Desactivarlo" }));
    await waitFor(() =>
      expect(accounts.partPrices.update).toHaveBeenCalledWith("c1", "pp1", expect.objectContaining({ active: false })),
    );
  });

  it("si ya se usó y no se quiere desactivar, se queda como está", async () => {
    accounts.partPrices.remove.mockRejectedValueOnce(Object.assign(new Error("x"), { code: "ACCOUNTS_IN_USE" }));
    const { user } = renderSection();
    await pick(user, "Alumno", "Borrar el precio");
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Sí, borrar" }));
    await user.click(within(await screen.findByRole("alertdialog", { name: "Este precio ya se ha usado" })).getByRole("button", { name: "Dejarlo como está" }));
    expect(accounts.partPrices.update).not.toHaveBeenCalled();
  });

  it("otro error al borrar se dice tal cual", async () => {
    accounts.partPrices.remove.mockRejectedValueOnce(new Error("No se ha podido borrar"));
    const { user } = renderSection();
    await pick(user, "Alumno", "Borrar el precio");
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Sí, borrar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se ha podido borrar"));
  });
});
