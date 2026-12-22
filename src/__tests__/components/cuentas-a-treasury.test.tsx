/**
 * «Tesorería» de Cuentas en el tema A: cargando, con error, sin empezar, las
 * tarjetas de saldos y las cuentas de los socios, «Mover dinero» con sus atajos,
 * «Cuadrar» con lo calculado y la diferencia antes de confirmar, el socio de baja
 * con «Saldar ahora», el extracto y las listas con borrar. Mismos casos que la
 * sección de hoy (`accounts-treasury-section.test.tsx`).
 */
import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const access = vi.hoisted(() => ({ write: true }));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({ roles: ["OWNER"], can: (_a: string, level = "read") => (level === "write" ? access.write : true) }),
}));
const svc = vi.hoisted(() => ({
  summary: vi.fn(),
  statement: vi.fn(),
  transfers: { list: vi.fn(), create: vi.fn(), remove: vi.fn() },
  counts: { list: vi.fn(), create: vi.fn(), remove: vi.fn() },
}));
vi.mock("@/lib/services/treasury", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/treasury")>()),
  treasuryService: svc,
}));

import { Treasury } from "@/components/admin/cuentas-a/treasury";
import { toast } from "@/lib/toast";

const place = (p: string, partnerId: string | null, label: string, balanceCents: number, lastCount: object | null = null) => ({
  place: p, partnerId, label, balanceCents, lastCount,
});
const SUMMARY = {
  started: true,
  startDate: "2026-11-01",
  today: "2026-11-25",
  places: [
    place("CASH", null, "Caja", 35000, { id: "k1", upTo: "2026-11-20", countedCents: 30000, createdAt: "2026-11-21T10:00:00Z" }),
    place("BANK", null, "Banco", 120000),
    place("PARTNER_HELD", "s1", "Guardado por Marta", 20000),
    place("PARTNER_HELD", "s2", "Guardado por Antiguo", 0),
    place("PARTNER_ACCOUNT", "s1", "Cuenta de Marta con el club", 12000),
    place("PARTNER_ACCOUNT", "s2", "Cuenta de Antiguo con el club", 0),
  ],
  totalCents: 175000,
  partners: [
    { partnerId: "s1", name: "Marta", active: true, heldCents: 20000, accountCents: 12000 },
    { partnerId: "s2", name: "Antiguo", active: false, heldCents: 0, accountCents: 0 },
  ],
  unplaced: { count: 0, cents: 0 },
  fundCents: 15000,
};
// Antiguo, de baja, aún guarda 50 € del club y el club le debe 80 €
const BAJA = {
  ...SUMMARY,
  places: [
    ...SUMMARY.places.filter((p) => p.partnerId !== "s2"),
    place("PARTNER_HELD", "s2", "Guardado por Antiguo", 5000),
    place("PARTNER_ACCOUNT", "s2", "Cuenta de Antiguo con el club", -8000),
  ],
  partners: [
    SUMMARY.partners[0],
    { partnerId: "s2", name: "Antiguo", active: false, heldCents: 5000, accountCents: -8000 },
  ],
};
const TRANSFER = {
  id: "t1", date: "2026-11-24", amountCents: 20000,
  from: { place: "CASH", partnerId: null, label: "Caja" }, to: { place: "BANK", partnerId: null, label: "Banco" },
  note: "Ingreso", createdAt: "2026-11-24T10:00:00Z", createdByName: "Héctor",
};
const COUNT = {
  id: "k1", place: "CASH", partnerId: null, label: "Caja", upTo: "2026-11-20", countedCents: 30000,
  note: null, createdAt: "2026-11-21T10:00:00Z", createdByName: "Héctor",
};

function renderSection() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <Treasury clubId="c1" />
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
  svc.summary.mockResolvedValue(SUMMARY);
  svc.statement.mockResolvedValue({ started: true, openingCents: 1000, rows: [], closingCents: 1000 });
  svc.transfers.list.mockResolvedValue({ started: true, transfers: [TRANSFER] });
  svc.transfers.create.mockResolvedValue(TRANSFER);
  svc.transfers.remove.mockResolvedValue(undefined);
  svc.counts.list.mockResolvedValue({ started: true, counts: [COUNT] });
  svc.counts.create.mockResolvedValue({ ...COUNT, computedCents: 35000, diffCents: -5000 });
  svc.counts.remove.mockResolvedValue(undefined);
});

