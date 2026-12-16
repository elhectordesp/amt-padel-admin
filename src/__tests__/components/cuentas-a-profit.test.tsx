/**
 * «Socios y reparto» de Cuentas en el tema A: sin empezar, cargando y con error,
 * las tarjetas de los socios, el disponible desglosado (con el fondo restado), la
 * tabla de meses, «Repartir» en tres pasos (importes sugeridos, resumen y
 * confirmación), la lista de repartos con borrar y los permisos. Mismos casos que
 * la sección de hoy (`accounts-profit-section.test.tsx`).
 */
import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
const access = vi.hoisted(() => ({ write: true }));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({ roles: ["OWNER"], can: (_a: string, level = "read") => (level === "write" ? access.write : true) }),
}));
const tre = vi.hoisted(() => ({ summary: vi.fn(), statement: vi.fn() }));
vi.mock("@/lib/services/treasury", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/treasury")>()),
  treasuryService: { ...tre, transfers: { create: vi.fn() }, counts: {} },
}));
const prof = vi.hoisted(() => ({
  summary: vi.fn(),
  shares: { list: vi.fn(), create: vi.fn(), remove: vi.fn() },
  partnerShares: { get: vi.fn(), set: vi.fn() },
}));
vi.mock("@/lib/services/profit", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/profit")>()),
  profitService: prof,
}));
const acc = vi.hoisted(() => ({ partners: vi.fn() }));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: { partners: { list: acc.partners, create: vi.fn(), update: vi.fn() } },
}));
vi.mock("@/lib/use-club-time-zone", () => ({ useClubTimeZone: () => ({ timeZone: "Europe/Madrid", isError: false, refetch: vi.fn() }) }));

import { Profit } from "@/components/admin/cuentas-a/profit";
import { toast } from "@/lib/toast";

const place = (p: string, partnerId: string | null, label: string, balanceCents: number) => ({
  place: p, partnerId, label, balanceCents, lastCount: null,
});
const TREASURY = {
  started: true,
  startDate: "2026-09-01",
  today: "2026-11-25",
  places: [
    place("CASH", null, "Caja", 50000),
    place("BANK", null, "Banco", 200000),
    place("PARTNER_HELD", "a", "Guardado por Ana", 10000),
    place("PARTNER_ACCOUNT", "a", "Cuenta de Ana con el club", 12000),
    place("PARTNER_HELD", "b", "Guardado por Bea", 0),
    place("PARTNER_ACCOUNT", "b", "Cuenta de Bea con el club", -8000),
  ],
  totalCents: 260000,
  partners: [
    { partnerId: "a", name: "Ana", active: true, heldCents: 10000, accountCents: 12000 },
    { partnerId: "b", name: "Bea", active: true, heldCents: 0, accountCents: -8000 },
  ],
  unplaced: { count: 0, cents: 0 },
  fundCents: 5000,
};
const PROFIT = {
  started: true,
  year: 2026,
  months: [
    {
      period: "2026-10", ended: true, resultCents: 100000,
      parts: [
        { partnerId: "a", name: "Ana", active: true, partCents: 50000, sharedCents: 10000, pendingCents: 40000, overSharedCents: 0, suggestedCents: 40000 },
        { partnerId: "b", name: "Bea", active: true, partCents: 50000, sharedCents: 0, pendingCents: 50000, overSharedCents: 0, suggestedCents: 30000 },
      ],
    },
    {
      period: "2026-11", ended: false, resultCents: 20000,
      parts: [
        { partnerId: "a", name: "Ana", active: true, partCents: 10000, sharedCents: 0, pendingCents: 10000, overSharedCents: 0, suggestedCents: 0 },
        { partnerId: "b", name: "Bea", active: true, partCents: 10000, sharedCents: 0, pendingCents: 10000, overSharedCents: 0, suggestedCents: 0 },
      ],
    },
  ],
  partners: [
    { partnerId: "a", name: "Ana", active: true },
    { partnerId: "b", name: "Bea", active: true },
  ],
  available: {
    cashCents: 50000, bankCents: 200000, heldCents: 10000, partnerAccountsCents: 4000,
    coachesOwedCents: 20000, unpaidExpensesCents: 10000, fundCents: 5000, reserveCents: 100000, availableCents: 129000,
  },
  sharesValid: true,
  warnings: [],
};
const SHARE = {
  id: "r1", period: "2026-10", date: "2026-11-02", partnerId: "a", partnerName: "Ana", amountCents: 10000,
  fromPlace: "BANK", note: "Primer reparto", createdAt: "2026-11-02T10:00:00Z", createdByName: "Héctor",
};

