/**
 * Las cuotas de la escuela en A (R4 E2). La parte que manda es la primera: lo que
 * ofrece cada fila por rol y estado de la cuota, con las filas de los dorados
 * (`golden/school-fee-rows.ts`, que prueba la lógica pura en
 * `school-fee-actions.test.ts`): aquí se comprueba que la tabla enseña justo eso,
 * en botones y en el «⋯». Después, lo que dice cada fila, el filtro, los vacíos,
 * generar, recalcular, anular, quitar un cobro, ver los pagos y editar.
 *
 * Hoy es el martes 15/12/2026 a las 11:00 de Madrid. La zona del club llega con
 * el club: las filas con la zona sin saber (`null`) son de la lógica pura.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { canAccess, type ClubArea, type ClubStaffRole } from "@/lib/club-permissions";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), undo: vi.fn() } }));
const state = vi.hoisted(() => ({ roles: ["OWNER"] as string[] }));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({
    roles: state.roles,
    can: (area: ClubArea, level: "read" | "write" = "read") => canAccess(state.roles as ClubStaffRole[], area, level),
    known: true,
  }),
}));
const admin = vi.hoisted(() => ({ clubs: { findOne: vi.fn() } }));
vi.mock("@/lib/services/admin", () => ({ adminService: admin }));
const accounts = vi.hoisted(() => ({ partners: { list: vi.fn() } }));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: accounts,
}));
const school = vi.hoisted(() => ({ groups: { list: vi.fn() } }));
vi.mock("@/lib/services/school", async (orig) => {
  const actual = await orig<typeof import("@/lib/services/school")>();
  return { ...actual, schoolService: { ...actual.schoolService, ...school } };
});
const billing = vi.hoisted(() => ({
  fees: {
    list: vi.fn(), generate: vi.fn(), update: vi.fn(), collect: vi.fn(), unpay: vi.fn(), undoCollection: vi.fn(),
    recalculate: vi.fn(), cancel: vi.fn(), payPending: vi.fn(),
  },
}));
vi.mock("@/lib/services/school-billing", async (orig) => {
  const actual = await orig<typeof import("@/lib/services/school-billing")>();
  return { ...actual, schoolBillingService: { ...actual.schoolBillingService, ...billing } };
});
const recovery = vi.hoisted(() => ({ config: { get: vi.fn(), update: vi.fn() } }));
vi.mock("@/lib/services/school-recovery", async (orig) => {
  const actual = await orig<typeof import("@/lib/services/school-recovery")>();
  return { ...actual, schoolRecoveryService: { ...actual.schoolRecoveryService, ...recovery } };
});

import { FeesSection } from "@/components/admin/escuela-a/fees-section";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";
import { feeHasPayment } from "@/lib/utils/school-fee-actions";
import type { SchoolFee, SchoolFeePayment } from "@/types/school-billing";
import {
  EXTRA_FEE_ROWS, FEE_ROWS, FEE_STATES, MADRID, NOW, ROLES, feeOf, type FeeOffer, type FeeState,
} from "../../golden/school-fee-rows";

const GROUPS = [
  { id: "g1", name: "Iniciación", monthlyFeeCents: 8000 },
  { id: "g2", name: "Avanzado", monthlyFeeCents: null },
];

/** El nombre de cada fila de la tabla de los dorados: único y con su estado, para saber cuál falla. */
const nameOf = (state: FeeState) => `A${String(FEE_STATES.indexOf(state) + 1).padStart(2, "0")} ${state}`;
const withName = (state: FeeState): SchoolFee => ({ ...feeOf(state), id: `f-${state}`, customerName: nameOf(state) });

/** Una cuota con otro id y alumno (para las pruebas que no son de la tabla de los dorados). */
const fee = (id: string, name: string, patch: Partial<SchoolFee> = {}): SchoolFee => ({
  ...feeOf("pending"), id, customerName: name, clubCustomerId: `cc-${id}`, ...patch,
});
const payment = (patch: Partial<SchoolFeePayment> = {}): SchoolFeePayment => ({
  id: "p1", collectionId: "col-1", amountCents: 2000, paymentMethod: "CASH", bizumPartnerName: null,
  paidAt: "2026-12-15T09:30:00.000Z", paidByName: "Recepción", ...patch,
});

function renderSection(roles: string[] = ["OWNER"], canWrite = canAccess(roles as ClubStaffRole[], "school", "write")) {
  state.roles = roles;
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={qc}>
      <FeesSection clubId="c1" canWrite={canWrite} />
    </QueryClientProvider>,
  );
  return { user, invalidate, qc };
}

const refreshed = (invalidate: { mock: { calls: unknown[][] } }) =>
  invalidate.mock.calls.some(([filters]) => JSON.stringify((filters as { queryKey: unknown }).queryKey) === '["school-billing","c1"]');

/** La fila de un alumno, cuando ya ha cargado la tabla. */
async function rowOf(name: string): Promise<HTMLElement> {
  const header = await screen.findByRole("rowheader", { name: new RegExp(`^${name}`) });
  return header.closest("tr") as HTMLElement;
}

/** Abre el «⋯» de la fila y devuelve lo que ofrece; lo deja cerrado. Sin «⋯», una lista vacía. */
async function menuOf(user: ReturnType<typeof userEvent.setup>, name: string): Promise<string[]> {
  const row = await rowOf(name);
  const trigger = within(row).queryByRole("button", { name: `Más acciones de ${name}` });
  if (!trigger) return [];
  await user.click(trigger);
  const items = (await screen.findAllByRole("menuitem")).map((item) => item.textContent ?? "");
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
  return items;
}

const MENU_ITEM: Partial<Record<FeeOffer, string>> = {
  undo: "Quitar cobro",
  recalculate: "Recalcular",
  edit: "Editar",
  cancel: "Anular",
};

/** Lo que tiene que decir la fila (botón y «⋯») según lo que ofrece. */
function expectedUi(fee: SchoolFee, offers: readonly FeeOffer[]) {
  const none = offers.includes("none");
  const items = [
    ...(offers.includes("collect") ? ["Cobrar todo lo que debe el alumno"] : []),
    ...(!none && feeHasPayment(fee) ? ["Ver pagos"] : []),
    ...offers.flatMap((o) => (MENU_ITEM[o] ? [MENU_ITEM[o] as string] : [])),
  ];
  return { collectButton: offers.includes("collect"), locked: offers.includes("undoLocked"), items: items.sort() };
}

