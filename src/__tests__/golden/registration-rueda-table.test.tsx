/**
 * Dorados del dinero por jugador en la tabla de inscripciones de una rueda
 * (R3 E5, contrato §E5): lo que `RegistrationTable` pinta para una rueda
 * (`perPlayer`) es lo que dicen las filas de `registration-money-rows.ts` para
 * `kind: "rueda"`: «Cobrar» y «Corregir cobro», con los permisos de verdad de
 * cada rol. Y el
 * suelto, que va sin compañero, se cobra solo: «Cobrar a Ana López», no «Cobrar
 * pareja», con el cobro de ella únicamente. La lógica común ya la fijan
 * `registration-payment-actions.test.ts` y `registration-states.test.ts`; esto
 * es la misma tabla, ahora en la pantalla.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { screen, within } from "@testing-library/react";

vi.setConfig({ testTimeout: 30_000 });

// La zona del club, ya sabida: sin las cuentas, solo se corrige el cobro de hoy en ella
vi.mock("@/lib/use-club-time-zone", () => ({
  useClubTimeZone: () => ({ timeZone: "Europe/Madrid", isError: false, refetch: vi.fn() }),
}));

vi.mock("@/lib/services/admin", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/admin")>()),
  adminService: { registrations: { list: vi.fn(), payPair: vi.fn(), updatePayment: vi.fn(), bulkStatus: vi.fn() }, players: { create: vi.fn() } },
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), undo: vi.fn() } }));
vi.mock("@/lib/use-bizum-receivers", () => ({ useBizumReceivers: () => undefined }));
const access = vi.hoisted(() => ({ role: "OWNER" as string }));
vi.mock("@/lib/use-club-access", async () => {
  const { canAccess } = await import("@/lib/club-permissions");
  return {
    useClubAccess: () => ({
      roles: null,
      can: (area: Parameters<typeof canAccess>[1], level: Parameters<typeof canAccess>[2] = "read") =>
        canAccess([access.role as Parameters<typeof canAccess>[0][number]], area, level),
      known: true,
    }),
  };
});

import { RegistrationTable, type RegistrationTournament } from "@/components/admin/inscripciones-a/registration-table";
import type { PairRegistration } from "@/lib/utils/registration-pairs";
import type { TournamentCategory } from "@/types";
import { renderA } from "../components/inscripciones-a/render-a";
import {
  EXTRA_PERMISSION_ROWS, PERMISSION_ROWS, REGISTRATION_CLOCK, registrationFor,
  type PermissionRow, type RegistrationOffer,
} from "./registration-money-rows";

const RUEDA = {
  id: "t1", kind: "RUEDA", timezone: "Europe/Madrid", club: { id: "c1" },
  categories: [{ id: "cat-1", gender: "G", level: "4a", price: 15, totalSpots: 16, occupiedCount: 3, waitlistCount: 0 }] as unknown as TournamentCategory[],
} as unknown as RegistrationTournament;

const COUNTS = { all: 1, confirmed: 1, pending: 0, waitlist: 0, unpaid: 0 };

function show(context: PermissionRow["context"]) {
  const primary = registrationFor(context);
  const pair: PairRegistration = { pairKey: `k-${primary.id}`, ids: [primary.id], primary, status: context.status };
  return renderA(
    <RegistrationTable
      tournament={RUEDA}
      pairs={[pair]}
      filter="all"
      onFilterChange={vi.fn()}
      counts={COUNTS}
      selection={{ keys: new Set(), onToggle: vi.fn() }}
      href="/ruedas/t1?tab=inscritos"
      onStatusChange={vi.fn()}
      onAvailability={vi.fn()}
    />,
  );
}

/** Lo que de verdad ofrece la fila para el dinero: el botón principal y lo que lleva «⋯». */
async function offeredOf(context: PermissionRow["context"]): Promise<RegistrationOffer[]> {
  const { user } = show(context);
  const offered: RegistrationOffer[] = [];
  if (screen.queryByRole("button", { name: /^Cobrar / })) offered.push("collect");
  const more = screen.queryByRole("button", { name: /^Más acciones de / });
  if (more) {
    await user.click(more);
    const items = within(await screen.findByRole("menu")).getAllByRole("menuitem").map((i) => i.textContent ?? "");
    if (items.some((t) => /^Cobrar /.test(t)) && !offered.includes("collect")) offered.push("collect");
    if (items.some((t) => /^Corregir cobro de /.test(t))) offered.push("correct");
  }
  return (["collect", "correct"] as const).filter((offer) => offered.includes(offer));
}

