/**
 * «Gastos e ingresos» en A (R4 E3a, F8-C1): lista por mes con filtros y totales, nuevo gasto con
 * sus avisos, pagar un pendiente, ver, añadir y borrar un justificante (URL firmada en otra
 * pestaña) y borrar con confirmación. Port de `ledger-entries-section.test.tsx`: los botones de
 * «Editar» y «Borrar» están ahora en el «⋯» de la fila, y «Borrar justificante» pide confirmar.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/use-club-time-zone", () => ({
  useClubTimeZone: () => ({ timeZone: "Europe/Madrid", isError: false, refetch: vi.fn() }),
}));
const ledger = vi.hoisted(() => ({
  categories: { list: vi.fn() },
  entries: { list: vi.fn(), create: vi.fn(), update: vi.fn(), pay: vi.fn(), remove: vi.fn() },
  attachments: { upload: vi.fn(), url: vi.fn(), remove: vi.fn() },
  recurring: { list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));
vi.mock("@/lib/services/ledger", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/ledger")>()),
  ledgerService: ledger,
}));
const accounts = vi.hoisted(() => ({ partners: { list: vi.fn() } }));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: accounts,
}));

import { LedgerEntries } from "@/components/admin/cuentas-a/ledger-entries";
import { toast } from "@/lib/toast";

const CATEGORIES = [
  { id: "cat-luz", name: "Luz", kind: "EXPENSE", activity: "COURTS", vatPercent: 21, systemKey: "ELECTRICITY", active: true, displayOrder: 10, inUse: true },
  { id: "cat-tienda", name: "Compras de la tienda", kind: "EXPENSE", activity: "SHOP", vatPercent: 21, systemKey: "SHOP_PURCHASES", active: true, displayOrder: 20, inUse: false },
  { id: "cat-entr", name: "Entrenadores", kind: "EXPENSE", activity: "ACADEMY", vatPercent: 21, systemKey: "COACHES", active: true, displayOrder: 5, inUse: true },
  { id: "cat-pat", name: "Patrocinios", kind: "INCOME", activity: "OTHER", vatPercent: 21, systemKey: "SPONSORSHIP", active: true, displayOrder: 30, inUse: false },
];

const entry = (extra: Record<string, unknown> = {}) => ({
  id: "e1", kind: "EXPENSE", categoryId: "cat-luz", categoryName: "Luz", activity: "COURTS",
  date: "2026-11-10", imputedMonth: null, amountCents: 8000, payment: "BANK", partnerId: null,
  partnerName: null, paidOn: null, concept: "Recibo de noviembre", note: null, noReceipt: false,
  recurringId: null, coachStaffId: null, coachName: null, attachments: [], needsReceipt: false,
  receiptsRetired: false, createdByName: "Dueño", createdAt: "2026-11-10T10:00:00Z", ...extra,
});

const page = (items: unknown[], totals = { incomeCents: 0, expenseCents: 8000, pendingCents: 0 }) => ({
  items, total: items.length, page: 1, pageSize: 50, totals,
});

function renderSection() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={qc}>
      <LedgerEntries clubId="c1" />
    </QueryClientProvider>,
  );
  return { user, invalidate };
}

/** Abre el «⋯» de una fila y elige una de sus acciones. */
async function fromMenu(user: ReturnType<typeof userEvent.setup>, concept: string, item: string) {
  await user.click(await screen.findByRole("button", { name: `Más acciones de ${concept}` }));
  await user.click(await screen.findByRole("menuitem", { name: item }));
}

beforeEach(() => {
  vi.clearAllMocks();
  // Segmented mide la pantalla: en el PC, los segmentos
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  ledger.categories.list.mockResolvedValue(CATEGORIES);
  ledger.entries.list.mockResolvedValue(page([entry()]));
  ledger.recurring.list.mockResolvedValue([]);
  accounts.partners.list.mockResolvedValue([{ id: "s1", name: "Marta", active: true }]);
});
afterEach(() => vi.unstubAllGlobals());