beforeAll(() => {
  // Solo el reloj: los temporizadores siguen siendo los de verdad (findBy, React Query)
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  // jsdom no trae matchMedia: el PC (el filtro es segmentado y las ventanas, centradas)
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {},
  }));
});
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.clearAllMocks();
  state.roles = ["OWNER"];
  admin.clubs.findOne.mockResolvedValue({ id: "c1", timezone: MADRID, accountsEnabled: true });
  accounts.partners.list.mockResolvedValue([{ id: "s1", name: "Rodri", active: true }]);
  school.groups.list.mockResolvedValue(GROUPS);
  billing.fees.list.mockResolvedValue(FEE_STATES.map(withName));
  billing.fees.generate.mockResolvedValue({ month: "2026-12", groups: 1, due: 3, created: 3, existing: 0, warnings: [] });
  billing.fees.update.mockResolvedValue({});
  billing.fees.unpay.mockResolvedValue({});
  billing.fees.undoCollection.mockResolvedValue([]);
  billing.fees.recalculate.mockResolvedValue({ status: "PENDING" });
  billing.fees.cancel.mockResolvedValue({});
  recovery.config.get.mockResolvedValue({ recoveryNoticeHours: 12, recoveryValidDays: 30, feeDueDay: 10, autoGenerateFees: false });
  recovery.config.update.mockResolvedValue({});
});

// ── Lo que ofrece cada fila: los dorados, con botones ───────────────────────

describe("Lo que ofrece la tabla por rol y estado de la cuota (dorados `school-fee-rows`)", () => {
  // La zona del club se sabe siempre aquí (la tabla espera a tenerla): sus filas con `null` son de la lógica pura
  describe.each(ROLES)("%s", (role) => {
    it("cada una de las 12 cuotas ofrece justo lo que dice la tabla de los dorados", async () => {
      const { user } = renderSection([role]);
      await rowOf(nameOf("pending"));

      const mismatches: unknown[] = [];
      for (const row of FEE_ROWS.filter((r) => r.role === role && r.zone === MADRID)) {
        const feeRow = withName(row.state);
        const name = nameOf(row.state);
        const expected = expectedUi(feeRow, row.offers);
        const tr = await rowOf(name);
        const actual = {
          collectButton: within(tr).queryByRole("button", { name: `Cobrar la cuota de ${name}` }) !== null,
          locked: within(tr).queryByText("Cobro de otro día: lo quita el propietario o el gestor") !== null,
          items: (await menuOf(user, name)).sort(),
        };
        if (JSON.stringify(actual) !== JSON.stringify(expected)) mismatches.push({ state: row.state, expected, actual });
      }
      expect(mismatches).toEqual([]);
    }, 60_000);
  });

  it("manda `canWrite`: aunque el rol sea el del propietario, sin él no hay columna de acciones ni botones", async () => {
    renderSection(["OWNER"], false);
    await rowOf(nameOf("pending"));
    expect(screen.queryByRole("columnheader", { name: "Acciones" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Cobrar la cuota/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Más acciones/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Generar cuotas/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Cobrar todo lo pendiente/ })).not.toBeInTheDocument();
    // Y los ajustes se leen pero no se cambian
    expect(screen.queryByRole("button", { name: "Guardar ajustes" })).not.toBeInTheDocument();
  });

  it("COACH (sin escribir la escuela): ninguna columna de acciones ni botones", async () => {
    renderSection(["COACH"]);
    await rowOf(nameOf("pending"));
    expect(screen.queryByRole("columnheader", { name: "Acciones" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Cobrar la cuota/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Más acciones/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Generar cuotas/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Cobrar todo lo pendiente/ })).not.toBeInTheDocument();
  });

  it.each(EXTRA_FEE_ROWS)("$name", async ({ role, fee: extra, offers }) => {
    billing.fees.list.mockResolvedValue([{ ...extra, id: "fx", customerName: "Extra" }]);
    const { user } = renderSection([role]);
    const tr = await rowOf("Extra");
    const expected = expectedUi(extra, offers);
    expect(within(tr).queryByRole("button", { name: "Cobrar la cuota de Extra" }) !== null).toBe(expected.collectButton);
    expect(within(tr).queryByText("Cobro de otro día: lo quita el propietario o el gestor") !== null).toBe(expected.locked);
    expect((await menuOf(user, "Extra")).sort()).toEqual(expected.items);
  });
});

// ── Lo que dice la tabla ────────────────────────────────────────────────────