function renderProfit() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <Profit clubId="c1" />
    </QueryClientProvider>,
  );
}

beforeAll(() => {
  // jsdom no trae matchMedia (el PC: segmentados, ventanas centradas) ni scrollIntoView
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {},
  }));
  Element.prototype.scrollIntoView = vi.fn();
});
afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  vi.clearAllMocks();
  access.write = true;
  tre.summary.mockResolvedValue(TREASURY);
  tre.statement.mockResolvedValue({ started: true, openingCents: 0, rows: [], closingCents: 0 });
  prof.summary.mockResolvedValue(PROFIT);
  prof.shares.list.mockResolvedValue({ started: true, shares: [SHARE] });
  prof.shares.create.mockResolvedValue({ shares: [SHARE] });
  prof.shares.remove.mockResolvedValue(undefined);
  prof.partnerShares.get.mockResolvedValue({ sets: [], lockedUntil: null });
  acc.partners.mockResolvedValue([{ id: "a", name: "Ana", active: true }, { id: "b", name: "Bea", active: true }]);
});

describe("antes de ver el reparto", () => {
  it("sin empezar la tesorería, explica y lleva a Ajustes sin pedir el reparto", async () => {
    tre.summary.mockResolvedValue({ started: false });
    renderProfit();
    expect(await screen.findByRole("link", { name: "Ir a Ajustes" })).toHaveAttribute("href", "/mi-club/cuentas?tab=ajustes");
    expect(prof.summary).not.toHaveBeenCalled();
  });

  it("mientras llega el resumen enseña el esqueleto", () => {
    tre.summary.mockReturnValue(new Promise(() => {}));
    renderProfit();
    expect(screen.getByRole("status")).toHaveTextContent("Cargando");
  });

  it("si la tesorería falla, lo dice y deja reintentar", async () => {
    tre.summary.mockRejectedValueOnce(new Error("x"));
    renderProfit();
    expect(await screen.findByText("No se pudo cargar la tesorería")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await screen.findByRole("region", { name: "Beneficio por meses" })).toBeInTheDocument();
  });

  it("si el reparto falla, lo dice sin quitar las listas de debajo", async () => {
    prof.summary.mockRejectedValueOnce(new Error("x"));
    renderProfit();
    expect(await screen.findByText("No se pudo cargar el reparto")).toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "Repartos" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await screen.findByRole("region", { name: "Dinero disponible" })).toBeInTheDocument();
  });

  it("con la tesorería empezada pero el reparto sin empezar, explica lo mismo", async () => {
    prof.summary.mockResolvedValue({ started: false });
    renderProfit();
    expect(await screen.findByRole("link", { name: "Ir a Ajustes" })).toBeInTheDocument();
  });
});

