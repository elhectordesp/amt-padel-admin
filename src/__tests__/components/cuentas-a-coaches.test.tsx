/**
 * «Entrenadores» en A (R4 E3a, F8-C2): horas, devengado, pagado y deuda por mes; «Toca pagar» y «Falta
 * la tarifa»; pagar con lo que se debe ya puesto; detalle con «Deshacer pago»; horas a mano (y
 * borrarlas con confirmación) y tarifas (y borrarlas con confirmación). Port de
 * `coaches-section.test.tsx`: el detalle se abre con el nombre de la fila y los borrados piden confirmar.
 * «Hoy» es el 24/11/2026.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
// El aviso de salir con cambios (`useLeaveGuard`) pide el router
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/use-club-time-zone", () => ({
  useClubTimeZone: () => ({ timeZone: "Europe/Madrid", isError: false, refetch: vi.fn() }),
}));
const coaches = vi.hoisted(() => ({
  overview: vi.fn(),
  detail: vi.fn(),
  pay: vi.fn(),
  rates: { list: vi.fn(), save: vi.fn(), remove: vi.fn() },
  extraHours: { list: vi.fn(), create: vi.fn(), remove: vi.fn() },
}));
vi.mock("@/lib/services/coaches", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/coaches")>()),
  coachesService: coaches,
}));
const ledger = vi.hoisted(() => ({ entries: { remove: vi.fn() } }));
vi.mock("@/lib/services/ledger", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/ledger")>()),
  ledgerService: ledger,
}));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: { partners: { list: vi.fn().mockResolvedValue([{ id: "s1", name: "Luis", active: true }]) } },
}));

import { Coaches } from "@/components/admin/cuentas-a/coaches";
import { toast } from "@/lib/toast";

const coach = (extra: Record<string, unknown> = {}) => ({
  coachStaffId: "c1", userId: "u1", name: "Marta", groupMinutes: 150, privateMinutes: 60, extraMinutes: 0,
  accruedCents: 6500, paidCents: 2000, owedCents: 4500, previousOwedCents: 0, missingRate: false, payDue: false, leftAt: null,
  ...extra,
});
const overview = (list: unknown[]) => ({
  month: "2026-11", coaches: list,
  totals: { accruedCents: 6500, paidCents: 2000, owedCents: 4500, previousOwedCents: 0 },
});

function renderSection() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={qc}>
      <Coaches clubId="c1" />
    </QueryClientProvider>,
  );
  return { user, invalidate };
}

beforeAll(() => {
  // Solo el reloj: los temporizadores siguen siendo los de verdad (findBy, React Query)
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-24T10:00:00.000Z"));
});
afterAll(() => vi.useRealTimers());

beforeEach(() => {
  vi.clearAllMocks();
  coaches.overview.mockResolvedValue(overview([coach()]));
  coaches.rates.list.mockResolvedValue([]);
  coaches.extraHours.list.mockResolvedValue([]);
});

describe("lista", () => {
  it("enseña horas, devengado, pagado y lo que debe, en el total y en la fila", async () => {
    renderSection();
    const row = (await screen.findByRole("button", { name: "Ver el detalle de Marta" })).closest("tr") as HTMLElement;
    expect(within(row).getAllByText(/Grupo 2 h 30 min · Privadas 1 h · A mano 0 min/).length).toBeGreaterThan(0);
    expect(within(row).getByText("65,00 €")).toBeInTheDocument();
    expect(within(row).getByText("20,00 €")).toBeInTheDocument();
    expect(within(row).getByText("45,00 €")).toBeInTheDocument();
    const totals = within(screen.getByRole("group", { name: "Total del mes" }));
    expect(totals.getByText("65,00 €")).toBeInTheDocument();
    expect(totals.getByText("20,00 €")).toBeInTheDocument();
    expect(totals.getByText("45,00 €")).toBeInTheDocument();
  });

  it("«Toca pagar», «Falta la tarifa» y lo de meses anteriores", async () => {
    coaches.overview.mockResolvedValue(overview([coach({ payDue: true, missingRate: true, previousOwedCents: 1200 })]));
    renderSection();
    expect(await screen.findByText("Toca pagar")).toBeInTheDocument();
    // Aparece en la etiqueta y en el aviso de tarifas
    expect(screen.getAllByText(/Falta la tarifa/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("De meses anteriores: 12,00 €")).toBeInTheDocument();
  });

  it("«De baja» solo junto a quien tiene fecha de baja", async () => {
    coaches.overview.mockResolvedValue(overview([
      coach(),
      coach({ coachStaffId: "c2", name: "Raúl", leftAt: "2026-11-10T09:00:00.000Z" }),
    ]));
    renderSection();
    const raul = (await screen.findByRole("button", { name: "Ver el detalle de Raúl" })).closest("tr") as HTMLElement;
    expect(within(raul).getByText("De baja")).toBeInTheDocument();
    // Sus horas de antes siguen ahí
    expect(within(raul).getAllByText(/Grupo 2 h 30 min/).length).toBeGreaterThan(0);
    const marta = screen.getByRole("button", { name: "Ver el detalle de Marta" }).closest("tr") as HTMLElement;
    expect(within(marta).queryByText("De baja")).not.toBeInTheDocument();
  });

  it("sin entrenadores lo dice y no deja añadir horas", async () => {
    coaches.overview.mockResolvedValue(overview([]));
    renderSection();
    expect(await screen.findByText(/No hay entrenadores en el equipo/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Añadir horas a mano/ })).toBeDisabled();
  });

  it("un saldo a favor se dice a su favor", async () => {
    coaches.overview.mockResolvedValue(overview([coach({ owedCents: -500 })]));
    renderSection();
    const row = (await screen.findByRole("button", { name: "Ver el detalle de Marta" })).closest("tr") as HTMLElement;
    expect(within(row).getByText("5,00 € a su favor")).toBeInTheDocument();
  });

  it("al cambiar de mes pide el anterior", async () => {
    const { user } = renderSection();
    await screen.findByRole("button", { name: "Ver el detalle de Marta" });
    expect(coaches.overview).toHaveBeenLastCalledWith("c1", "2026-11");
    await user.click(screen.getByRole("button", { name: "Mes anterior" }));
    await waitFor(() => expect(coaches.overview).toHaveBeenLastCalledWith("c1", "2026-10"));
  });

  it("si no llegan los entrenadores, lo dice y se puede reintentar", async () => {
    coaches.overview.mockRejectedValueOnce(new Error("Sin conexión"));
    const { user } = renderSection();
    expect(await screen.findByText("No se pudieron cargar los entrenadores")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await screen.findByRole("button", { name: "Ver el detalle de Marta" })).toBeInTheDocument();
  });
});

describe("pagar", () => {
  it("lleva ya puesto lo que se debe y manda el mes, el importe y el método", async () => {
    coaches.pay.mockResolvedValue({});
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Pagar a Marta" }));
    const dialog = await screen.findByRole("dialog", { name: "Pagar a Marta · Noviembre de 2026" });
    expect(within(dialog).getByLabelText("Importe")).toHaveValue("45,00");
    await user.click(within(dialog).getByRole("radio", { name: "Caja" }));
    await user.click(within(dialog).getByRole("button", { name: "Apuntar el pago" }));
    await waitFor(() => expect(coaches.pay).toHaveBeenCalled());
    const [club, id, body] = coaches.pay.mock.calls[0];
    expect([club, id]).toEqual(["c1", "c1"]);
    expect(body).toMatchObject({ month: "2026-11", amountCents: 4500, payment: "CASH", partnerId: null, date: "2026-11-24" });
    expect(toast.success).toHaveBeenCalledWith("Pago a Marta apuntado");
  });

  it("un pago en efectivo recarga la caja y el cierre de caja: lo esperado de cada día cambia", async () => {
    coaches.pay.mockResolvedValue({});
    const { user, invalidate } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Pagar a Marta" }));
    const dialog = await screen.findByRole("dialog", { name: "Pagar a Marta · Noviembre de 2026" });
    await user.click(within(dialog).getByRole("radio", { name: "Caja" }));
    await user.click(within(dialog).getByRole("button", { name: "Apuntar el pago" }));
    await waitFor(() => expect(coaches.pay).toHaveBeenCalled());
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["cash-closure", "c1"] }));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["club-cash", "c1"] });
  });

  it("pagar más de lo que se debe avisa, pero se puede", async () => {
    coaches.pay.mockResolvedValue({});
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Pagar a Marta" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByText(/más de lo que se le debe/)).not.toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("Importe"), { target: { value: "60" } });
    expect(within(dialog).getByText(/más de lo que se le debe/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Apuntar el pago" }));
    await waitFor(() => expect(coaches.pay).toHaveBeenCalled());
    expect(coaches.pay.mock.calls[0][2].amountCents).toBe(6000);
  });

  it("sin importe válido no manda nada", async () => {
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Pagar a Marta" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Importe"), { target: { value: "abc" } });
    await user.click(within(dialog).getByRole("button", { name: "Apuntar el pago" }));
    expect(await within(dialog).findByText(/importe válido/)).toBeInTheDocument();
    expect(coaches.pay).not.toHaveBeenCalled();
  });

  it("«De su bolsillo» exige socio y lo manda", async () => {
    coaches.pay.mockResolvedValue({});
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Pagar a Marta" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("radio", { name: "De su bolsillo" }));
    await user.click(within(dialog).getByRole("button", { name: "Apuntar el pago" }));
    expect(await within(dialog).findByText("Elige el socio")).toBeInTheDocument();
    expect(coaches.pay).not.toHaveBeenCalled();
    await user.selectOptions(await within(dialog).findByLabelText("¿Qué socio lo pagó?"), "s1");
    await user.click(within(dialog).getByRole("button", { name: "Apuntar el pago" }));
    await waitFor(() => expect(coaches.pay).toHaveBeenCalled());
    expect(coaches.pay.mock.calls[0][2]).toMatchObject({ payment: "PARTNER", partnerId: "s1" });
  });
});

describe("detalle", () => {
  const DETAIL = {
    items: [
      { date: "2026-11-10", kind: "GROUP", label: "Infantil", minutes: 60, hourlyCents: 1500, cents: 1500, missingRate: false },
      { date: "2026-11-12", kind: "PRIVATE", label: "Clase privada", minutes: 60, hourlyCents: 0, cents: 0, missingRate: true },
    ],
    payments: [{ id: "p1", date: "2026-11-15", amountCents: 2000, payment: "BANK" }],
  };

  it("lista las clases con su tarifa y deshace un pago borrando el apunte, tras confirmar", async () => {
    coaches.detail.mockResolvedValue(DETAIL);
    ledger.entries.remove.mockResolvedValue(undefined);
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Ver el detalle de Marta" }));
    const dialog = await screen.findByRole("dialog", { name: /Marta/ });
    expect(await within(dialog).findByText(/Infantil/)).toBeInTheDocument();
    expect(coaches.detail).toHaveBeenCalledWith("c1", "c1", "2026-11");
    expect(within(dialog).getByText("15,00 €/h")).toBeInTheDocument();
    expect(within(dialog).getByText("Falta la tarifa")).toBeInTheDocument();
    expect(within(dialog).getByText("Banco")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Deshacer pago" }));
    expect(ledger.entries.remove).not.toHaveBeenCalled();
    const confirm = (await screen.findAllByRole("alertdialog")).at(-1)!;
    await user.click(within(confirm).getByRole("button", { name: "Deshacer pago" }));
    await waitFor(() => expect(ledger.entries.remove).toHaveBeenCalledWith("c1", "p1"));
    expect(toast.success).toHaveBeenCalledWith("Pago deshecho");
  });

  it("sin clases ni pagos lo dice", async () => {
    coaches.detail.mockResolvedValue({ items: [], payments: [] });
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Ver el detalle de Marta" }));
    expect(await screen.findByText("Ninguna clase dada este mes.")).toBeInTheDocument();
    expect(screen.getByText("Sin pagos de este mes.")).toBeInTheDocument();
  });
});

describe("horas a mano", () => {
  it("apunta horas a mano de un entrenador", async () => {
    coaches.extraHours.create.mockResolvedValue({});
    const { user } = renderSection();
    await screen.findByRole("button", { name: "Ver el detalle de Marta" });
    await user.click(screen.getByRole("button", { name: /Añadir horas a mano/ }));
    const dialog = await screen.findByRole("dialog", { name: "Añadir horas a mano" });
    fireEvent.change(within(dialog).getByLabelText("Horas"), { target: { value: "1,5" } });
    fireEvent.change(within(dialog).getByLabelText(/^Nota/), { target: { value: "Sustitución" } });
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(coaches.extraHours.create).toHaveBeenCalled());
    expect(coaches.extraHours.create.mock.calls[0][1]).toMatchObject({
      coachStaffId: "c1", minutes: 90, note: "Sustitución", date: "2026-11-24",
    });
    expect(toast.success).toHaveBeenCalledWith("Horas apuntadas");
  });

  it("unas horas que no son un número entre 1 minuto y 24 h no se mandan", async () => {
    const { user } = renderSection();
    await screen.findByRole("button", { name: "Ver el detalle de Marta" });
    await user.click(screen.getByRole("button", { name: /Añadir horas a mano/ }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Horas"), { target: { value: "25" } });
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    expect(await within(dialog).findByText(/de 1 minuto a 24 horas/)).toBeInTheDocument();
    expect(coaches.extraHours.create).not.toHaveBeenCalled();
  });

  it("quien está de baja no admite días desde su baja: tope en el día anterior y no guarda uno posterior", async () => {
    coaches.overview.mockResolvedValue(overview([coach({ leftAt: "2026-11-10T09:00:00.000Z" })]));
    coaches.extraHours.create.mockResolvedValue({});
    const { user } = renderSection();
    await screen.findByRole("button", { name: "Ver el detalle de Marta" });
    await user.click(screen.getByRole("button", { name: /Añadir horas a mano/ }));
    const dialog = await screen.findByRole("dialog");
    const day = within(dialog).getByLabelText("Día");
    expect(day).toHaveAttribute("max", "2026-11-09");
    expect(day).toHaveValue("2026-11-09");
    expect(within(dialog).getByRole("status")).toHaveTextContent(/Está de baja: solo se pueden apuntar horas hasta el 9 de noviembre/);
    fireEvent.change(day, { target: { value: "2026-11-12" } });
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(/Está de baja/);
    expect(coaches.extraHours.create).not.toHaveBeenCalled();
    fireEvent.change(day, { target: { value: "2026-11-05" } });
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(coaches.extraHours.create).toHaveBeenCalled());
    expect(coaches.extraHours.create.mock.calls[0][1]).toMatchObject({ coachStaffId: "c1", date: "2026-11-05" });
  });

  it("quien sigue en el equipo no lleva tope de día", async () => {
    const { user } = renderSection();
    await screen.findByRole("button", { name: "Ver el detalle de Marta" });
    await user.click(screen.getByRole("button", { name: /Añadir horas a mano/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Día")).not.toHaveAttribute("max");
    expect(within(dialog).queryByRole("status")).not.toBeInTheDocument();
  });

  it("al elegir a quien está de baja, la fecha pasa a su último día", async () => {
    coaches.overview.mockResolvedValue(overview([
      coach(),
      coach({ coachStaffId: "c2", name: "Raúl", leftAt: "2026-11-10T09:00:00.000Z" }),
    ]));
    const { user } = renderSection();
    await screen.findByRole("button", { name: "Ver el detalle de Raúl" });
    await user.click(screen.getByRole("button", { name: /Añadir horas a mano/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Día")).toHaveValue("2026-11-24");
    expect(within(within(dialog).getByLabelText("Entrenador")).getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Marta", "Raúl (de baja)",
    ]);
    await user.selectOptions(within(dialog).getByLabelText("Entrenador"), "c2");
    expect(within(dialog).getByLabelText("Día")).toHaveValue("2026-11-09");
  });

  it("lista las horas a mano del mes y borrarlas pide confirmar", async () => {
    coaches.extraHours.list.mockResolvedValue([
      { id: "h1", coachStaffId: "c1", coachName: "Marta", date: "2026-11-05", minutes: 90, note: "Sustitución" },
    ]);
    coaches.extraHours.remove.mockResolvedValue(undefined);
    const { user } = renderSection();
    const table = within(await screen.findByRole("table", { name: "Horas a mano de noviembre de 2026" }));
    expect(table.getByText(/Marta · 1 h 30 min/)).toBeInTheDocument();
    expect(table.getByText("Sustitución")).toBeInTheDocument();
    await user.click(table.getByRole("button", { name: "Borrar las horas de Marta del 2026-11-05" }));
    const confirm = await screen.findByRole("alertdialog", { name: "¿Borrar estas horas?" });
    expect(coaches.extraHours.remove).not.toHaveBeenCalled();
    await user.click(within(confirm).getByRole("button", { name: "Borrar horas" }));
    await waitFor(() => expect(coaches.extraHours.remove).toHaveBeenCalledWith("c1", "h1"));
    expect(toast.success).toHaveBeenCalledWith("Horas borradas");
  });
});

describe("tarifas", () => {
  it("guarda la tarifa del club (sin entrenador) con su fecha", async () => {
    coaches.rates.save.mockResolvedValue({});
    const { user } = renderSection();
    await screen.findByRole("button", { name: "Ver el detalle de Marta" });
    fireEvent.change(await screen.findByLabelText("€ por hora"), { target: { value: "18" } });
    fireEvent.change(screen.getByLabelText("Vale desde"), { target: { value: "2026-11-16" } });
    await user.click(screen.getByRole("button", { name: "Guardar tarifa" }));
    await waitFor(() => expect(coaches.rates.save).toHaveBeenCalled());
    expect(coaches.rates.save.mock.calls[0][1]).toEqual({ coachStaffId: null, validFrom: "2026-11-16", hourlyCents: 1800 });
    expect(toast.success).toHaveBeenCalledWith("Tarifa guardada");
  });

  it("la tarifa de un entrenador lleva su id", async () => {
    coaches.rates.save.mockResolvedValue({});
    const { user } = renderSection();
    await screen.findByRole("button", { name: "Ver el detalle de Marta" });
    await user.selectOptions(screen.getByLabelText("Para"), "c1");
    fireEvent.change(screen.getByLabelText("€ por hora"), { target: { value: "20" } });
    await user.click(screen.getByRole("button", { name: "Guardar tarifa" }));
    await waitFor(() => expect(coaches.rates.save).toHaveBeenCalled());
    expect(coaches.rates.save.mock.calls[0][1]).toMatchObject({ coachStaffId: "c1", hourlyCents: 2000 });
  });

  it("sin precio válido no se guarda", async () => {
    const { user } = renderSection();
    await screen.findByRole("button", { name: "Ver el detalle de Marta" });
    await user.click(screen.getByRole("button", { name: "Guardar tarifa" }));
    expect(await screen.findByText(/Escribe una tarifa válida/)).toBeInTheDocument();
    expect(coaches.rates.save).not.toHaveBeenCalled();
  });

  it("enseña el histórico del club y las propias, y avisa de quien no tiene tarifa", async () => {
    coaches.overview.mockResolvedValue(overview([coach({ missingRate: true })]));
    coaches.rates.list.mockResolvedValue([
      { id: "r1", coachStaffId: null, coachName: null, validFrom: "2026-11-16", hourlyCents: 2000 },
      { id: "r2", coachStaffId: "c1", coachName: "Marta", validFrom: "2026-01-01", hourlyCents: 3000 },
    ]);
    renderSection();
    const club = within(await screen.findByRole("table", { name: "Tarifas del club" }));
    expect(club.getByText(/desde el 16 nov 2026/)).toBeInTheDocument();
    expect(club.getByText("20,00 €/h")).toBeInTheDocument();
    const own = within(screen.getByRole("table", { name: "Tarifas por entrenador" }));
    expect(own.getByText("Marta")).toBeInTheDocument();
    expect(own.getByText("30,00 €/h")).toBeInTheDocument();
    expect(screen.getByText(/Falta la tarifa de Marta: sus clases sin tarifa cuestan 0/)).toBeInTheDocument();
  });

  it("borrar una tarifa pide confirmar", async () => {
    coaches.rates.list.mockResolvedValue([
      { id: "r1", coachStaffId: null, coachName: null, validFrom: "2026-11-16", hourlyCents: 2000 },
    ]);
    coaches.rates.remove.mockResolvedValue(undefined);
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Borrar la tarifa de 2026-11-16" }));
    const confirm = await screen.findByRole("alertdialog", { name: "¿Borrar esta tarifa?" });
    expect(coaches.rates.remove).not.toHaveBeenCalled();
    await user.click(within(confirm).getByRole("button", { name: "Borrar tarifa" }));
    await waitFor(() => expect(coaches.rates.remove).toHaveBeenCalledWith("c1", "r1"));
    expect(toast.success).toHaveBeenCalledWith("Tarifa borrada");
  });
});