describe("lista", () => {
  it("pide el mes en curso entero y enseña los totales del filtro", async () => {
    ledger.entries.list.mockResolvedValue(page([entry()], { incomeCents: 3000, expenseCents: 8000, pendingCents: 2000 }));
    renderSection();
    expect(await screen.findByText("Recibo de noviembre")).toBeInTheDocument();
    const filter = ledger.entries.list.mock.calls[0][1];
    expect(filter.from).toMatch(/^\d{4}-\d{2}-01$/);
    expect(filter.to).toMatch(/^\d{4}-\d{2}-(28|29|30|31)$/);
    const totals = within(screen.getByRole("group", { name: "Totales" }));
    expect(totals.getByText("30,00 €")).toBeInTheDocument();
    expect(totals.getByText("80,00 €")).toBeInTheDocument();
    expect(totals.getByText("−50,00 €")).toBeInTheDocument();
    expect(totals.getByText("20,00 € sin pagar")).toBeInTheDocument();
  });

  it("los filtros viajan al back: «Sin justificante», el tipo y la categoría", async () => {
    const { user } = renderSection();
    await screen.findByText("Recibo de noviembre");
    await user.click(screen.getByRole("checkbox", { name: "Sin justificante" }));
    await waitFor(() => expect(ledger.entries.list.mock.calls.at(-1)?.[1].missingReceipt).toBe(true));
    await user.click(screen.getByRole("button", { name: "Ingresos" }));
    await waitFor(() => expect(ledger.entries.list.mock.calls.at(-1)?.[1].kind).toBe("INCOME"));
    // Con un tipo elegido, la categoría solo ofrece las de ese tipo
    const select = screen.getByLabelText("Categoría");
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual(["Todas las categorías", "Patrocinios"]);
    await user.selectOptions(select, "cat-pat");
    await waitFor(() => expect(ledger.entries.list.mock.calls.at(-1)?.[1].categoryId).toBe("cat-pat"));
  });

  it("al cambiar de mes pide el anterior", async () => {
    const { user } = renderSection();
    await screen.findByText("Recibo de noviembre");
    const before = ledger.entries.list.mock.calls[0][1].from as string;
    await user.click(screen.getByRole("button", { name: "Mes anterior" }));
    await waitFor(() => expect(ledger.entries.list.mock.calls.at(-1)?.[1].from).not.toBe(before));
  });

  it("un apunte pasado su plazo dice que el justificante se retiró por antigüedad", async () => {
    ledger.entries.list.mockResolvedValue(
      page([entry({ receiptsRetired: true, concept: "Concepto retirado por antigüedad" }), entry({ id: "e2", concept: "Reciente" })]),
    );
    renderSection();
    expect(await screen.findByText("Justificante retirado por antigüedad")).toBeInTheDocument();
    expect(screen.getAllByText("Justificante retirado por antigüedad")).toHaveLength(1);
  });

  it("marca los gastos sin justificante y los pendientes", async () => {
    ledger.entries.list.mockResolvedValue(
      page([entry({ needsReceipt: true, payment: "PENDING" }), entry({ id: "e2", concept: "Sin ticket", noReceipt: true })]),
    );
    renderSection();
    expect(await screen.findByText("Falta el justificante")).toBeInTheDocument();
    expect(screen.getByText("Sin pagar")).toBeInTheDocument();
    expect(screen.getByText("No hay ticket")).toBeInTheDocument();
  });

  it("un mes sin apuntes lo dice", async () => {
    ledger.entries.list.mockResolvedValue(page([]));
    renderSection();
    expect(await screen.findByText(/No hay apuntes en/)).toBeInTheDocument();
  });

  it("con filtros y sin resultados, dice «con estos filtros» y «Quitar filtros» los deshace", async () => {
    const { user } = renderSection();
    await screen.findByText("Recibo de noviembre");
    ledger.entries.list.mockResolvedValue(page([]));
    await user.click(screen.getByRole("checkbox", { name: "Sin justificante" }));
    expect(await screen.findByText(/con estos filtros/)).toBeInTheDocument();
    ledger.entries.list.mockResolvedValue(page([entry()]));
    await user.click(screen.getByRole("button", { name: "Quitar filtros" }));
    expect(await screen.findByText("Recibo de noviembre")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Sin justificante" })).not.toBeChecked();
  });

  it("si no llegan los apuntes, lo dice y se puede reintentar", async () => {
    ledger.entries.list.mockRejectedValueOnce(new Error("Sin conexión"));
    const { user } = renderSection();
    expect(await screen.findByText("No se pudieron cargar los apuntes")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await screen.findByText("Recibo de noviembre")).toBeInTheDocument();
  });
});

describe("justificantes", () => {
  const WITH_RECEIPT = entry({ attachments: [{ id: "a1", fileName: "ticket.jpg", mimeType: "image/jpeg", bytes: 1000 }] });

  it("ver un justificante pide la URL firmada y la abre en otra pestaña", async () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    ledger.entries.list.mockResolvedValue(page([WITH_RECEIPT]));
    ledger.attachments.url.mockResolvedValue({ url: "https://firmada.test/x", expiresAt: "2026-11-10T10:05:00Z" });
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: "Ver justificante ticket.jpg" }));
    await waitFor(() => expect(open).toHaveBeenCalledWith("https://firmada.test/x", "_blank", "noopener,noreferrer"));
    expect(ledger.attachments.url).toHaveBeenCalledWith("c1", "a1");
    open.mockRestore();
  });

  it("borrar un justificante pide confirmar y no borra hasta entonces", async () => {
    ledger.entries.list.mockResolvedValue(page([WITH_RECEIPT]));
    ledger.attachments.remove.mockResolvedValue(undefined);
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Borrar justificante ticket.jpg" }));
    const confirm = await screen.findByRole("alertdialog", { name: "¿Borrar este justificante?" });
    expect(ledger.attachments.remove).not.toHaveBeenCalled();
    await user.click(within(confirm).getByRole("button", { name: "Volver" }));
    expect(ledger.attachments.remove).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Borrar justificante ticket.jpg" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Borrar justificante" }));
    await waitFor(() => expect(ledger.attachments.remove).toHaveBeenCalledWith("c1", "a1"));
    expect(toast.success).toHaveBeenCalledWith("Justificante borrado");
  });

  it("«Justificante» es la acción principal de un gasto al que le falta, y sube el PDF elegido", async () => {
    ledger.entries.list.mockResolvedValue(page([entry({ needsReceipt: true })]));
    ledger.attachments.upload.mockResolvedValue({});
    const { user } = renderSection();
    const pick = await screen.findByRole("button", { name: "Añadir justificante a Recibo de noviembre" });
    expect(pick).toHaveTextContent("Justificante");
    await user.click(pick);
    const pdf = new File(["%PDF"], "recibo.pdf", { type: "application/pdf" });
    await user.upload(screen.getByLabelText("Elegir justificante"), pdf);
    await waitFor(() => expect(ledger.attachments.upload).toHaveBeenCalled());
    const [club, id, blob, name] = ledger.attachments.upload.mock.calls[0];
    expect([club, id, name]).toEqual(["c1", "e1", "recibo.pdf"]);
    expect(blob).toBe(pdf);
    expect(toast.success).toHaveBeenCalledWith("Justificante subido");
  });

  it("un fichero que no es foto ni PDF no se sube", async () => {
    ledger.entries.list.mockResolvedValue(page([entry({ needsReceipt: true })]));
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Añadir justificante a Recibo de noviembre" }));
    // `applyAccept: false`: el navegador ya filtraría por tipo; aquí se prueba la guarda del componente
    const sneaky = userEvent.setup({ applyAccept: false });
    await sneaky.upload(screen.getByLabelText("Elegir justificante"), new File(["x"], "nota.txt", { type: "text/plain" }));
    expect(toast.error).toHaveBeenCalledWith("Solo se admiten fotos (JPEG, PNG o WEBP) o PDF.");
    expect(ledger.attachments.upload).not.toHaveBeenCalled();
  });
});