describe("Socios y reparto", () => {
  it("cada socio con lo que guarda, su cuenta en frase y lo repartido en el año", async () => {
    renderProfit();
    const ana = await screen.findByRole("group", { name: "Ana" });
    expect(ana).toHaveTextContent("100,00");
    expect(ana).toHaveTextContent("Tiene 120,00");
    await waitFor(() => expect(ana).toHaveTextContent("Repartido en 2026: 100,00"));
    expect(screen.getByRole("group", { name: "Bea" })).toHaveTextContent("El club le debe 80,00");
    expect(prof.summary).toHaveBeenCalledWith("c1", "2026");
  });

  it("sin socios, lo dice y manda a «Socios del club»", async () => {
    tre.summary.mockResolvedValue({ ...TREASURY, partners: [] });
    acc.partners.mockResolvedValue([]);
    renderProfit();
    expect(await screen.findByText("Todavía no hay socios")).toBeInTheDocument();
  });

  it("el disponible enseña de dónde sale cada resta y el fondo", async () => {
    renderProfit();
    const disponible = await screen.findByRole("region", { name: "Dinero disponible" });
    expect(disponible).toHaveTextContent("Debido a entrenadores");
    expect(disponible).toHaveTextContent("Fondo (no se reparte)");
    expect(disponible).toHaveTextContent("−50,00");
    expect(disponible).toHaveTextContent("Colchón");
    expect(disponible).toHaveTextContent("1.290,00");
  });

  it("la tabla de meses da el pendiente de cada socio y solo deja repartir un mes acabado", async () => {
    renderProfit();
    const tabla = await screen.findByRole("region", { name: "Beneficio por meses" });
    expect(tabla).toHaveTextContent("octubre de 2026");
    expect(tabla).toHaveTextContent(/de 500,00.+ · repartido 100,00/);
    expect(tabla).toHaveTextContent("En curso");
    expect(within(tabla).getAllByRole("button", { name: /^Repartir/ })).toHaveLength(1);
    expect(within(tabla).getByRole("button", { name: "Repartir octubre de 2026" })).toBeEnabled();
  });

  it("un año sin meses lo dice", async () => {
    prof.summary.mockResolvedValue({ ...PROFIT, months: [] });
    renderProfit();
    expect(await screen.findByText("Este año no tiene meses con la tesorería empezada.")).toBeInTheDocument();
  });

  it("con varios años, el selector pide el reparto del elegido", async () => {
    tre.summary.mockResolvedValue({ ...TREASURY, startDate: "2025-11-01" });
    renderProfit();
    const select = await screen.findByLabelText("Año");
    await waitFor(() => expect(prof.summary).toHaveBeenCalledWith("c1", "2026"));
    fireEvent.change(select, { target: { value: "2025" } });
    await waitFor(() => expect(prof.summary).toHaveBeenCalledWith("c1", "2025"));
    expect(prof.shares.list).toHaveBeenCalledWith("c1", "2025");
  });

  it("con las partes rotas avisa, ofrece fijarlas y no deja repartir", async () => {
    prof.summary.mockResolvedValue({ ...PROFIT, sharesValid: false, warnings: ["Las partes no suman 100 %"] });
    renderProfit();
    expect(await screen.findByText("Las partes no suman 100 %")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fijar las partes" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Repartir octubre de 2026" })).toBeDisabled();
  });

  it("sin dinero disponible no deja repartir", async () => {
    prof.summary.mockResolvedValue({ ...PROFIT, available: { ...PROFIT.available, availableCents: 0 } });
    renderProfit();
    expect(await screen.findByRole("button", { name: "Repartir octubre de 2026" })).toBeDisabled();
  });

  it("«Mover dinero» de un socio abre el diálogo con el socio ya puesto", async () => {
    renderProfit();
    const bea = await screen.findByRole("group", { name: "Bea" });
    fireEvent.click(within(bea).getByRole("button", { name: "Mover dinero de Bea" }));
    const dialog = await screen.findByRole("dialog", { name: "Mover dinero" });
    expect(within(dialog).getByLabelText("Socio")).toHaveValue("b");
    expect(within(dialog).getByRole("radio", { name: "Un socio guarda efectivo" })).toBeChecked();
  });

  it("«Extracto» de un socio pide el de su cuenta", async () => {
    renderProfit();
    const bea = await screen.findByRole("group", { name: "Bea" });
    fireEvent.click(within(bea).getByRole("button", { name: "Extracto de Bea" }));
    await waitFor(() => expect(tre.statement).toHaveBeenCalledWith("c1", expect.objectContaining({ place: "PARTNER_ACCOUNT", partnerId: "b", to: "2026-11-25" })));
    expect(screen.getByLabelText("Sitio")).toHaveValue("PARTNER_ACCOUNT:b");
  });
});