describe("Lo que dice la tabla", () => {
  it("una cuota de noviembre con descuento y prorrateo: importes, desglose, plazo, «Automática» y «Mes anterior»", async () => {
    billing.fees.list.mockResolvedValue([
      fee("f1", "Marta", {
        month: "2026-11", amountCents: 4375, listCents: 8000, discountCents: 625, prorationNote: "5 de 8 clases",
        pendingCents: 4375, status: "OVERDUE", dueDate: "2026-11-10", createdByName: null,
      }),
    ]);
    renderSection();
    const tr = await rowOf("Marta");
    const row = within(tr);
    // La cuota y lo que falta por cobrar (no hay nada cobrado)
    expect(row.getAllByRole("cell", { name: /43,75 €/ })).toHaveLength(2);
    expect(row.getByText("5 de 8 clases · − 6,25 €")).toBeInTheDocument();
    expect(row.getByText("Atrasada")).toBeInTheDocument();
    expect(row.getByText("Hasta el 10")).toBeInTheDocument();
    expect(row.getByText("Automática")).toBeInTheDocument();
    expect(row.getByText("Mes anterior")).toBeInTheDocument();
  });

  it("la cuota de este mes no lleva «Mes anterior»", async () => {
    renderSection();
    const tr = await rowOf(nameOf("pending"));
    expect(within(tr).queryByText("Mes anterior")).not.toBeInTheDocument();
  });

  it("usa «Por cobrar», no «Sin cobrar»", async () => {
    renderSection();
    await rowOf(nameOf("pending"));
    expect(screen.getByRole("columnheader", { name: "Por cobrar" })).toBeInTheDocument();
    expect(screen.queryByText("Sin cobrar")).not.toBeInTheDocument();
    // El chip del estado de la que nadie ha tocado
    const cells = within(await rowOf(nameOf("pending"))).getAllByRole("cell");
    expect(within(cells[4]).getByText("Por cobrar")).toBeInTheDocument();
  });

  it("anulada: el motivo del sistema y la nota, sin importes por cobrar ni acciones", async () => {
    billing.fees.list.mockResolvedValue([
      fee("f1", "Ana", {
        status: "CANCELLED", cancelledAt: "2026-12-12T10:00:00.000Z", cancelReason: "PAUSED", note: "Se lo dijo su madre",
      }),
    ]);
    renderSection();
    const row = within(await rowOf("Ana"));
    expect(row.getByText("Anulada")).toBeInTheDocument();
    expect(row.getByText("Baja temporal")).toBeInTheDocument();
    expect(row.getByText("Se lo dijo su madre")).toBeInTheDocument();
    expect(row.queryByText("Hasta el 10")).not.toBeInTheDocument();
    expect(row.queryByRole("button")).not.toBeInTheDocument();
  });

  it("archivada: «Archivada» con su explicación, sin importes cobrados ni por cobrar y sin acciones, ni para el propietario", async () => {
    billing.fees.list.mockResolvedValue([withName("archived")]);
    renderSection();
    const row = within(await rowOf(nameOf("archived")));
    expect(row.getByText("Archivada")).toBeInTheDocument();
    expect(row.getByText("Más de 6 años: ya no se guardan sus datos de cobro")).toBeInTheDocument();
    expect(row.getAllByText("—")).toHaveLength(2);
    expect(row.queryByRole("button")).not.toBeInTheDocument();
  });

  it("cobrada entera: el método en el estado y lo cobrado", async () => {
    renderSection();
    const row = within(await rowOf(nameOf("paidToday")));
    expect(row.getByText("Cobrada · Efectivo")).toBeInTheDocument();
    expect(row.getAllByText("45,00 €").length).toBeGreaterThanOrEqual(2);
    expect(row.queryByText(/Hasta el/)).not.toBeInTheDocument();
  });

  it("un cobro de otro día, para recepción, lo dice en la fila en vez de ofrecerlo", async () => {
    renderSection(["RECEPTION"]);
    const row = within(await rowOf(nameOf("paidYesterday")));
    expect(row.getByText("Cobro de otro día: lo quita el propietario o el gestor")).toBeInTheDocument();
  });
});

// ── Totales, filtro, mes y grupo ────────────────────────────────────────────

describe("Totales, filtro, mes y grupo", () => {
  const MIXED = [
    fee("f1", "Marta", { status: "OVERDUE" }),
    fee("f2", "Luis", { status: "PARTIAL", paidCents: 2000, pendingCents: 2500, payments: [payment()] }),
    fee("f3", "Pablo", { status: "PAID", paidCents: 4500, pendingCents: 0, paymentMethod: "CASH", paidAt: "2026-12-15T09:30:00.000Z", payments: [payment({ amountCents: 4500 })] }),
    fee("f4", "Ana", { status: "CANCELLED", cancelledAt: "2026-12-12T10:00:00.000Z" }),
  ];

  it("los totales: lo que falta (también lo atrasado) y lo cobrado, sin contar las anuladas", async () => {
    billing.fees.list.mockResolvedValue(MIXED);
    renderSection();
    await rowOf("Marta");
    expect(screen.getByText("Por cobrar", { selector: "span.text-sm" })).toBeInTheDocument();
    // 45,00 + 25,00 por cobrar en 2 cuotas; 20,00 + 45,00 cobrado, con 1 cobrada entera
    expect(screen.getByText("70,00 €")).toBeInTheDocument();
    expect(screen.getByText("2 cuotas")).toBeInTheDocument();
    expect(screen.getByText("65,00 €")).toBeInTheDocument();
    expect(screen.getByText("1 cuota cobrada entera")).toBeInTheDocument();
  });

  it("el filtro corta la tabla con sus contadores y «Quitar filtros» la devuelve", async () => {
    billing.fees.list.mockResolvedValue(MIXED);
    const { user } = renderSection();
    await rowOf("Marta");
    const filter = screen.getByRole("group", { name: "Filtrar cuotas" });
    expect(within(filter).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Todas 4", "Por cobrar 2", "Cobradas 1", "Anuladas 1",
    ]);

    await user.click(within(filter).getByRole("button", { name: "Cobradas 1" }));
    expect(screen.getByRole("rowheader", { name: /^Pablo/ })).toBeInTheDocument();
    expect(screen.queryByRole("rowheader", { name: /^Marta/ })).not.toBeInTheDocument();

    await user.click(within(filter).getByRole("button", { name: "Anuladas 1" }));
    expect(screen.getByRole("rowheader", { name: /^Ana/ })).toBeInTheDocument();
    expect(screen.queryByRole("rowheader", { name: /^Pablo/ })).not.toBeInTheDocument();
  });

  it("un filtro sin cuotas lo dice y se quita", async () => {
    billing.fees.list.mockResolvedValue([fee("f1", "Marta", { status: "OVERDUE" })]);
    const { user } = renderSection();
    await rowOf("Marta");
    await user.click(within(screen.getByRole("group", { name: "Filtrar cuotas" })).getByRole("button", { name: "Cobradas 0" }));
    expect(screen.getByText("Ninguna cuota con ese filtro")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Quitar filtros" }));
    expect(await rowOf("Marta")).toBeInTheDocument();
  });

  it("el mes empieza en el de hoy y se cambia con las flechas: pide las cuotas de ese mes", async () => {
    const { user } = renderSection();
    await rowOf(nameOf("pending"));
    expect(screen.getByText("Diciembre de 2026")).toBeInTheDocument();
    expect(billing.fees.list).toHaveBeenLastCalledWith("c1", { month: "2026-12" });

    await user.click(screen.getByRole("button", { name: "Mes anterior" }));
    expect(await screen.findByText("Noviembre de 2026")).toBeInTheDocument();
    await waitFor(() => expect(billing.fees.list).toHaveBeenLastCalledWith("c1", { month: "2026-11" }));

    await user.click(screen.getByRole("button", { name: "Mes siguiente" }));
    await user.click(screen.getByRole("button", { name: "Mes siguiente" }));
    expect(await screen.findByText("Enero de 2027")).toBeInTheDocument();
  });

  it("elegir un grupo pide solo las cuotas de ese grupo", async () => {
    const { user } = renderSection();
    await rowOf(nameOf("pending"));
    await user.selectOptions(screen.getByRole("combobox", { name: "Grupo" }), "g1");
    await waitFor(() => expect(billing.fees.list).toHaveBeenLastCalledWith("c1", { month: "2026-12", groupId: "g1" }));
  });
});

