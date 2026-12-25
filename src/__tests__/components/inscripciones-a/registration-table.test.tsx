/**
 * La tabla de inscripciones de A (R3 E2, contrato §E2): los filtros con su
 * número, «Elegir todas» con su estado (solo para quien gestiona), el vacío
 * según el filtro y los diálogos que se abren desde la fila. Por rol: quien
 * gestiona lo ve todo; Recepción cobra y corrige pero no gestiona; Resultados
 * y Entrenador solo miran.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { screen, within } from "@testing-library/react";

// La zona del club, ya sabida: sin las cuentas, solo se corrige el cobro de hoy en ella
vi.mock("@/lib/use-club-time-zone", () => ({
  useClubTimeZone: () => ({ timeZone: "Europe/Madrid", isError: false, refetch: vi.fn() }),
}));
const registrations = vi.hoisted(() => ({
  list: vi.fn(), payPair: vi.fn(), updatePayment: vi.fn(), bulkStatus: vi.fn(), moveCategory: vi.fn(), replacePartner: vi.fn(),
}));
vi.mock("@/lib/services/admin", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/admin")>()),
  adminService: { registrations, players: { create: vi.fn(), setMissingGender: vi.fn() } },
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), undo: vi.fn() } }));
vi.mock("@/lib/person-search", async (orig) => ({ ...(await orig<typeof import("@/lib/person-search")>()), searchPeopleForEnrollment: vi.fn(async () => []) }));
vi.mock("@/lib/use-bizum-receivers", () => ({ useBizumReceivers: () => undefined }));
const access = vi.hoisted(() => ({ role: "OWNER" as string, known: true }));
vi.mock("@/lib/use-club-access", async () => {
  const { canAccess } = await import("@/lib/club-permissions");
  return {
    // Sin saber aún los roles, `can` dice que sí a todo, como el hook de verdad
    useClubAccess: () => ({
      roles: null,
      can: (area: Parameters<typeof canAccess>[1], level: Parameters<typeof canAccess>[2] = "read") =>
        !access.known || canAccess([access.role as Parameters<typeof canAccess>[0][number]], area, level),
      known: access.known,
    }),
  };
});

import { RegistrationTable, type RegistrationCounts, type RegistrationTournament } from "@/components/admin/inscripciones-a/registration-table";
import type { RegFilter } from "@/lib/use-tournament-registrations";
import type { PairRegistration } from "@/lib/utils/registration-pairs";
import type { RegistrationStatus, TournamentCategory } from "@/types";
import { PAID_YESTERDAY, REGISTRATION_CLOCK, registrationFor, withoutPrivateData, type PaidState } from "../../golden/registration-money-rows";
import { renderA } from "./render-a";

const CATEGORIES = [
  { id: "cat-1", gender: "F", level: "3a", price: 30, totalSpots: 8, occupiedCount: 3, waitlistCount: 0 },
  { id: "cat-2", gender: "F", level: "2a", price: 30, totalSpots: 8, occupiedCount: 3, waitlistCount: 0 },
] as unknown as TournamentCategory[];

const TOURNAMENT = {
  id: "t1", kind: "TOURNAMENT", categories: CATEGORIES, timezone: "Europe/Madrid", club: { id: "c1" },
} as unknown as RegistrationTournament;

function pairFor(status: RegistrationStatus, paid: PaidState, id = "reg-1"): PairRegistration {
  const primary = { ...registrationFor({ status, paid }), id };
  return { pairKey: `k-${id}`, ids: [id], primary, status };
}

const COUNTS: RegistrationCounts = { all: 7, confirmed: 3, pending: 2, waitlist: 1, unpaid: 4 };

function show(
  props: Partial<{
    pairs: PairRegistration[];
    queuePairs: PairRegistration[];
    filter: RegFilter;
    selection: {
      keys: ReadonlySet<string>;
      allSelected?: boolean;
      canSelect?: (pair: PairRegistration) => boolean;
      /** Una tabla que no ofrece «Elegir todas» (la rueda). */
      withoutToggleAll?: boolean;
    };
    busyIds: ReadonlySet<string>;
    tournament: RegistrationTournament;
    perPlayer: boolean;
    locked: boolean;
  }> = {},
) {
  const onFilterChange = vi.fn();
  const onStatusChange = vi.fn();
  const onAvailability = vi.fn();
  const onToggle = vi.fn();
  const onToggleAll = vi.fn();
  const { selection: selectionProps, ...rest } = props;
  const selection = selectionProps && {
    keys: selectionProps.keys,
    allSelected: selectionProps.allSelected,
    canSelect: selectionProps.canSelect,
    onToggle,
    onToggleAll: selectionProps.withoutToggleAll ? undefined : onToggleAll,
  };
  const view = renderA(
    <RegistrationTable
      tournament={TOURNAMENT}
      pairs={[pairFor("PENDING", "none")]}
      filter="all"
      onFilterChange={onFilterChange}
      counts={COUNTS}
      selection={selection}
      href="/inscripciones/t1"
      onStatusChange={onStatusChange}
      onAvailability={onAvailability}
      {...rest}
    />,
  );
  return { ...view, onFilterChange, onStatusChange, onAvailability, onToggle, onToggleAll };
}