describe("pagar un gasto pendiente", () => {
  it("elige cómo se pagó y manda el día", async () => {
    ledger.entries.list.mockResolvedValue(page([entry({ payment: "PENDING" })]));
    ledger.entries.pay.mockResolvedValue(entry());
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Pagar Recibo de noviembre" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("radio", { name: "Caja" }));
    await user.click(within(dialog).getByRole("button", { name: "Marcar como pagado" }));
    await waitFor(() => expect(ledger.entries.pay).toHaveBeenCalled());
    const [, id, body] = ledger.entries.pay.mock.calls[0];
    expect(id).toBe("e1");
    expect(body).toMatchObject({ payment: "CASH", partnerId: null });
    expect(body.paidOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(toast.success).toHaveBeenCalledWith("Gasto pagado");
  });

  it("«De su bolsillo» exige socio antes de pagar", async () => {
    ledger.entries.list.mockResolvedValue(page([entry({ payment: "PENDING" })]));
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Pagar Recibo de noviembre" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("radio", { name: "De su bolsillo" }));
    await user.click(within(dialog).getByRole("button", { name: "Marcar como pagado" }));
    expect(await within(dialog).findByText("Elige el socio")).toBeInTheDocument();
    expect(ledger.entries.pay).not.toHaveBeenCalled();
  });
});

describe("editar un pago a un entrenador", () => {
  it("no ofrece «Pendiente de pago» y conserva su categoría", async () => {
    ledger.entries.list.mockResolvedValue(
      page([entry({ categoryId: "cat-entr", categoryName: "Entrenadores", coachStaffId: "co1", coachName: "Marta", concept: "Entrenador: Marta" })]),
    );
    const { user } = renderSection();
    await fromMenu(user, "Entrenador: Marta", "Editar");
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByRole("radio", { name: "Pendiente de pago" })).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText("Categoría")).toHaveDisplayValue("Entrenadores");
  });

  it("un gasto normal sí ofrece «Pendiente de pago» al editarlo", async () => {
    const { user } = renderSection();
    await fromMenu(user, "Recibo de noviembre", "Editar");
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("radio", { name: "Pendiente de pago" })).toBeInTheDocument();
  });

  it("guardar manda el apunte con su id", async () => {
    ledger.entries.update.mockResolvedValue(entry());
    const { user } = renderSection();
    await fromMenu(user, "Recibo de noviembre", "Editar");
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Importe")).toHaveValue("80,00");
    fireEvent.change(within(dialog).getByLabelText("Importe"), { target: { value: "90" } });
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(ledger.entries.update).toHaveBeenCalled());
    const [club, id, body] = ledger.entries.update.mock.calls[0];
    expect([club, id]).toEqual(["c1", "e1"]);
    expect(body).toMatchObject({ amountCents: 9000, categoryId: "cat-luz", concept: "Recibo de noviembre" });
    expect(toast.success).toHaveBeenCalledWith("Apunte guardado");
  });
});