// ── Vacíos y errores ────────────────────────────────────────────────────────

describe("Vacíos y errores", () => {
  it("sin cuotas del mes: invita a generarlas (quien puede escribir)", async () => {
    billing.fees.list.mockResolvedValue([]);
    const { user } = renderSection();
    expect(await screen.findByText("No hay cuotas de diciembre de 2026")).toBeInTheDocument();
    const generate = within(screen.getByText("No hay cuotas de diciembre de 2026").closest("[data-slot=empty-state]") as HTMLElement)
      .getByRole("button", { name: "Generar cuotas de diciembre de 2026" });
    await user.click(generate);
    expect(await screen.findByRole("alertdialog", { name: "Generar las cuotas de diciembre de 2026" })).toBeInTheDocument();
  });

  it("sin cuotas del mes y sin escribir la escuela: lo dice sin botón de generar", async () => {
    billing.fees.list.mockResolvedValue([]);
    renderSection(["COACH"]);
    expect(await screen.findByText("No hay cuotas de diciembre de 2026")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Generar cuotas/ })).not.toBeInTheDocument();
  });

  it("sin cuotas de un grupo: lo dice y «Quitar filtros» vuelve a todos", async () => {
    const { user } = renderSection();
    await rowOf(nameOf("pending"));
    billing.fees.list.mockImplementation(async (_club: string, filters: { groupId?: string }) => (filters.groupId ? [] : FEE_STATES.map(withName)));
    await user.selectOptions(screen.getByRole("combobox", { name: "Grupo" }), "g2");
    expect(await screen.findByText("No hay cuotas de ese grupo este mes")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Quitar filtros" }));
    expect(await rowOf(nameOf("pending"))).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Grupo" })).toHaveValue("");
  });

  it("si las cuotas no cargan, lo dice con «Reintentar»", async () => {
    billing.fees.list.mockRejectedValueOnce(new ApiError("Error del servidor", 500));
    const { user } = renderSection();
    expect(await screen.findByText("No se han podido cargar los datos")).toBeInTheDocument();
    billing.fees.list.mockResolvedValue([fee("f1", "Marta")]);
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await rowOf("Marta")).toBeInTheDocument();
  });

  it("si la zona del club no llega, lo dice con «Reintentar» en vez de suponer una", async () => {
    admin.clubs.findOne.mockRejectedValue(new ApiError("Error del servidor", 500));
    renderSection();
    expect(await screen.findByText("No se han podido cargar los datos")).toBeInTheDocument();
    expect(billing.fees.list).not.toHaveBeenCalled();
  });

  it("ningún grupo con cuota mensual: lo avisa", async () => {
    school.groups.list.mockResolvedValue([{ id: "g2", name: "Avanzado", monthlyFeeCents: null }]);
    renderSection();
    expect(await screen.findByText("Ningún grupo tiene cuota mensual. Ponla al crear o editar el grupo.")).toBeInTheDocument();
  });
});

// ── Generar ─────────────────────────────────────────────────────────────────