const NAMES = "Ana López y Bea Ruiz";

beforeAll(() => {
  // «Ahora» es el día en que se hicieron los cobros de las filas (`registrationFor`): se corrigen sin las cuentas
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(REGISTRATION_CLOCK.now);
});
afterAll(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  vi.clearAllMocks();
  access.role = "OWNER";
  access.known = true;
  registrations.list.mockResolvedValue([]);
});

describe("los filtros", () => {
  it("cinco, cada uno con su número, y el activo marcado", () => {
    show({ filter: "PENDING" });
    const group = screen.getByRole("group", { name: "Filtrar inscripciones" });
    const buttons = within(group).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["Todas 7", "Confirmadas 3", "Por confirmar 2", "En espera 1", "Sin cobrar 4"]);
    expect(within(group).getByRole("button", { name: "Por confirmar 2" })).toHaveAttribute("aria-pressed", "true");
  });

  it("elegir uno avisa a quien monta la tabla, que es quien filtra", async () => {
    const { user, onFilterChange } = show();
    await user.click(screen.getByRole("button", { name: "Sin cobrar 4" }));
    expect(onFilterChange).toHaveBeenCalledWith("UNPAID");
  });
});

describe("elegir filas", () => {
  const selection = { keys: new Set<string>(), allSelected: false };

  it("«Elegir todas» y una casilla por fila, para quien gestiona; marcar avisa con su clave", async () => {
    const { user, onToggle, onToggleAll } = show({ selection });
    await user.click(screen.getByRole("checkbox", { name: "Elegir todas" }));
    expect(onToggleAll).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("checkbox", { name: `Elegir a ${NAMES}` }));
    expect(onToggle).toHaveBeenCalledWith("k-reg-1");
  });

  it("con algunas elegidas «Elegir todas» queda a medias; con todas, marcada", () => {
    const some = show({ selection: { keys: new Set(["k-reg-1"]), allSelected: false }, pairs: [pairFor("PENDING", "none"), pairFor("PENDING", "none", "reg-2")] });
    expect(screen.getByRole("checkbox", { name: "Elegir todas" })).toHaveAttribute("aria-checked", "mixed");
    some.unmount();
    show({ selection: { keys: new Set(["k-reg-1"]), allSelected: true } });
    expect(screen.getByRole("checkbox", { name: "Elegir todas" })).toBeChecked();
  });

  it("`canSelect` deja elegir solo algunas filas y guarda el hueco de la casilla en las demás (la rueda: solo los sueltos)", async () => {
    const pairs = [pairFor("PENDING", "none"), pairFor("PENDING", "none", "reg-2")];
    const { user, onToggle } = show({ pairs, selection: { ...selection, canSelect: (p) => p.pairKey === "k-reg-2" } });
    expect(screen.getAllByRole("checkbox", { name: /^Elegir a / })).toHaveLength(1);
    await user.click(screen.getByRole("checkbox", { name: `Elegir a ${NAMES}` }));
    expect(onToggle).toHaveBeenCalledWith("k-reg-2");
    // Todas las filas tienen su celda de selección, con o sin casilla: las columnas no se corren
    expect(document.querySelectorAll('[data-slot="row-select"]')).toHaveLength(2);
  });

  it("sin `onToggleAll` no sale «Elegir todas», pero sí las casillas", () => {
    show({ selection: { keys: new Set<string>(), withoutToggleAll: true } });
    expect(screen.queryByRole("checkbox", { name: "Elegir todas" })).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: `Elegir a ${NAMES}` })).toBeInTheDocument();
  });

  it("sin `selection` no hay casillas aunque se gestione", () => {
    show();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it.each(["RECEPTION", "RESULTS", "COACH"])("%s no ve las casillas aunque la tabla las ofrezca", (role) => {
    access.role = role;
    show({ selection });
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });
});