describe("borrar", () => {
  it("pide confirmación y borra", async () => {
    ledger.entries.remove.mockResolvedValue(undefined);
    const { user } = renderSection();
    await fromMenu(user, "Recibo de noviembre", "Borrar");
    expect(ledger.entries.remove).not.toHaveBeenCalled();
    await user.click(within(await screen.findByRole("alertdialog", { name: "¿Borrar este apunte?" })).getByRole("button", { name: "Borrar" }));
    await waitFor(() => expect(ledger.entries.remove).toHaveBeenCalledWith("c1", "e1"));
    expect(toast.success).toHaveBeenCalledWith("Apunte borrado");
  });

  it("borrar un apunte recarga la caja y el cierre de caja: si era en efectivo, cambia lo esperado", async () => {
    ledger.entries.remove.mockResolvedValue(undefined);
    const { user, invalidate } = renderSection();
    await fromMenu(user, "Recibo de noviembre", "Borrar");
    await user.click(within(await screen.findByRole("alertdialog", { name: "¿Borrar este apunte?" })).getByRole("button", { name: "Borrar" }));
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["cash-closure", "c1"] }));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["club-cash", "c1"] });
  });

  it("el pago a un entrenador avisa de que borrarlo lo deshace", async () => {
    ledger.entries.list.mockResolvedValue(
      page([entry({ coachStaffId: "co1", coachName: "Marta", concept: "Entrenador: Marta" })]),
    );
    const { user } = renderSection();
    await fromMenu(user, "Entrenador: Marta", "Borrar");
    expect(await screen.findByRole("alertdialog")).toHaveTextContent(/Es un pago a un entrenador/);
  });
});