describe("Repartir", () => {
  const open = async () => {
    renderProfit();
    fireEvent.click(await screen.findByRole("button", { name: "Repartir octubre de 2026" }));
    return screen.findByRole("dialog", { name: "Repartir octubre de 2026" });
  };

  it("sugiere los importes, resume y pide una segunda confirmación", async () => {
    const dialog = await open();
    expect(within(dialog).getByRole("textbox", { name: "Importe de Ana" })).toHaveValue("400,00");
    expect(within(dialog).getByRole("textbox", { name: "Importe de Bea" })).toHaveValue("300,00");

    fireEvent.change(within(dialog).getByRole("textbox", { name: "Importe de Bea" }), { target: { value: "200" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Revisar" }));
    const resumen = await screen.findByRole("list", { name: "Resumen del reparto" });
    expect(resumen).toHaveTextContent("600,00");
    expect(prof.shares.create).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Apuntar reparto" }));
    // Aún no se ha apuntado: falta la confirmación
    expect(prof.shares.create).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Sí, apuntar" }));

    await waitFor(() => expect(prof.shares.create).toHaveBeenCalledWith("c1", {
      period: "2026-10",
      date: "2026-11-25",
      fromPlace: "CASH",
      lines: [{ partnerId: "a", amountCents: 40000 }, { partnerId: "b", amountCents: 20000 }],
    }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Reparto apuntado"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Repartir octubre de 2026" })).not.toBeInTheDocument());
  });

  it("de dónde sale, la fecha y la nota viajan en el reparto", async () => {
    const dialog = await open();
    fireEvent.change(within(dialog).getByLabelText("De dónde sale"), { target: { value: "BANK" } });
    fireEvent.change(within(dialog).getByLabelText("Fecha"), { target: { value: "2026-11-20" } });
    fireEvent.change(within(dialog).getByLabelText(/^Nota/), { target: { value: "Octubre" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Revisar" }));
    expect(await screen.findByRole("status")).toHaveTextContent("de Banco el 20 nov 2026");
    fireEvent.click(screen.getByRole("button", { name: "Apuntar reparto" }));
    fireEvent.click(await screen.findByRole("button", { name: "Sí, apuntar" }));
    await waitFor(() => expect(prof.shares.create).toHaveBeenCalledWith("c1", {
      period: "2026-10",
      date: "2026-11-20",
      fromPlace: "BANK",
      lines: [{ partnerId: "a", amountCents: 40000 }, { partnerId: "b", amountCents: 30000 }],
      note: "Octubre",
    }));
  });

  it("al abrir «¿Apuntar el reparto?», el foco va a «Cancelar», no a «Sí, apuntar»", async () => {
    const dialog = await open();
    fireEvent.click(within(dialog).getByRole("button", { name: "Revisar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Apuntar reparto" }));
    const confirm = within(await screen.findByRole("alertdialog", { name: "¿Apuntar el reparto?" }));
    expect(confirm.getByRole("button", { name: "Cancelar" })).toHaveFocus();
    expect(confirm.getByRole("button", { name: "Sí, apuntar" })).not.toHaveFocus();
  });

  it("«Volver» del resumen deja corregir los importes", async () => {
    const dialog = await open();
    fireEvent.click(within(dialog).getByRole("button", { name: "Revisar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Volver" }));
    expect(await screen.findByRole("textbox", { name: "Importe de Ana" })).toHaveValue("400,00");
  });

  it("un importe que pasa de lo pendiente no deja revisar", async () => {
    const dialog = await open();
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Importe de Ana" }), { target: { value: "400,01" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Revisar" }));
    expect(await within(dialog).findByText(/No puede pasar de lo pendiente/)).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Resumen del reparto" })).not.toBeInTheDocument();
  });

  it("sin ningún importe lo dice y no deja revisar", async () => {
    const dialog = await open();
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Importe de Ana" }), { target: { value: "" } });
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Importe de Bea" }), { target: { value: "" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Revisar" }));
    expect(await within(dialog).findByText("Escribe el importe de al menos un socio")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Resumen del reparto" })).not.toBeInTheDocument();
  });

  it("con más de lo disponible lo dice con la cifra del back y no deja revisar", async () => {
    prof.summary.mockResolvedValue({ ...PROFIT, available: { ...PROFIT.available, availableCents: 80000 } });
    const dialog = await open();
    // Cada uno cabe en lo suyo pendiente, pero juntos pasan de 800,00 €
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Importe de Ana" }), { target: { value: "400" } });
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Importe de Bea" }), { target: { value: "500" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Revisar" }));
    expect(await within(dialog).findByText(/Solo hay 800,00 € disponibles para repartir/)).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Resumen del reparto" })).not.toBeInTheDocument();
  });

  it("una fecha fuera de la tesorería no deja revisar", async () => {
    const dialog = await open();
    fireEvent.change(within(dialog).getByLabelText("Fecha"), { target: { value: "2026-08-01" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Revisar" }));
    expect(await within(dialog).findByText(/entre el inicio de la tesorería y hoy/)).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Resumen del reparto" })).not.toBeInTheDocument();
  });

  it("si el back lo rechaza, enseña su texto, vuelve al resumen y no dice que está hecho", async () => {
    prof.shares.create.mockRejectedValue(Object.assign(new Error("x"), { code: "PROFIT_SHARE_EXCEEDS_AVAILABLE" }));
    const dialog = await open();
    fireEvent.click(within(dialog).getByRole("button", { name: "Revisar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Apuntar reparto" }));
    fireEvent.click(await screen.findByRole("button", { name: "Sí, apuntar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.success).not.toHaveBeenCalled();
    expect(await screen.findByRole("list", { name: "Resumen del reparto" })).toBeInTheDocument();
  });

  it("un socio sin nada pendiente sale como «Ya cobrado entero» y sin campo", async () => {
    prof.summary.mockResolvedValue({
      ...PROFIT,
      months: [{
        ...PROFIT.months[0],
        parts: [PROFIT.months[0].parts[0], { ...PROFIT.months[0].parts[1], pendingCents: 0, sharedCents: 50000, suggestedCents: 0 }],
      }, PROFIT.months[1]],
    });
    const dialog = await open();
    expect(within(dialog).getByText("Ya cobrado entero")).toBeInTheDocument();
    expect(within(dialog).queryByRole("textbox", { name: "Importe de Bea" })).not.toBeInTheDocument();
  });

  const MONTH_LATE = {
    ...PROFIT.months[0],
    parts: [
      { ...PROFIT.months[0].parts[0], overSharedCents: 2500 },
      { ...PROFIT.months[0].parts[1], active: false },
    ],
  };

  it("la tabla marca al socio de baja y lo repartido de más", async () => {
    prof.summary.mockResolvedValue({ ...PROFIT, months: [MONTH_LATE, PROFIT.months[1]] });
    renderProfit();
    const tabla = await screen.findByRole("region", { name: "Beneficio por meses" });
    expect(within(tabla).getByRole("columnheader", { name: "Bea (de baja)" })).toBeInTheDocument();
    expect(tabla).toHaveTextContent("Repartido de más: 25,00");
  });

  it("el diálogo marca al socio de baja y lo repartido de más", async () => {
    prof.summary.mockResolvedValue({ ...PROFIT, months: [MONTH_LATE, PROFIT.months[1]] });
    renderProfit();
    fireEvent.click(await screen.findByRole("button", { name: "Repartir octubre de 2026" }));
    const dialog = await screen.findByRole("dialog", { name: "Repartir octubre de 2026" });
    expect(dialog).toHaveTextContent("De baja");
    expect(dialog).toHaveTextContent("Repartido de más en octubre de 2026: 25,00");
  });
});

describe("repartos apuntados", () => {
  it("se pueden borrar con confirmación", async () => {
    renderProfit();
    fireEvent.click(await screen.findByRole("button", { name: /Borrar el reparto de 100,00/ }));
    expect(prof.shares.remove).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Borrar reparto" }));
    await waitFor(() => expect(prof.shares.remove).toHaveBeenCalledWith("c1", "r1"));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Reparto borrado"));
  });

  it("si el back no deja borrarlo, enseña su texto", async () => {
    prof.shares.remove.mockRejectedValue(Object.assign(new Error("x"), { code: "PROFIT_SHARE_NOT_FOUND" }));
    renderProfit();
    fireEvent.click(await screen.findByRole("button", { name: /Borrar el reparto de 100,00/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Borrar reparto" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("sin repartos, lo explica", async () => {
    prof.shares.list.mockResolvedValue({ started: true, shares: [] });
    renderProfit();
    expect(await screen.findByText("Todavía no hay repartos este año")).toBeInTheDocument();
  });

  it("si la lista falla, lo dice sin tirar el resto", async () => {
    prof.shares.list.mockRejectedValue(new Error("x"));
    renderProfit();
    expect(await screen.findByText("No se pudieron cargar los repartos")).toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "Beneficio por meses" })).toBeInTheDocument();
  });

  it("con más de 8 repartos enseña los últimos y deja ver todos", async () => {
    prof.shares.list.mockResolvedValue({
      started: true,
      shares: Array.from({ length: 10 }, (_, i) => ({ ...SHARE, id: `r${i}`, amountCents: 1000 + i * 100 })),
    });
    renderProfit();
    const lista = await screen.findByRole("region", { name: "Repartos" });
    await within(lista).findAllByRole("row");
    expect(within(lista).getAllByRole("button", { name: /Borrar el reparto/ })).toHaveLength(8);
    fireEvent.click(within(lista).getByRole("button", { name: "Ver los 10" }));
    expect(within(lista).getAllByRole("button", { name: /Borrar el reparto/ })).toHaveLength(10);
  });
});

describe("permisos", () => {
  it("sin permiso de escritura no hay Repartir, Mover dinero, borrar ni alta de socios", async () => {
    access.write = false;
    renderProfit();
    await screen.findByRole("region", { name: "Beneficio por meses" });
    await screen.findByText(/Primer reparto/);
    expect(screen.queryByRole("button", { name: /^Repartir/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Mover dinero/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Borrar el reparto/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Añadir socio" })).not.toBeInTheDocument();
    // Ver, se ve: el extracto del socio sigue ahí
    expect(within(screen.getByRole("group", { name: "Ana" })).getByRole("button", { name: "Extracto de Ana" })).toBeInTheDocument();
  });
});