describe("sin filas", () => {
  it("sin filtro invita a inscribir a quien gestiona y no a quien solo mira", () => {
    const first = show({ pairs: [] });
    expect(screen.getByText("No hay inscripciones")).toBeInTheDocument();
    expect(screen.getByText("Inscribe a la primera pareja con «Inscribir pareja».")).toBeInTheDocument();
    first.unmount();

    access.role = "RESULTS";
    show({ pairs: [] });
    expect(screen.getByText("No hay inscripciones")).toBeInTheDocument();
    expect(screen.queryByText(/Inscribe a la primera pareja/)).not.toBeInTheDocument();
  });

  it("en una rueda invita a «Inscribir» (no a «Inscribir pareja») y bloqueada, a nada", () => {
    const rueda = { ...TOURNAMENT, kind: "RUEDA", categories: [CATEGORIES[0]] } as RegistrationTournament;
    const open = show({ tournament: rueda, pairs: [] });
    expect(screen.getByText("Inscribe al primer jugador con «Inscribir».")).toBeInTheDocument();
    open.unmount();

    show({ tournament: rueda, pairs: [], locked: true });
    expect(screen.getByText("No hay inscripciones")).toBeInTheDocument();
    expect(screen.queryByText(/Inscribe al primer jugador/)).not.toBeInTheDocument();
  });

  it("con un filtro dice que ninguna coincide y ofrece quitarlo", async () => {
    const { user, onFilterChange } = show({ pairs: [], filter: "WAITLIST" });
    expect(screen.getByText("Ninguna inscripción coincide con el filtro")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Quitar el filtro" }));
    expect(onFilterChange).toHaveBeenCalledWith("all");
  });
});

describe("lo que se hace desde la fila", () => {
  it("«Cobrar pareja» abre el cobro de esa inscripción, y cerrarlo lo desmonta", async () => {
    const { user } = show();
    await user.click(screen.getByRole("button", { name: `Cobrar pareja de ${NAMES}` }));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar pareja" });
    await user.click(within(dialog).getAllByRole("button", { name: /^(Cancelar|Cerrar|Volver)$/ }).at(-1)!);
    expect(screen.queryByRole("dialog", { name: "Cobrar pareja" })).not.toBeInTheDocument();
  });

  it("«Confirmar» no abre nada: pide el cambio a quien monta la tabla, con la pareja", async () => {
    const pair = pairFor("PENDING", "both");
    const { user, onStatusChange } = show({ pairs: [pair] });
    await user.click(screen.getByRole("button", { name: `Confirmar la inscripción de ${NAMES}` }));
    expect(onStatusChange).toHaveBeenCalledWith(pair, "CONFIRMED");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it.each([
    ["Corregir cobro de Ana López", "dialog", "Corregir cobro"],
    ["Cambiar pareja", "dialog", "Cambiar pareja"],
    ["Cambiar categoría", "dialog", "Cambiar categoría"],
    ["Cancelar inscripción", "alertdialog", `Cancelar la inscripción de ${NAMES}`],
  ] as const)("«%s» abre su diálogo", async (item, role, title) => {
    const { user } = show({ pairs: [pairFor("PENDING", "titular")] });
    await user.click(screen.getByRole("button", { name: `Más acciones de ${NAMES}` }));
    await user.click(await screen.findByRole("menuitem", { name: item }));
    expect(await screen.findByRole(role, { name: title })).toBeInTheDocument();
  });

  it("una cancelada con cobro (en «Todas») ofrece «Corregir cobro» y abre su ventana: con cobros no se borra el torneo, hay que quitarlos", async () => {
    const { user } = show({ pairs: [pairFor("CANCELLED", "both")] });
    expect(screen.queryByRole("button", { name: /^Cobrar/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: `Más acciones de ${NAMES}` }));
    await user.click(await screen.findByRole("menuitem", { name: "Corregir cobro de Bea Ruiz" }));
    expect(await screen.findByRole("dialog", { name: "Corregir cobro" })).toHaveAccessibleDescription(/^Bea Ruiz/);
  });

  it("«Disponibilidad» pide ver la de esa inscripción", async () => {
    const { user, onAvailability } = show({ pairs: [pairFor("CONFIRMED", "both", "reg-9")] });
    await user.click(screen.getByRole("button", { name: `Más acciones de ${NAMES}` }));
    await user.click(await screen.findByRole("menuitem", { name: "Disponibilidad" }));
    expect(onAvailability).toHaveBeenCalledWith("reg-9");
  });

  it("las que están cambiando de estado quedan apagadas y las demás no", () => {
    show({
      pairs: [pairFor("PENDING", "none", "reg-1"), pairFor("PENDING", "none", "reg-2")],
      busyIds: new Set(["reg-2"]),
    });
    const [first, second] = screen.getAllByRole("button", { name: `Cobrar pareja de ${NAMES}` });
    expect(first).toBeEnabled();
    expect(second).toBeDisabled();
  });

  it("una rueda: el que va sin pareja es un «Suelto» y no ofrece poner ni cambiar pareja", async () => {
    const solo = { ...registrationFor({ status: "CONFIRMED", paid: "none", solo: true }), id: "reg-s" };
    const { user } = show({
      tournament: { ...TOURNAMENT, kind: "RUEDA", categories: [CATEGORIES[0]] } as RegistrationTournament,
      pairs: [{ pairKey: "k-s", ids: ["reg-s"], primary: solo, status: "CONFIRMED" }],
    });
    expect(screen.getByText("Suelto")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Más acciones de Ana López" }));
    expect(screen.queryByRole("menuitem", { name: /pareja/i })).not.toBeInTheDocument();
  });

  it("el puesto en la cola sale de `queuePairs` (todas las del torneo), no de las que se ven", () => {
    const ahead = pairFor("WAITLIST", "none", "reg-1");
    const behind = { ...pairFor("WAITLIST", "none", "reg-2"), pairKey: "k-2" };
    behind.primary = { ...behind.primary, createdAt: "2026-12-02T10:00:00.000Z" };

    const alone = show({ pairs: [behind], filter: "WAITLIST" });
    expect(screen.getByText("En espera · 1.ª")).toBeInTheDocument();
    alone.unmount();

    show({ pairs: [behind], queuePairs: [ahead, behind], filter: "WAITLIST" });
    expect(screen.getByText("En espera · 2.ª")).toBeInTheDocument();
  });
});

describe("bloqueada (una rueda que ya empezó): solo se cobra", () => {
  const rueda = { ...TOURNAMENT, kind: "RUEDA", categories: [CATEGORIES[0]] } as RegistrationTournament;
  const selection = { keys: new Set<string>(), allSelected: false };

  it("el propietario cobra y corrige el cobro, pero no confirma, cancela ni elige filas", async () => {
    const { user } = show({ tournament: rueda, pairs: [pairFor("PENDING", "titular")], locked: true, selection });
    expect(screen.getByRole("button", { name: "Cobrar a Bea Ruiz" })).toBeEnabled();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: `Más acciones de ${NAMES}` }));
    expect(await screen.findByRole("menuitem", { name: "Corregir cobro de Ana López" })).toBeInTheDocument();
    for (const name of ["Confirmar", "Mover a espera", "Cancelar inscripción"]) {
      expect(screen.queryByRole("menuitem", { name })).not.toBeInTheDocument();
    }
  });

  it("una por confirmar y ya cobrada no ofrece «Confirmar»: el back respondería 409 RUEDA_ALREADY_STARTED", () => {
    show({ tournament: rueda, pairs: [pairFor("PENDING", "both")], locked: true });
    expect(screen.queryByRole("button", { name: /Confirmar/ })).not.toBeInTheDocument();
  });
});

describe("por rol (contrato §E2)", () => {
  const pairs = [pairFor("PENDING", "titular")];

  it.each(["OWNER", "MANAGER", "TOURNAMENTS"])("%s cobra y gestiona", async (role) => {
    access.role = role;
    const { user } = show({ pairs });
    expect(screen.getByRole("button", { name: "Cobrar a Bea Ruiz" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: `Más acciones de ${NAMES}` }));
    for (const name of ["Confirmar", "Cambiar pareja", "Cancelar inscripción", "Corregir cobro de Ana López"]) {
      expect(await screen.findByRole("menuitem", { name })).toBeInTheDocument();
    }
  });

  it("RECEPTION cobra y corrige el cobro, sin gestionar", async () => {
    access.role = "RECEPTION";
    const { user } = show({ pairs });
    expect(screen.getByRole("button", { name: "Cobrar a Bea Ruiz" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: `Más acciones de ${NAMES}` }));
    expect(await screen.findByRole("menuitem", { name: "Corregir cobro de Ana López" })).toBeInTheDocument();
    for (const name of ["Confirmar", "Mover a espera", "Cambiar pareja", "Cambiar categoría", "Cancelar inscripción"]) {
      expect(screen.queryByRole("menuitem", { name })).not.toBeInTheDocument();
    }
  });

  it.each(["RESULTS", "COACH"])("%s solo mira: ni cobrar ni gestionar", async (role) => {
    access.role = role;
    const { user } = show({ pairs });
    expect(screen.queryByRole("button", { name: /^(Cobrar|Confirmar)/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: `Más acciones de ${NAMES}` }));
    const items = within(await screen.findByRole("menu")).getAllByRole("menuitem").map((i) => i.textContent);
    expect(items).toEqual(["Disponibilidad"]);
  });

  describe("un cobro de otro día (la zona del club y «hoy», de la tabla)", () => {
    const yesterday: PairRegistration[] = [{
      pairKey: "k-reg-1", ids: ["reg-1"], status: "CONFIRMED",
      primary: { ...registrationFor({ status: "CONFIRMED", paid: "titular", paidAt: PAID_YESTERDAY }), id: "reg-1" },
    }];

    it("Recepción no lo corrige y la fila dice que es del propietario o el gestor", async () => {
      access.role = "RECEPTION";
      const { user } = show({ pairs: yesterday });
      expect(screen.getByText("Se cobró otro día: corregir el cobro de Ana López es del propietario o el gestor.")).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: `Más acciones de ${NAMES}` }));
      const items = within(await screen.findByRole("menu")).getAllByRole("menuitem").map((i) => i.textContent);
      expect(items).not.toContain("Corregir cobro de Ana López");
    });

    it("el propietario sí lo corrige, sin ningún aviso", async () => {
      access.role = "OWNER";
      const { user } = show({ pairs: yesterday });
      expect(screen.queryByText(/Se cobró otro día/)).not.toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: `Más acciones de ${NAMES}` }));
      expect(await screen.findByRole("menuitem", { name: "Corregir cobro de Ana López" })).toBeInTheDocument();
    });

    it("sin saber aún los roles no se ofrece ni cobrar ni corregir: el cobro de otro día es de quien lleva las cuentas", async () => {
      access.known = false;
      const { user } = show({ pairs: yesterday });
      expect(screen.queryByRole("button", { name: `Cobrar pareja de ${NAMES}` })).not.toBeInTheDocument();
      expect(screen.queryByText(/Se cobró otro día/)).not.toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: `Más acciones de ${NAMES}` }));
      const items = within(await screen.findByRole("menu")).getAllByRole("menuitem").map((i) => i.textContent);
      expect(items).toEqual(["Disponibilidad"]);
    });
  });
});