describe("cargando y con error", () => {
  it("mientras llega el resumen enseña el esqueleto, sin botones", () => {
    svc.summary.mockReturnValue(new Promise(() => {}));
    renderSection();
    expect(screen.getByRole("status")).toHaveTextContent("Cargando");
    expect(screen.queryByRole("button", { name: /Mover dinero/ })).not.toBeInTheDocument();
  });

  it("si el resumen falla, lo dice y deja reintentar", async () => {
    svc.summary.mockRejectedValueOnce(new Error("x"));
    renderSection();
    expect(await screen.findByText("No se pudo cargar la tesorería")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await screen.findByRole("region", { name: "Saldos" })).toBeInTheDocument();
    expect(svc.summary).toHaveBeenCalledTimes(2);
  });
});

describe("sin empezar", () => {
  it("explica qué es y lleva a Ajustes, sin pedir nada más", async () => {
    svc.summary.mockResolvedValue({ started: false });
    renderSection();
    expect(await screen.findByText(/dónde está el dinero del club/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ir a Ajustes" })).toHaveAttribute("href", "/mi-club/cuentas?tab=ajustes");
    expect(screen.queryByRole("button", { name: /Mover dinero/ })).not.toBeInTheDocument();
    expect(svc.transfers.list).not.toHaveBeenCalled();
  });
});

describe("empezada", () => {
  it("enseña las tarjetas con su último cuadre, el total y la cuenta de cada socio con palabras", async () => {
    renderSection();
    const saldos = await screen.findByRole("region", { name: "Saldos" });
    expect(within(saldos).getByText("Caja")).toBeInTheDocument();
    expect(saldos).toHaveTextContent("Último cuadre: hasta el 20 nov, 300,00");
    // El banco sin cuadre avisa; el total suma caja, banco y lo guardado
    expect(saldos).toHaveTextContent("Sin cuadrar: cuenta lo que hay de verdad");
    expect(saldos).toHaveTextContent("Guardado por Marta");
    expect(saldos).toHaveTextContent("1.750,00");
    // Un socio de baja sin saldo no sale como tarjeta
    expect(saldos).not.toHaveTextContent("Guardado por Antiguo");
    const cuentas = screen.getByRole("region", { name: "Cuentas de los socios" });
    expect(cuentas).toHaveTextContent("Marta");
    expect(cuentas).toHaveTextContent("Tiene 120,00");
    // Un socio de baja sin saldo no se lista; y nunca se enseña un signo
    expect(cuentas).not.toHaveTextContent("Antiguo");
    expect(cuentas).not.toHaveTextContent("-");
  });

  it("enseña el fondo aparte, como lo que no se reparte", async () => {
    renderSection();
    const saldos = await screen.findByRole("region", { name: "Saldos" });
    expect(saldos).toHaveTextContent("Fondo (no se reparte)");
    expect(saldos).toHaveTextContent("150,00");
  });

  it("avisa del dinero sin lugar", async () => {
    svc.summary.mockResolvedValue({ ...SUMMARY, unplaced: { count: 2, cents: 4500 } });
    renderSection();
    expect(await screen.findByText(/2 movimientos sin lugar \(45,00/)).toBeInTheDocument();
  });

  it("sin permiso de escritura no hay botones de mover, cuadrar ni borrar", async () => {
    access.write = false;
    renderSection();
    await screen.findByRole("region", { name: "Saldos" });
    expect(screen.queryByRole("button", { name: /Mover dinero/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Cuadrar/ })).not.toBeInTheDocument();
    await screen.findByText(/Ingreso/);
    expect(screen.queryByRole("button", { name: /Borrar el traspaso/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Borrar el cuadre/ })).not.toBeInTheDocument();
    // Ver, se ve: el extracto sigue ahí
    expect(screen.getByRole("button", { name: "Extracto de Caja" })).toBeInTheDocument();
  });
});

describe("Mover dinero", () => {
  const open = async () => {
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: /Mover dinero/ }));
    return screen.findByRole("dialog", { name: "Mover dinero" });
  };

  it("el atajo por defecto lleva la caja al banco", async () => {
    const dialog = await open();
    expect(within(dialog).getByRole("radio", { name: "Llevar la caja al banco" })).toBeChecked();
    fireEvent.change(within(dialog).getByLabelText("Importe"), { target: { value: "200" } });
    expect(within(dialog).getByRole("status")).toHaveTextContent("Pasan 200,00");
    expect(within(dialog).getByRole("status")).toHaveTextContent("de Caja a Banco");
    fireEvent.click(within(dialog).getByRole("button", { name: "Apuntar traspaso" }));
    await waitFor(() => expect(svc.transfers.create).toHaveBeenCalledWith("c1", {
      date: "2026-11-25", amountCents: 20000, from: { place: "CASH" }, to: { place: "BANK" },
    }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Traspaso apuntado"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Mover dinero" })).not.toBeInTheDocument());
  });

  it("«un socio devuelve lo guardado» rellena de lo que guarda a la caja y avisa de cuánto guarda", async () => {
    const dialog = await open();
    fireEvent.click(within(dialog).getByRole("radio", { name: "Un socio devuelve lo guardado" }));
    expect(within(dialog).getByText(/Ese socio guarda ahora 200,00/)).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("Importe"), { target: { value: "50" } });
    fireEvent.change(within(dialog).getByLabelText(/^Nota/), { target: { value: "Devolución" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Apuntar traspaso" }));
    await waitFor(() => expect(svc.transfers.create).toHaveBeenCalledWith("c1", {
      date: "2026-11-25", amountCents: 5000,
      from: { place: "PARTNER_HELD", partnerId: "s1" }, to: { place: "CASH" }, note: "Devolución",
    }));
  });

  it("«pasar al banco el Bizum de un socio» saca de su cuenta y mete en el banco", async () => {
    const dialog = await open();
    fireEvent.click(within(dialog).getByRole("radio", { name: "Pasar al banco el Bizum de un socio" }));
    fireEvent.change(within(dialog).getByLabelText("Importe"), { target: { value: "30,50" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Apuntar traspaso" }));
    await waitFor(() => expect(svc.transfers.create).toHaveBeenCalledWith("c1", {
      date: "2026-11-25", amountCents: 3050,
      from: { place: "PARTNER_ACCOUNT", partnerId: "s1" }, to: { place: "BANK" },
    }));
  });

  it("no guarda sin importe y no ofrece al socio de baja", async () => {
    const dialog = await open();
    fireEvent.click(within(dialog).getByRole("button", { name: "Apuntar traspaso" }));
    expect(svc.transfers.create).not.toHaveBeenCalled();
    expect(within(dialog).getByText(/Escribe un importe válido/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("radio", { name: "Un socio guarda efectivo" }));
    const partner = within(dialog).getByLabelText("Socio");
    expect(within(partner).getByRole("option", { name: "Marta" })).toBeInTheDocument();
    expect(within(partner).queryByRole("option", { name: "Antiguo" })).not.toBeInTheDocument();
  });

  it("si el back lo rechaza, enseña su texto y no dice que está hecho", async () => {
    svc.transfers.create.mockRejectedValue(Object.assign(new Error("x"), { code: "TREASURY_HELD_INSUFFICIENT" }));
    const dialog = await open();
    fireEvent.click(within(dialog).getByRole("radio", { name: "Un socio devuelve lo guardado" }));
    fireEvent.change(within(dialog).getByLabelText("Importe"), { target: { value: "900" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Apuntar traspaso" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("no puede devolver más efectivo")));
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Mover dinero" })).toBeInTheDocument();
  });

  it("no deja el mismo sitio de origen y de destino", async () => {
    const dialog = await open();
    fireEvent.change(within(dialog).getByLabelText("Adónde va"), { target: { value: "CASH" } });
    fireEvent.change(within(dialog).getByLabelText("Importe"), { target: { value: "10" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Apuntar traspaso" }));
    expect(await within(dialog).findByText("El origen y el destino no pueden ser el mismo")).toBeInTheDocument();
    expect(svc.transfers.create).not.toHaveBeenCalled();
  });
});

describe("Cuadrar", () => {
  const open = async () => {
    renderSection();
    await screen.findByRole("region", { name: "Saldos" });
    await screen.findByText(/Ingreso/);
    // El botón de arriba (los de las tarjetas llevan el sitio en su nombre)
    fireEvent.click(screen.getByRole("button", { name: "Cuadrar" }));
    return screen.findByRole("dialog", { name: "Cuadrar" });
  };

  it("hasta hoy enseña lo calculado y la diferencia antes de confirmar, y no guarda sin confirmar", async () => {
    const dialog = await open();
    expect(within(dialog).getByRole("button", { name: "Confirmar cuadre" })).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Lo que hay de verdad"), { target: { value: "300" } });
    const status = within(dialog).getByRole("status");
    expect(status).toHaveTextContent("Calculado por el panel");
    expect(status).toHaveTextContent("350,00");
    expect(status).toHaveTextContent("Lo que has contado");
    expect(status).toHaveTextContent("−50,00");
    expect(status).toHaveTextContent("Faltan 50,00");
    expect(svc.counts.create).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByLabelText(/^Nota/), { target: { value: "Arqueo" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar cuadre" }));
    await waitFor(() => expect(svc.counts.create).toHaveBeenCalledWith("c1", {
      place: "CASH", upTo: "2026-11-25", countedCents: 30000, note: "Arqueo",
    }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("−50,00")));
  });

  it("hasta ayer pide el saldo de ese día al extracto", async () => {
    svc.statement.mockResolvedValue({ started: true, openingCents: 0, rows: [], closingCents: 34000 });
    const dialog = await open();
    fireEvent.click(within(dialog).getByRole("button", { name: "Hasta ayer" }));
    await waitFor(() => expect(svc.statement).toHaveBeenCalledWith("c1", { place: "CASH", from: "2026-11-24", to: "2026-11-24" }));
    fireEvent.change(within(dialog).getByLabelText("Lo que hay de verdad"), { target: { value: "340" } });
    expect(await within(dialog).findByText(/Coincide: no hay diferencia\./)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar cuadre" }));
    await waitFor(() => expect(svc.counts.create).toHaveBeenCalledWith("c1", {
      place: "CASH", upTo: "2026-11-24", countedCents: 34000,
    }));
  });

  it("la caja no admite negativos", async () => {
    const dialog = await open();
    fireEvent.change(within(dialog).getByLabelText("Lo que hay de verdad"), { target: { value: "-5" } });
    expect(within(dialog).getByText("Aquí no puede haber menos de 0 €")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Confirmar cuadre" })).toBeDisabled();
  });

  it("el cuadre de una tarjeta se abre ya con ese sitio", async () => {
    renderSection();
    await screen.findByRole("region", { name: "Saldos" });
    fireEvent.click(screen.getByRole("button", { name: "Cuadrar Banco" }));
    const dialog = await screen.findByRole("dialog", { name: "Cuadrar" });
    expect(within(dialog).getByLabelText("Qué se cuenta")).toHaveValue("BANK");
    // El banco sí admite negativos (descubierto)
    fireEvent.change(within(dialog).getByLabelText("Lo que hay de verdad"), { target: { value: "-5" } });
    expect(within(dialog).queryByText("Aquí no puede haber menos de 0 €")).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Confirmar cuadre" })).toBeEnabled();
  });
});

describe("socio de baja con saldo", () => {
  const rowsOf = async () => screen.findByRole("region", { name: "Cuentas de los socios" });
  const user = userEvent.setup();

  beforeEach(() => svc.summary.mockResolvedValue(BAJA));

  it("la fila dice que está de baja y pendiente de saldar, con lo pendiente, y ofrece «Saldar ahora»", async () => {
    renderSection();
    const cuentas = await rowsOf();
    expect(cuentas).toHaveTextContent("Antiguo");
    expect(cuentas).toHaveTextContent("De baja");
    expect(cuentas).toHaveTextContent("Pendiente de saldar");
    expect(cuentas).toHaveTextContent("Guarda 50,00");
    expect(cuentas).toHaveTextContent("El club le debe 80,00");
    // Un solo «Saldar ahora»: el del socio de baja; el activo no lo tiene
    expect(within(cuentas).getAllByRole("button", { name: /Saldar ahora/ })).toHaveLength(1);
  });

  it("sin permiso de escritura no hay «Saldar ahora» ni «Cuadrar» en ninguna fila", async () => {
    access.write = false;
    renderSection();
    const cuentas = await rowsOf();
    expect(cuentas).toHaveTextContent("Pendiente de saldar");
    expect(screen.queryByRole("button", { name: /Saldar ahora/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Cuadrar/ })).not.toBeInTheDocument();
  });

  it("el socio de baja sin saldo no tiene fila ni «Saldar ahora»", async () => {
    svc.summary.mockResolvedValue(SUMMARY);
    renderSection();
    const cuentas = await rowsOf();
    expect(cuentas).not.toHaveTextContent("Antiguo");
    expect(screen.queryByRole("button", { name: /Saldar ahora/ })).not.toBeInTheDocument();
  });

  const openSettle = async () => {
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: "Saldar ahora a Antiguo" }));
    return screen.findByRole("dialog", { name: "Saldar a Antiguo" });
  };

  it("lo guardado se salda con su importe precargado, a la caja, y manda el traspaso del socio a la caja", async () => {
    const dialog = await openSettle();
    // Dos cosas pendientes: se elige cuál, de una en una
    expect(within(dialog).getByRole("radio", { name: /Guarda 50,00/ })).toBeChecked();
    expect(within(dialog).getByRole("radio", { name: /El club le debe 80,00/ })).not.toBeChecked();
    expect(within(dialog).getByLabelText("Importe")).toHaveValue("50,00");
    expect(within(dialog).getByRole("group", { name: "Adónde va" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Caja" })).toHaveAttribute("aria-pressed", "true");
    expect(within(dialog).getByLabelText("Fecha")).toHaveValue("2026-11-25");
    expect(within(dialog).getByRole("status")).toHaveTextContent("Pasan 50,00");
    expect(within(dialog).getByRole("status")).toHaveTextContent("de Guardado por Antiguo a Caja");
    expect(within(dialog).getByRole("status")).toHaveTextContent("Antiguo queda saldado");
    expect(dialog).toHaveTextContent("cuadra ese lugar a 0");
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar saldo" }));
    await waitFor(() => expect(svc.transfers.create).toHaveBeenCalledWith("c1", {
      date: "2026-11-25", amountCents: 5000, from: { place: "PARTNER_HELD", partnerId: "s2" }, to: { place: "CASH" },
    }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Traspaso apuntado"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Saldar a Antiguo" })).not.toBeInTheDocument());
  });

  it("lo que el club le debe se paga desde el banco a su cuenta, con otro importe y una nota", async () => {
    const dialog = await openSettle();
    fireEvent.click(within(dialog).getByRole("radio", { name: /El club le debe 80,00/ }));
    // Cambia el importe y el lado: ahora sale del banco
    expect(within(dialog).getByLabelText("Importe")).toHaveValue("80,00");
    expect(within(dialog).getByRole("group", { name: "De dónde sale" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Banco" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.change(within(dialog).getByLabelText("Importe"), { target: { value: "30" } });
    fireEvent.change(within(dialog).getByLabelText(/^Nota/), { target: { value: "Primer pago" } });
    expect(within(dialog).getByRole("status")).toHaveTextContent("de Banco a Cuenta de Antiguo con el club");
    expect(within(dialog).getByRole("status")).toHaveTextContent("Quedarán 50,00");
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar saldo" }));
    await waitFor(() => expect(svc.transfers.create).toHaveBeenCalledWith("c1", {
      date: "2026-11-25", amountCents: 3000, from: { place: "BANK" }, to: { place: "PARTNER_ACCOUNT", partnerId: "s2" },
      note: "Primer pago",
    }));
  });

  it("se puede cambiar la caja por el banco", async () => {
    const dialog = await openSettle();
    fireEvent.click(within(dialog).getByRole("button", { name: "Banco" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar saldo" }));
    await waitFor(() => expect(svc.transfers.create).toHaveBeenCalledWith("c1", expect.objectContaining({
      from: { place: "PARTNER_HELD", partnerId: "s2" }, to: { place: "BANK" },
    })));
  });

  it("no deja pasar de lo pendiente ni importes vacíos, y lo dice sin guardar", async () => {
    const dialog = await openSettle();
    const save = within(dialog).getByRole("button", { name: "Confirmar saldo" });
    fireEvent.change(within(dialog).getByLabelText("Importe"), { target: { value: "50,01" } });
    expect(within(dialog).getByText("No puede pasar de lo pendiente: 50,00 €")).toBeInTheDocument();
    expect(save).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Importe"), { target: { value: "0" } });
    expect(within(dialog).getByText(/0,01 € como mínimo/)).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("Importe"), { target: { value: "" } });
    expect(within(dialog).getByText(/Escribe un importe válido/)).toBeInTheDocument();
    expect(save).toBeDisabled();
    fireEvent.submit(save.closest("form") ?? dialog.querySelector("form") as HTMLFormElement);
    expect(svc.transfers.create).not.toHaveBeenCalled();
    // Un día fuera del rango tampoco
    fireEvent.change(within(dialog).getByLabelText("Importe"), { target: { value: "10" } });
    fireEvent.change(within(dialog).getByLabelText("Fecha"), { target: { value: "2026-10-01" } });
    expect(within(dialog).getByText(/entre el inicio de la tesorería y hoy/)).toBeInTheDocument();
    expect(save).toBeDisabled();
  });

  it("si el back rechaza el traspaso, enseña su mensaje (lo pendiente) y no dice que está hecho", async () => {
    svc.transfers.create.mockRejectedValue(
      Object.assign(new Error("Antiguo está de baja: solo se le puede saldar 50,00 € de lo que guarda"), { code: "TREASURY_PARTNER_INACTIVE" }),
    );
    const dialog = await openSettle();
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar saldo" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Antiguo está de baja: solo se le puede saldar 50,00 € de lo que guarda"));
    expect(toast.success).not.toHaveBeenCalled();
    // El diálogo sigue abierto para corregir
    expect(screen.getByRole("dialog", { name: "Saldar a Antiguo" })).toBeInTheDocument();
  });

  it("un socio con una sola cosa pendiente no pide elegir", async () => {
    svc.summary.mockResolvedValue({
      ...BAJA,
      partners: [BAJA.partners[0], { ...BAJA.partners[1], heldCents: 0 }],
      places: BAJA.places.map((p) => (p.place === "PARTNER_HELD" && p.partnerId === "s2" ? { ...p, balanceCents: 0 } : p)),
    });
    const dialog = await openSettle();
    expect(within(dialog).queryByRole("radiogroup")).not.toBeInTheDocument();
    expect(dialog).toHaveTextContent("El club le debe 80,00");
    expect(within(dialog).getByLabelText("Importe")).toHaveValue("80,00");
  });

  it("«Mover dinero» sigue sin ofrecer al socio de baja ni sus lugares", async () => {
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: /Mover dinero/ }));
    const dialog = await screen.findByRole("dialog", { name: "Mover dinero" });
    fireEvent.click(within(dialog).getByRole("radio", { name: "Un socio guarda efectivo" }));
    expect(within(within(dialog).getByLabelText("Socio")).queryByRole("option", { name: "Antiguo" })).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("radio", { name: "Otro" }));
    expect(within(dialog).queryByText(/Antiguo/)).not.toBeInTheDocument();
  });

  it("se puede cuadrar la cuenta del socio de baja y se avisa de hasta dónde", async () => {
    renderSection();
    const cuentas = await rowsOf();
    await user.click(within(cuentas).getByRole("button", { name: "Más acciones de Antiguo" }));
    await user.click(await screen.findByRole("menuitem", { name: "Cuadrar" }));
    const dialog = await screen.findByRole("dialog", { name: "Cuadrar" });
    expect(within(dialog).getByLabelText("Qué se cuenta")).toHaveValue("PARTNER_ACCOUNT:s2");
    expect(within(dialog).getByRole("option", { name: "Cuenta de Antiguo con el club (de baja)" })).toBeInTheDocument();
    expect(within(dialog).getByText(/Antiguo está de baja/)).toHaveTextContent("entre −80,00");
    fireEvent.change(within(dialog).getByLabelText("Lo que hay de verdad"), { target: { value: "-30" } });
    // El aviso de baja también es un «status»: se mira el cálculo por su texto
    expect(within(dialog).getByText("Calculado por el panel")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar cuadre" }));
    await waitFor(() => expect(svc.counts.create).toHaveBeenCalledWith("c1", {
      place: "PARTNER_ACCOUNT", partnerId: "s2", upTo: "2026-11-25", countedCents: -3000,
    }));
  });

  it("lo guardado por el socio de baja se cuadra desde su tarjeta de saldos", async () => {
    renderSection();
    const saldos = await screen.findByRole("region", { name: "Saldos" });
    // Caja, banco, Marta y Antiguo
    expect(within(saldos).getAllByRole("button", { name: /^Cuadrar / })).toHaveLength(4);
    fireEvent.click(within(saldos).getByRole("button", { name: "Cuadrar Guardado por Antiguo" }));
    const dialog = await screen.findByRole("dialog", { name: "Cuadrar" });
    expect(within(dialog).getByRole("option", { name: "Guardado por Antiguo (de baja)" })).toBeInTheDocument();
    expect(within(dialog).getByText(/Antiguo está de baja/)).toHaveTextContent("entre 0,00 € y 50,00");
  });

  it("un cuadre normal no lleva aviso de baja ni ofrece al socio de baja sin saldo", async () => {
    svc.summary.mockResolvedValue(SUMMARY);
    renderSection();
    await screen.findByRole("region", { name: "Saldos" });
    fireEvent.click(screen.getByRole("button", { name: "Cuadrar" }));
    const dialog = await screen.findByRole("dialog", { name: "Cuadrar" });
    expect(within(dialog).queryByText(/está de baja/)).not.toBeInTheDocument();
    expect(within(within(dialog).getByLabelText("Qué se cuenta")).getByRole("option", { name: "Guardado por Marta" })).toBeInTheDocument();
    expect(within(dialog).queryByRole("option", { name: /Antiguo/ })).not.toBeInTheDocument();
  });
});

describe("extracto y listas", () => {
  it("el extracto pide el lugar elegido con las fechas y enseña el saldo corriendo", async () => {
    svc.statement.mockResolvedValue({
      started: true, openingCents: 1000,
      rows: [
        { day: "2026-11-24", source: "SALE", refId: "s1", concept: "Venta de bolas", amountCents: 600 },
        { day: "2026-11-25", source: "COUNT", refId: "k2", concept: "Cuadre", amountCents: -100 },
      ],
      closingCents: 1500,
    });
    renderSection();
    const extracto = await screen.findByRole("region", { name: "Extracto" });
    await waitFor(() => expect(svc.statement).toHaveBeenCalledWith("c1", { place: "CASH", from: "2026-11-01", to: "2026-11-25" }));
    expect(await within(extracto).findByText("Venta de bolas")).toBeInTheDocument();
    expect(extracto).toHaveTextContent("+6,00");
    expect(extracto).toHaveTextContent("−1,00");
    expect(extracto).toHaveTextContent("Saldo al acabar");
    // Un rango con días futuros no pide nada y lo dice
    svc.statement.mockClear();
    fireEvent.change(within(extracto).getByLabelText("Extracto desde"), { target: { value: "2026-11-01" } });
    fireEvent.change(within(extracto).getByLabelText("Extracto hasta"), { target: { value: "2026-11-30" } });
    expect(await within(extracto).findByRole("alert")).toHaveTextContent("futuros");
    expect(svc.statement).not.toHaveBeenCalled();
  });

  it("«Extracto» de una tarjeta cambia el sitio del extracto", async () => {
    renderSection();
    await screen.findByRole("region", { name: "Saldos" });
    fireEvent.click(screen.getByRole("button", { name: "Extracto de Banco" }));
    await waitFor(() => expect(svc.statement).toHaveBeenCalledWith("c1", { place: "BANK", from: "2026-11-01", to: "2026-11-25" }));
    expect(screen.getByLabelText("Sitio")).toHaveValue("BANK");
  });

  it("si el extracto falla, lo dice y deja reintentar", async () => {
    svc.statement.mockRejectedValueOnce(new Error("x"));
    renderSection();
    const extracto = await screen.findByRole("region", { name: "Extracto" });
    expect(await within(extracto).findByText("No se pudo cargar el extracto")).toBeInTheDocument();
    fireEvent.click(within(extracto).getByRole("button", { name: /Reintentar/ }));
    expect(await within(extracto).findByText("No hay movimientos en esos días.")).toBeInTheDocument();
  });

  it("sin traspasos ni cuadres, las listas lo explican", async () => {
    svc.transfers.list.mockResolvedValue({ started: true, transfers: [] });
    svc.counts.list.mockResolvedValue({ started: true, counts: [] });
    renderSection();
    expect(await screen.findByText("Todavía no hay traspasos")).toBeInTheDocument();
    expect(await screen.findByText("Todavía no hay cuadres")).toBeInTheDocument();
  });

  it("si la lista de traspasos falla, lo dice sin tirar la pantalla", async () => {
    svc.transfers.list.mockRejectedValue(new Error("x"));
    renderSection();
    expect(await screen.findByText("No se pudieron cargar los traspasos")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Saldos" })).toBeInTheDocument();
  });

  it("con más de 8 traspasos enseña los últimos y deja ver todos", async () => {
    svc.transfers.list.mockResolvedValue({
      started: true,
      transfers: Array.from({ length: 10 }, (_, i) => ({ ...TRANSFER, id: `t${i}`, amountCents: 1000 + i * 100 })),
    });
    renderSection();
    const lista = await screen.findByRole("region", { name: "Traspasos" });
    await within(lista).findAllByRole("row");
    expect(within(lista).getAllByRole("button", { name: /Borrar el traspaso/ })).toHaveLength(8);
    fireEvent.click(within(lista).getByRole("button", { name: "Ver los 10" }));
    expect(within(lista).getAllByRole("button", { name: /Borrar el traspaso/ })).toHaveLength(10);
  });

  it("borrar un traspaso pide confirmación y borra el elegido", async () => {
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: /Borrar el traspaso de 200,00/ }));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("de Caja a Banco");
    expect(svc.transfers.remove).not.toHaveBeenCalled();
    fireEvent.click(within(confirm).getByRole("button", { name: "Borrar traspaso" }));
    await waitFor(() => expect(svc.transfers.remove).toHaveBeenCalledWith("c1", "t1"));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Traspaso borrado"));
  });

  it("borrar un cuadre pide confirmación y, si falla, enseña el error", async () => {
    svc.counts.remove.mockRejectedValue(Object.assign(new Error("x"), { code: "TREASURY_COUNT_NOT_FOUND" }));
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: /Borrar el cuadre de Caja/ }));
    const confirm = await screen.findByRole("alertdialog");
    fireEvent.click(within(confirm).getByRole("button", { name: "Borrar cuadre" }));
    await waitFor(() => expect(svc.counts.remove).toHaveBeenCalledWith("c1", "k1"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Ese cuadre ya no existe. Recarga la pantalla."));
  });
});