const PAID = { none: "sin cobros", titular: "cobró la titular", partner: "cobró la compañera", both: "cobraron las dos" };
const RUEDA_ROWS = PERMISSION_ROWS.filter((row) => row.context.kind === "rueda");

beforeAll(() => {
  // «Ahora» es el día en que se hicieron los cobros de las filas (`registrationFor`)
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(REGISTRATION_CLOCK.now);
});
afterAll(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  vi.clearAllMocks();
  access.role = "OWNER";
});

describe("la tabla de una rueda ofrece lo que dicen los dorados (por jugador)", () => {
  it.each(RUEDA_ROWS.map((row) => [`${row.context.role} · ${row.context.status} · ${PAID[row.context.paid]}`, row] as const))(
    "%s",
    async (_name, row) => {
      access.role = row.context.role;
      expect(await offeredOf(row.context)).toEqual(row.offers);
    },
  );

  it.each(EXTRA_PERMISSION_ROWS.filter((row) => row.context.kind === "rueda").map((row) => [row.name, row] as const))(
    "%s",
    async (_name, row) => {
      access.role = row.context.role;
      expect(await offeredOf(row.context)).toEqual(row.offers);
    },
  );

  it("la tabla de dorados trae todos los casos de la rueda: 6 roles, 4 estados y 4 estados de cobro", () => {
    expect(RUEDA_ROWS).toHaveLength(6 * 4 * 4);
  });
});

describe("el suelto de una rueda se cobra solo", () => {
  it("sin cobrar: «Cobrar a Ana López», no «Cobrar pareja», y su cobro es el único de la fila", () => {
    show({ role: "OWNER", kind: "rueda", status: "CONFIRMED", paid: "none", solo: true, price: 15 });

    expect(screen.getByRole("button", { name: "Cobrar a Ana López" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: /Cobrar pareja/ })).not.toBeInTheDocument();
    const cobro = screen.getByRole("list", { name: "Cobro de Ana López" });
    expect(within(cobro).getAllByRole("listitem").map((i) => i.textContent)).toEqual(["Ana López · Sin cobrar"]);
  });

  it("cobrado: su cobro sale cobrado, ya no se cobra y solo se puede corregir (no hay a quién traspasar)", async () => {
    const { user } = show({ role: "OWNER", kind: "rueda", status: "CONFIRMED", paid: "titular", solo: true, price: 15 });

    expect(screen.queryByRole("button", { name: /^Cobrar/ })).not.toBeInTheDocument();
    const cobro = screen.getByRole("list", { name: "Cobro de Ana López" });
    expect(within(cobro).getAllByRole("listitem").map((i) => i.textContent)).toEqual(["Ana López · Cobrado (Efectivo)"]);
    await user.click(screen.getByRole("button", { name: "Más acciones de Ana López" }));
    const items = within(await screen.findByRole("menu")).getAllByRole("menuitem").map((i) => i.textContent);
    expect(items).toContain("Corregir cobro de Ana López");
    expect(items.some((t) => /Traspasar|Poner pareja|Cambiar pareja/.test(t ?? ""))).toBe(false);
  });

  it("una pareja de la rueda con una sola sin cobrar: se cobra a la que falta, por su nombre", () => {
    show({ role: "OWNER", kind: "rueda", status: "CONFIRMED", paid: "titular", price: 15 });

    expect(screen.getByRole("button", { name: "Cobrar a Bea Ruiz" })).toBeEnabled();
    const cobro = screen.getByRole("list", { name: "Cobro de Ana López y Bea Ruiz" });
    expect(within(cobro).getAllByRole("listitem").map((i) => i.textContent)).toEqual([
      "Ana López · Cobrado (Efectivo)",
      "Bea Ruiz · Sin cobrar",
    ]);
  });
});