describe("nuevo gasto e ingreso", () => {
  const open = async (name: "Nuevo gasto" | "Nuevo ingreso") => {
    const { user, invalidate } = renderSection();
    await screen.findByText("Recibo de noviembre");
    await user.click(screen.getByRole("button", { name }));
    return { user, invalidate, dialog: await screen.findByRole("dialog") };
  };

  it("no guarda sin importe ni concepto y los marca", async () => {
    const { user, dialog } = await open("Nuevo gasto");
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    expect(await within(dialog).findByText(/importe válido/)).toBeInTheDocument();
    expect(within(dialog).getByText("Escribe el concepto")).toBeInTheDocument();
    // El foco va al primer campo con error
    expect(within(dialog).getByLabelText("Importe")).toHaveFocus();
    expect(ledger.entries.create).not.toHaveBeenCalled();
  });

  it("un gasto en caja se manda con su importe en céntimos y su categoría", async () => {
    ledger.entries.create.mockResolvedValue(entry());
    const { user, dialog } = await open("Nuevo gasto");
    fireEvent.change(within(dialog).getByLabelText("Importe"), { target: { value: "12,50" } });
    fireEvent.change(within(dialog).getByLabelText("Concepto"), { target: { value: "Bombillas" } });
    await user.click(within(dialog).getByRole("radio", { name: "Caja" }));
    expect(within(dialog).getByText(/baja el efectivo que debe haber/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(ledger.entries.create).toHaveBeenCalled());
    expect(ledger.entries.create.mock.calls[0][1]).toMatchObject({
      categoryId: "cat-luz", amountCents: 1250, payment: "CASH", concept: "Bombillas", partnerId: null, imputedMonth: null,
    });
    expect(toast.success).toHaveBeenCalledWith("Gasto apuntado");
  });

  it("guardar un apunte recarga la caja y el cierre de caja", async () => {
    ledger.entries.create.mockResolvedValue(entry());
    const { user, invalidate, dialog } = await open("Nuevo gasto");
    fireEvent.change(within(dialog).getByLabelText("Importe"), { target: { value: "12,50" } });
    fireEvent.change(within(dialog).getByLabelText("Concepto"), { target: { value: "Bombillas" } });
    await user.click(within(dialog).getByRole("radio", { name: "Caja" }));
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(ledger.entries.create).toHaveBeenCalled());
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["cash-closure", "c1"] }));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["club-cash", "c1"] });
  });

  it("«De su bolsillo» exige socio", async () => {
    const { user, dialog } = await open("Nuevo gasto");
    fireEvent.change(within(dialog).getByLabelText("Importe"), { target: { value: "5" } });
    fireEvent.change(within(dialog).getByLabelText("Concepto"), { target: { value: "Tornillos" } });
    await user.click(within(dialog).getByRole("radio", { name: "De su bolsillo" }));
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    expect(await within(dialog).findByText("Elige el socio")).toBeInTheDocument();
    expect(ledger.entries.create).not.toHaveBeenCalled();
    // Con el socio elegido, se manda con su id
    await user.selectOptions(within(dialog).getByLabelText("¿Qué socio lo pagó?"), "s1");
    ledger.entries.create.mockResolvedValue(entry());
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(ledger.entries.create).toHaveBeenCalled());
    expect(ledger.entries.create.mock.calls[0][1]).toMatchObject({ payment: "PARTNER", partnerId: "s1" });
  });

  it("«Pendiente» solo se ofrece en gastos", async () => {
    const { user, dialog } = await open("Nuevo gasto");
    expect(within(dialog).getByRole("radio", { name: "Pendiente de pago" })).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "Nuevo ingreso" }));
    const income = await screen.findByRole("dialog");
    expect(within(income).queryByRole("radio", { name: "Pendiente de pago" })).not.toBeInTheDocument();
    expect(within(income).getByText(/Lo que se cobra en el panel ya cuenta solo/)).toBeInTheDocument();
  });

  it("no ofrece la categoría de entrenadores: se paga desde Entrenadores", async () => {
    const { dialog } = await open("Nuevo gasto");
    const options = within(within(dialog).getByLabelText("Categoría")).getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(["Luz", "Compras de la tienda"]);
  });

  it("la fecha y el mes llevan como mínimo el primer día que se conserva (6 años) y una fecha anterior no se envía", async () => {
    const { user, dialog } = await open("Nuevo gasto");
    const year = new Date().getFullYear() - 6;
    expect((within(dialog).getByLabelText("Fecha") as HTMLInputElement).min).toBe(`${year}-01-01`);
    await user.click(within(dialog).getByRole("checkbox", { name: "Cuenta en otro mes" }));
    expect((within(dialog).getByLabelText("Mes al que cuenta") as HTMLInputElement).min).toBe(`${year}-01`);
    // Con una errata en el año el formulario no se envía y lo explica
    fireEvent.change(within(dialog).getByLabelText("Fecha"), { target: { value: `${year - 10}-11-10` } });
    fireEvent.change(within(dialog).getByLabelText("Importe"), { target: { value: "5" } });
    fireEvent.change(within(dialog).getByLabelText("Concepto"), { target: { value: "Tornillos" } });
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    expect(await within(dialog).findByText(/Las cuentas se conservan 6 años/)).toBeInTheDocument();
    expect(ledger.entries.create).not.toHaveBeenCalled();
  });

  it("con una categoría de tienda avisa de no repetir las compras de cajas", async () => {
    const { user, dialog } = await open("Nuevo gasto");
    const aviso = /Las compras de Tienda → Compra de cajas ya cuentan: no las repitas aquí\./;
    expect(within(dialog).queryByText(aviso)).not.toBeInTheDocument();
    await user.selectOptions(within(dialog).getByLabelText("Categoría"), "cat-tienda");
    expect(within(dialog).getByText(aviso)).toBeInTheDocument();
  });

  it("al cerrar con cambios sin guardar pregunta antes de perderlos; sin cambios, cierra", async () => {
    const { user, dialog } = await open("Nuevo gasto");
    await user.click(within(dialog).getByRole("button", { name: "Cerrar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "Nuevo gasto" }));
    const again = await screen.findByRole("dialog");
    fireEvent.change(within(again).getByLabelText("Concepto"), { target: { value: "Bombillas" } });
    await user.click(within(again).getByRole("button", { name: "Cerrar" }));
    expect(await screen.findByRole("alertdialog", { name: "¿Descartar los cambios?" })).toBeInTheDocument();
    expect(ledger.entries.create).not.toHaveBeenCalled();
  });
});