describe("Generar las cuotas del mes", () => {
  it("confirma, genera las del mes elegido de todos los grupos y dice cuántas", async () => {
    const { user, invalidate } = renderSection();
    await rowOf(nameOf("pending"));
    await user.click(screen.getByRole("button", { name: "Generar cuotas de diciembre de 2026" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Generar las cuotas de diciembre de 2026" });
    expect(dialog).toHaveAccessibleDescription(/de los grupos con cuota mensual/);
    // Genera cuotas para todo el mes: un Intro de más no debe confirmar
    expect(within(dialog).getByRole("button", { name: "Volver" })).toHaveFocus();
    expect(within(dialog).getByRole("button", { name: "Generar cuotas" })).not.toHaveFocus();
    await user.click(within(dialog).getByRole("button", { name: "Generar cuotas" }));

    await waitFor(() => expect(billing.fees.generate).toHaveBeenCalledWith("c1", "2026-12", undefined));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Se han creado 3 cuotas"));
    expect(refreshed(invalidate)).toBe(true);
  });

  it("de un grupo, solo de ese grupo; si no había nada nuevo, avisa sin éxito y enseña los avisos", async () => {
    billing.fees.generate.mockResolvedValue({
      month: "2026-12", groups: 1, due: 3, created: 0, existing: 3, warnings: ["Marta no tiene teléfono"],
    });
    const { user } = renderSection();
    await rowOf(nameOf("pending"));
    await user.selectOptions(screen.getByRole("combobox", { name: "Grupo" }), "g1");
    await user.click(screen.getByRole("button", { name: "Generar cuotas de diciembre de 2026" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Generar las cuotas de diciembre de 2026" });
    expect(dialog).toHaveAccessibleDescription(/del grupo elegido/);
    await user.click(within(dialog).getByRole("button", { name: "Generar cuotas" }));

    await waitFor(() => expect(billing.fees.generate).toHaveBeenCalledWith("c1", "2026-12", "g1"));
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith("No había cuotas nuevas · 3 ya estaban"));
    expect(toast.success).not.toHaveBeenCalled();
    expect(await screen.findByText("Marta no tiene teléfono")).toBeInTheDocument();
  });

  it("si falla, lo dice y cierra la confirmación", async () => {
    billing.fees.generate.mockRejectedValueOnce(new ApiError("Error del servidor", 500));
    const { user } = renderSection();
    await rowOf(nameOf("pending"));
    await user.click(screen.getByRole("button", { name: "Generar cuotas de diciembre de 2026" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Generar cuotas" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Error del servidor"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });
});

// ── Cobrar ──────────────────────────────────────────────────────────────────

describe("Los cobros desde la tabla", () => {
  it("«Cobrar» abre la ventana de la cuota con su importe y cobra con su id", async () => {
    billing.fees.list.mockResolvedValue([fee("f1", "Marta")]);
    billing.fees.collect.mockResolvedValue([{ ...fee("f1", "Marta"), payments: [payment({ amountCents: 4500 })] }]);
    const { user } = renderSection();
    await user.click(within(await rowOf("Marta")).getByRole("button", { name: "Cobrar la cuota de Marta" }));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar cuota" });
    expect(dialog).toHaveAccessibleDescription("Marta · Iniciación · Diciembre de 2026");

    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));
    await waitFor(() =>
      expect(billing.fees.collect).toHaveBeenCalledWith("c1", {
        clubCustomerId: "cc-f1", amountCents: 4500, paymentMethod: "CASH", feeIds: ["f1"],
      }),
    );
    await waitFor(() => expect(toast.undo).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Cobrar cuota" })).not.toBeInTheDocument());
  });

  it("«Cobrar todo lo que debe el alumno» abre su ventana con sus cuotas", async () => {
    billing.fees.list.mockResolvedValue([fee("f1", "Marta")]);
    const { user } = renderSection();
    await user.click(within(await rowOf("Marta")).getByRole("button", { name: "Más acciones de Marta" }));
    await user.click(await screen.findByRole("menuitem", { name: "Cobrar todo lo que debe el alumno" }));

    expect(await screen.findByRole("dialog", { name: "Cobrar al alumno" })).toBeInTheDocument();
    await waitFor(() => expect(billing.fees.list).toHaveBeenCalledWith("c1", { clubCustomerId: "cc-f1" }));
  });

  it("«Cobrar todo lo pendiente (n)» cuenta las cuotas con algo pendiente del mes y abre su ventana con el total", async () => {
    billing.fees.list.mockResolvedValue([
      fee("f1", "Marta"),
      fee("f2", "Luis", { status: "PARTIAL", paidCents: 2000, pendingCents: 2500, payments: [payment()] }),
      fee("f3", "Pablo", { status: "PAID", paidCents: 4500, pendingCents: 0, paymentMethod: "CASH", paidAt: "2026-12-15T09:30:00.000Z", payments: [payment()] }),
    ]);
    const { user } = renderSection();
    await rowOf("Marta");
    await user.click(screen.getByRole("button", { name: "Cobrar todo lo pendiente (2)" }));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar todo lo pendiente" });
    expect(dialog).toHaveAccessibleDescription("Diciembre de 2026 · todos los grupos");
    expect(screen.getByRole("button", { name: "Cobrar 70,00 €" })).toBeEnabled();
  });

  it("«Cobrar todo lo pendiente» manda justo las cuotas que cuentan el número y el total que se ven, sin las pagadas ni las anuladas", async () => {
    billing.fees.list.mockResolvedValue([
      fee("f1", "Marta"),
      fee("f2", "Luis", { status: "PARTIAL", paidCents: 2000, pendingCents: 2500, payments: [payment()] }),
      fee("f3", "Pablo", { status: "PAID", paidCents: 4500, pendingCents: 0, paymentMethod: "CASH", paidAt: "2026-12-15T09:30:00.000Z", payments: [payment()] }),
      // Anulada con importe: no cuenta ni en el número, ni en el total, ni en la lista que se manda
      fee("f4", "Ana", { status: "CANCELLED", cancelledAt: "2026-12-02T10:00:00.000Z" }),
    ]);
    billing.fees.payPending.mockResolvedValue({ paid: 2, totalCents: 7000 });
    const { user } = renderSection();
    await rowOf("Marta");
    await user.click(screen.getByRole("button", { name: "Cobrar todo lo pendiente (2)" }));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar todo lo pendiente" });
    expect(within(dialog).getByText(/2 cuotas sin cobrar\./)).toBeInTheDocument();
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));

    await waitFor(() =>
      expect(billing.fees.payPending).toHaveBeenCalledWith("c1", "2026-12", "CASH", undefined, undefined, 7000, [
        { feeId: "f1", pendingCents: 4500 },
        { feeId: "f2", pendingCents: 2500 },
      ]),
    );
  });

  it("«Cobrar todo lo pendiente» manda las cuotas de cuando se pulsó, aunque la lista se recargue con la ventana abierta", async () => {
    billing.fees.list.mockResolvedValue([fee("f1", "Marta"), fee("f2", "Luis")]);
    billing.fees.payPending.mockResolvedValue({ paid: 2, totalCents: 9000 });
    const { user, qc } = renderSection();
    await rowOf("Marta");
    await user.click(screen.getByRole("button", { name: "Cobrar todo lo pendiente (2)" }));
    await screen.findByRole("dialog", { name: "Cobrar todo lo pendiente" });

    // Con la ventana abierta, otro aparato cobra la de Marta y entra Bea con el
    // mismo importe: siguen siendo 2 cuotas y 90,00 €, y la lista se recarga
    // (por ejemplo, al volver a la pestaña)
    billing.fees.list.mockResolvedValue([
      fee("f1", "Marta", { status: "PAID", paidCents: 4500, pendingCents: 0, paymentMethod: "CARD", paidAt: "2026-12-15T09:30:00.000Z", payments: [payment()] }),
      fee("f2", "Luis"),
      fee("f3", "Bea"),
    ]);
    const calls = billing.fees.list.mock.calls.length;
    await qc.refetchQueries();
    await waitFor(() => expect(billing.fees.list.mock.calls.length).toBeGreaterThan(calls));
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));

    // Viajan las que se veían al pulsar: el back verá que ya no son esas (409)
    await waitFor(() =>
      expect(billing.fees.payPending).toHaveBeenCalledWith("c1", "2026-12", "CASH", undefined, undefined, 9000, [
        { feeId: "f1", pendingCents: 4500 },
        { feeId: "f2", pendingCents: 4500 },
      ]),
    );
  });

  it("sin nada pendiente, no ofrece «Cobrar todo lo pendiente»", async () => {
    billing.fees.list.mockResolvedValue([withName("paidToday")]);
    renderSection();
    await rowOf(nameOf("paidToday"));
    expect(screen.queryByRole("button", { name: /Cobrar todo lo pendiente/ })).not.toBeInTheDocument();
  });
});

// ── Recalcular y anular ─────────────────────────────────────────────────────

describe("Recalcular y anular", () => {
  it("recalcular confirma y recarga; si ya no toca cuota, lo dice", async () => {
    billing.fees.list.mockResolvedValue([fee("f1", "Marta")]);
    billing.fees.recalculate.mockResolvedValue({ ...fee("f1", "Marta"), status: "CANCELLED" });
    const { user, invalidate } = renderSection();
    await user.click(within(await rowOf("Marta")).getByRole("button", { name: "Más acciones de Marta" }));
    await user.click(await screen.findByRole("menuitem", { name: "Recalcular" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Recalcular la cuota" });
    expect(dialog).toHaveAccessibleDescription(/La cuota de Marta se vuelve a calcular/);
    // Viene de «⋯»: el foco tiene que quedarse en «Volver», dentro de la ventana
    expect(within(dialog).getByRole("button", { name: "Volver" })).toHaveFocus();
    expect(within(dialog).getByRole("button", { name: "Recalcular" })).not.toHaveFocus();
    await user.click(within(dialog).getByRole("button", { name: "Recalcular" }));

    await waitFor(() => expect(billing.fees.recalculate).toHaveBeenCalledWith("c1", "f1"));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Ya no toca cuota: se ha anulado"));
    expect(refreshed(invalidate)).toBe(true);
  });

  it("anular pide confirmar y manda el motivo; sin motivo, no manda nota", async () => {
    billing.fees.list.mockResolvedValue([fee("f1", "Marta")]);
    const { user } = renderSection();
    await user.click(within(await rowOf("Marta")).getByRole("button", { name: "Más acciones de Marta" }));
    await user.click(await screen.findByRole("menuitem", { name: "Anular" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Anular la cuota" });
    await user.type(within(dialog).getByRole("textbox", { name: "Motivo (opcional)" }), "Se dio de baja");
    await user.click(within(dialog).getByRole("button", { name: "Anular cuota" }));

    await waitFor(() => expect(billing.fees.cancel).toHaveBeenCalledWith("c1", "f1", "Se dio de baja"));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cuota anulada"));

    await user.click(within(await rowOf("Marta")).getByRole("button", { name: "Más acciones de Marta" }));
    await user.click(await screen.findByRole("menuitem", { name: "Anular" }));
    await user.click(within(await screen.findByRole("alertdialog", { name: "Anular la cuota" })).getByRole("button", { name: "Anular cuota" }));
    await waitFor(() => expect(billing.fees.cancel).toHaveBeenLastCalledWith("c1", "f1", undefined));
  });

  it("si otro aparato la ha cobrado (409 con pagos), lo dice, recarga y cierra la confirmación", async () => {
    billing.fees.list.mockResolvedValue([fee("f1", "Marta")]);
    billing.fees.cancel.mockRejectedValueOnce(new ApiError("La cuota tiene pagos", 409, "SCHOOL_FEE_HAS_PAYMENTS"));
    const { user, invalidate } = renderSection();
    await user.click(within(await rowOf("Marta")).getByRole("button", { name: "Más acciones de Marta" }));
    await user.click(await screen.findByRole("menuitem", { name: "Anular" }));
    await user.click(within(await screen.findByRole("alertdialog", { name: "Anular la cuota" })).getByRole("button", { name: "Anular cuota" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("La cuota ya tiene pagos: deshaz el cobro antes de recalcularla o anularla."),
    );
    expect(refreshed(invalidate)).toBe(true);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });
});

// ── Quitar un cobro y ver los pagos ─────────────────────────────────────────

describe("Quitar un cobro y ver los pagos", () => {
  const OWED = fee("f1", "Luis", {
    status: "PARTIAL", paidCents: 2000, pendingCents: 2500,
    payments: [payment({ paymentMethod: "BIZUM", bizumPartnerName: "Rodri" })],
  });

  it("«Quitar cobro» dice a quién se resta antes de confirmar, quita todos los pagos y avisa", async () => {
    billing.fees.list.mockResolvedValue([OWED]);
    const { user, invalidate } = renderSection();
    await user.click(within(await rowOf("Luis")).getByRole("button", { name: "Más acciones de Luis" }));
    await user.click(await screen.findByRole("menuitem", { name: "Quitar cobro" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Quitar el cobro de la cuota?" });
    expect(within(dialog).getByText("Se resta 20,00 € a Rodri.")).toBeInTheDocument();
    // Viene de «⋯»: el foco tiene que quedarse en «Volver», dentro de la ventana
    expect(within(dialog).getByRole("button", { name: "Volver" })).toHaveFocus();
    expect(within(dialog).getByRole("button", { name: "Quitar el cobro" })).not.toHaveFocus();
    await user.click(within(dialog).getByRole("button", { name: "Quitar el cobro" }));

    // Con el cobro tal como se veía (la guarda): los ids de sus pagos y su `paidAt` (null: se cobra a trozos)
    await waitFor(() => expect(billing.fees.unpay).toHaveBeenCalledWith("c1", "f1", { paymentIds: ["p1"], paidAt: null }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cobro quitado: la cuota vuelve a estar por cobrar"));
    expect(refreshed(invalidate)).toBe(true);
  });

  /** Abre «Quitar cobro» de la fila de Luis y devuelve la confirmación. */
  async function openUnpay(user: ReturnType<typeof userEvent.setup>) {
    await user.click(within(await rowOf("Luis")).getByRole("button", { name: "Más acciones de Luis" }));
    await user.click(await screen.findByRole("menuitem", { name: "Quitar cobro" }));
    return screen.findByRole("alertdialog", { name: "¿Quitar el cobro de la cuota?" });
  }

  it("la guarda lleva todos los pagos de la cuota y su `paidAt` crudo (el ISO), tal como los da el listado", async () => {
    const PAID_AT = "2026-12-15T09:30:00.000Z";
    billing.fees.list.mockResolvedValue([
      fee("f1", "Luis", {
        status: "PAID", paidCents: 4500, pendingCents: 0, paidAt: PAID_AT,
        payments: [payment({ id: "p7", amountCents: 2000 }), payment({ id: "p8", collectionId: "col-2", amountCents: 2500 })],
      }),
    ]);
    const { user } = renderSection();
    const dialog = await openUnpay(user);
    await user.click(within(dialog).getByRole("button", { name: "Quitar el cobro" }));
    await waitFor(() =>
      expect(billing.fees.unpay).toHaveBeenCalledWith("c1", "f1", { paymentIds: ["p7", "p8"], paidAt: PAID_AT }),
    );
    expect(billing.fees.unpay).toHaveBeenCalledTimes(1);
  });

  it("manda el cobro de la cuota al abrir la confirmación, no el de la lista que se recarga con ella abierta", async () => {
    billing.fees.list.mockResolvedValue([OWED]);
    const { user, qc } = renderSection();
    const dialog = await openUnpay(user);

    // Otro aparato quita ese cobro y cobra otro, y la lista se recarga mientras la confirmación sigue abierta
    billing.fees.list.mockResolvedValue([
      { ...OWED, payments: [payment({ id: "p9", collectionId: "col-9", amountCents: 500 })], paidCents: 500, pendingCents: 4000 },
    ]);
    await act(async () => { await qc.invalidateQueries({ queryKey: ["school-billing", "c1"] }); });
    await waitFor(() => expect(billing.fees.list).toHaveBeenCalledTimes(2));

    await user.click(within(dialog).getByRole("button", { name: "Quitar el cobro" }));
    await waitFor(() => expect(billing.fees.unpay).toHaveBeenCalledTimes(1));
    expect(billing.fees.unpay).toHaveBeenCalledWith("c1", "f1", { paymentIds: ["p1"], paidAt: null });
  });

  it("409 PAYMENT_CHANGED (otro aparato cambió ese cobro): recarga, avisa con el mensaje del back y cierra la confirmación", async () => {
    billing.fees.list.mockResolvedValue([OWED]);
    billing.fees.unpay.mockRejectedValueOnce(
      new ApiError("El cobro de esta cuota ha cambiado desde que lo viste: revísalo.", 409, "PAYMENT_CHANGED"),
    );
    const { user, invalidate } = renderSection();
    const dialog = await openUnpay(user);
    await user.click(within(dialog).getByRole("button", { name: "Quitar el cobro" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("El cobro de esta cuota ha cambiado desde que lo viste")),
    );
    expect(refreshed(invalidate)).toBe(true);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("un cobro en efectivo se resta de la caja de hoy; el de otro día, de la caja de ese día", async () => {
    billing.fees.list.mockResolvedValue([
      fee("f1", "Luis", {
        status: "PARTIAL", paidCents: 3000, pendingCents: 1500,
        payments: [payment(), payment({ id: "p2", collectionId: "col-2", amountCents: 1000, paidAt: "2026-12-14T10:00:00.000Z" })],
      }),
    ]);
    const { user } = renderSection();
    await user.click(within(await rowOf("Luis")).getByRole("button", { name: "Más acciones de Luis" }));
    await user.click(await screen.findByRole("menuitem", { name: "Quitar cobro" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Quitar el cobro de la cuota?" });
    expect(within(dialog).getByText("Se resta 20,00 € de la caja de hoy.")).toBeInTheDocument();
    expect(within(dialog).getByText("Se resta 10,00 € de la caja del lun 14 dic.")).toBeInTheDocument();
  });

  it("si el back no deja (403 de otro día), lo dice y recarga", async () => {
    billing.fees.list.mockResolvedValue([OWED]);
    billing.fees.unpay.mockRejectedValueOnce(new ApiError("Ese cobro es de otro día: lo deshace el propietario o el gestor", 403));
    const { user, invalidate } = renderSection();
    await user.click(within(await rowOf("Luis")).getByRole("button", { name: "Más acciones de Luis" }));
    await user.click(await screen.findByRole("menuitem", { name: "Quitar cobro" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Quitar el cobro" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Ese cobro es de otro día: lo deshace el propietario o el gestor"));
    expect(refreshed(invalidate)).toBe(true);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("«Ver pagos» lista cuándo, cómo y quién cobró cada parte, y deshace ese cobro (el de la colección)", async () => {
    billing.fees.list.mockResolvedValue([OWED]);
    const { user, invalidate } = renderSection();
    await user.click(within(await rowOf("Luis")).getByRole("button", { name: "Más acciones de Luis" }));
    await user.click(await screen.findByRole("menuitem", { name: "Ver pagos" }));
    const dialog = await screen.findByRole("dialog", { name: "Pagos de la cuota" });
    expect(dialog).toHaveAccessibleDescription("Luis · Iniciación · Diciembre de 2026 · 20,00 € de 45,00 €");
    const item = within(within(dialog).getByRole("list", { name: "Pagos" })).getByRole("listitem");
    expect(item).toHaveTextContent("20,00 € · Bizum · Rodri");
    expect(item).toHaveTextContent("mar 15 dic, 10:30 · Recepción");

    await user.click(within(dialog).getByRole("button", { name: "Deshacer el cobro de 20,00 € de Luis" }));
    const confirm = await screen.findByRole("alertdialog", { name: "¿Deshacer este cobro?" });
    expect(within(confirm).getByText("Se resta 20,00 € a Rodri.")).toBeInTheDocument();
    expect(within(confirm).getByRole("button", { name: "Volver" })).toHaveFocus();
    expect(within(confirm).getByRole("button", { name: "Deshacer el cobro" })).not.toHaveFocus();
    await user.click(within(confirm).getByRole("button", { name: "Deshacer el cobro" }));

    await waitFor(() => expect(billing.fees.undoCollection).toHaveBeenCalledWith("c1", "col-1"));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cobro deshecho"));
    expect(refreshed(invalidate)).toBe(true);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Pagos de la cuota" })).not.toBeInTheDocument());
  });

  it("recepción no puede deshacer en «Ver pagos» el cobro de ayer: lo dice en vez de ofrecerlo", async () => {
    billing.fees.list.mockResolvedValue([
      fee("f1", "Luis", {
        status: "PARTIAL", paidCents: 2000, pendingCents: 2500,
        payments: [payment({ paidAt: "2026-12-14T10:00:00.000Z" }), payment({ id: "p2", collectionId: "col-2", amountCents: 500 })],
      }),
    ]);
    const { user } = renderSection(["RECEPTION"]);
    await user.click(within(await rowOf("Luis")).getByRole("button", { name: "Más acciones de Luis" }));
    await user.click(await screen.findByRole("menuitem", { name: "Ver pagos" }));
    const dialog = await screen.findByRole("dialog", { name: "Pagos de la cuota" });
    // El de ayer, sin botón y con el motivo; el de hoy, con botón
    expect(within(dialog).getByText("Es de otro día: lo deshace el propietario o el gestor.")).toBeInTheDocument();
    expect(within(dialog).getAllByRole("button", { name: /Deshacer el cobro de/ })).toHaveLength(1);
    expect(within(dialog).getByRole("button", { name: "Deshacer el cobro de 5,00 € de Luis" })).toBeInTheDocument();
  });

  it("una cuota antigua cobrada entera sin pagos apuntados no tiene lista: lo dice y no ofrece deshacer ahí", async () => {
    billing.fees.list.mockResolvedValue([withName("paidOld")]);
    const { user } = renderSection();
    await user.click(within(await rowOf(nameOf("paidOld"))).getByRole("button", { name: `Más acciones de ${nameOf("paidOld")}` }));
    await user.click(await screen.findByRole("menuitem", { name: "Ver pagos" }));
    const dialog = await screen.findByRole("dialog", { name: "Pagos de la cuota" });
    expect(within(dialog).getByText(/Cobrada entera \(Efectivo, .*\) antes de los cobros por partes/)).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /Deshacer el cobro de/ })).not.toBeInTheDocument();
  });
});

// ── Editar ──────────────────────────────────────────────────────────────────

describe("Editar la cuota", () => {
  const openEdit = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
    await user.click(within(await rowOf(name)).getByRole("button", { name: `Más acciones de ${name}` }));
    await user.click(await screen.findByRole("menuitem", { name: "Editar" }));
    return screen.findByRole("dialog", { name: "Editar cuota" });
  };

  it("el propietario cambia el importe y la nota", async () => {
    billing.fees.list.mockResolvedValue([fee("f1", "Marta")]);
    const { user, invalidate } = renderSection();
    const dialog = await openEdit(user, "Marta");
    expect(dialog).toHaveAccessibleDescription("Marta · Iniciación · Diciembre de 2026");
    const amount = within(dialog).getByRole("textbox", { name: "Importe de la cuota" });
    expect(amount).toHaveValue("45,00");
    await user.clear(amount);
    await user.type(amount, "40");
    await user.type(within(dialog).getByRole("textbox", { name: /Nota/ }), "Descuento puntual");
    await user.click(screen.getByRole("button", { name: "Guardar cuota" }));

    await waitFor(() => expect(billing.fees.update).toHaveBeenCalledWith("c1", "f1", { amountCents: 4000, note: "Descuento puntual" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cuota guardada"));
    expect(refreshed(invalidate)).toBe(true);
  });

  it("el botón «Guardar cuota» está enlazado a su formulario por un id propio de la ventana, no por uno fijo que dos ventanas compartirían", async () => {
    billing.fees.list.mockResolvedValue([fee("f1", "Marta")]);
    const { user } = renderSection();
    const dialog = await openEdit(user, "Marta");
    const save = screen.getByRole("button", { name: "Guardar cuota" });
    const formId = save.getAttribute("form");
    expect(formId).toBeTruthy();
    expect(formId).not.toBe("fee-edit-form");
    expect(dialog.querySelector(`form[id="${formId}"]`)).not.toBeNull();
  });

  it("el importe no baja de lo ya cobrado ni pasa del tope: lo dice y no guarda", async () => {
    billing.fees.list.mockResolvedValue([
      fee("f1", "Luis", { status: "PARTIAL", paidCents: 2000, pendingCents: 2500, payments: [payment()] }),
    ]);
    const { user } = renderSection();
    const dialog = await openEdit(user, "Luis");
    const amount = within(dialog).getByRole("textbox", { name: "Importe de la cuota" });
    expect(dialog).toHaveTextContent("Ya lleva cobrados 20,00 €: el importe no puede ser menor.");
    await user.clear(amount);
    await user.type(amount, "10");
    await user.click(screen.getByRole("button", { name: "Guardar cuota" }));
    expect(await within(dialog).findByText("Ya lleva cobrados 20,00 €: el importe no puede ser menor")).toBeInTheDocument();

    await user.clear(amount);
    await user.type(amount, "200000");
    await user.click(screen.getByRole("button", { name: "Guardar cuota" }));
    expect(await within(dialog).findByText("El importe no puede pasar de 100.000 €")).toBeInTheDocument();
    expect(billing.fees.update).not.toHaveBeenCalled();
  });

  it("recepción solo cambia la nota: el importe va apagado y no se manda", async () => {
    billing.fees.list.mockResolvedValue([fee("f1", "Marta")]);
    const { user } = renderSection(["RECEPTION"]);
    const dialog = await openEdit(user, "Marta");
    expect(within(dialog).getByRole("textbox", { name: "Importe de la cuota" })).toBeDisabled();
    expect(dialog).toHaveTextContent("El importe lo cambia el propietario o el gestor; tú puedes cambiar la nota.");
    await user.type(within(dialog).getByRole("textbox", { name: /Nota/ }), "Hermana de Luis");
    await user.click(screen.getByRole("button", { name: "Guardar cuota" }));

    await waitFor(() => expect(billing.fees.update).toHaveBeenCalledWith("c1", "f1", { note: "Hermana de Luis" }));
  });

  it("una cuota antigua cobrada entera sin pagos no cambia de importe hasta quitarle el cobro", async () => {
    billing.fees.list.mockResolvedValue([withName("paidOld")]);
    const { user } = renderSection();
    const dialog = await openEdit(user, nameOf("paidOld"));
    expect(within(dialog).getByRole("textbox", { name: "Importe de la cuota" })).toBeDisabled();
    expect(dialog).toHaveTextContent("Está cobrada: quítale el cobro para cambiar el importe.");
  });

  it("si otro aparato la ha anulado (409), lo dice, recarga y cierra la ventana", async () => {
    billing.fees.list.mockResolvedValue([fee("f1", "Marta")]);
    billing.fees.update.mockRejectedValueOnce(new ApiError("La cuota ya está anulada", 409, "SCHOOL_FEE_CANCELLED"));
    const { user, invalidate } = renderSection();
    await openEdit(user, "Marta");
    await user.click(screen.getByRole("button", { name: "Guardar cuota" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Esta cuota se ha anulado desde otro aparato. Hemos recargado la lista."));
    expect(refreshed(invalidate)).toBe(true);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Editar cuota" })).not.toBeInTheDocument());
  });

  it("si el back no admite el importe (400), dice su motivo y la ventana sigue abierta para corregirlo", async () => {
    billing.fees.list.mockResolvedValue([fee("f1", "Marta")]);
    billing.fees.update.mockRejectedValueOnce(
      new ApiError("El importe no puede ser menor que lo cobrado (20,00 €)", 400, "SCHOOL_FEE_BELOW_PAID"),
    );
    const { user, invalidate } = renderSection();
    await openEdit(user, "Marta");
    await user.click(screen.getByRole("button", { name: "Guardar cuota" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("El importe no puede ser menor que lo cobrado (20,00 €)"));
    expect(refreshed(invalidate)).toBe(false);
    expect(screen.getByRole("dialog", { name: "Editar cuota" })).toBeInTheDocument();
  });
});