describe("quien no ve los cobros de los jugadores (Resultados)", () => {
  const rows = () => {
    const pair = pairFor("CONFIRMED", "titular");
    return [{ ...pair, primary: withoutPrivateData(pair.primary) }];
  };
  const columns = () => screen.getAllByRole("columnheader").map((c) => c.textContent);
  const filters = () =>
    within(screen.getByRole("group", { name: "Filtrar inscripciones" })).getAllByRole("button").map((b) => b.textContent);

  it("RESULTS: sin columna Cobro, sin chips y sin el filtro «Sin cobrar», pero con los nombres y el estado", () => {
    access.role = "RESULTS";
    show({ pairs: rows() });
    expect(columns()).toEqual(["Pareja", "Categoría", "Estado", "Acciones"]);
    expect(filters()).toEqual(["Todas 7", "Confirmadas 3", "Por confirmar 2", "En espera 1"]);
    expect(screen.queryByRole("list", { name: `Cobro de ${NAMES}` })).not.toBeInTheDocument();
    expect(screen.queryByText(/Sin cobrar|Cobrado|Gratis/)).not.toBeInTheDocument();
    expect(screen.getByText("Ana López")).toBeInTheDocument();
    expect(screen.getByText("Bea Ruiz")).toBeInTheDocument();
    expect(screen.getByText("Confirmada")).toBeInTheDocument();
  });

  it("COACH, que tampoco escribe en torneos ni en caja, igual", () => {
    access.role = "COACH";
    show({ pairs: rows() });
    expect(columns()).not.toContain("Cobro");
    expect(filters()).not.toContain("Sin cobrar 4");
  });

  it.each(["OWNER", "MANAGER", "TOURNAMENTS", "RECEPTION"])("%s: columna Cobro con el chip de cada jugador y el filtro «Sin cobrar»", (role) => {
    access.role = role;
    show({ pairs: [pairFor("CONFIRMED", "titular")] });
    expect(columns()).toEqual(["Pareja", "Categoría", "Estado", "Cobro", "Acciones"]);
    expect(filters()).toEqual(["Todas 7", "Confirmadas 3", "Por confirmar 2", "En espera 1", "Sin cobrar 4"]);
    const chips = within(screen.getByRole("list", { name: `Cobro de ${NAMES}` })).getAllByRole("listitem").map((li) => li.textContent);
    expect(chips).toEqual(["Ana López · Cobrado (Efectivo)", "Bea Ruiz · Sin cobrar"]);
  });

  it("aún sin saber quién mira (`known` falso) no se enseña el cobro, ni al propietario", () => {
    access.known = false;
    show({ pairs: [pairFor("CONFIRMED", "titular")] });
    expect(columns()).not.toContain("Cobro");
    expect(filters()).not.toContain("Sin cobrar 4");
    expect(screen.queryByText(/Sin cobrar|Cobrado/)).not.toBeInTheDocument();
  });
});
