/**
 * Las inscripciones de la ficha del torneo (R3 E0, sacadas de la página): la
 * lista agrupada por pareja, filtros y página, el recuento, la selección y los
 * cambios de estado con el aviso de «Cambiar el estado igualmente». Es la lógica de siempre movida
 * a un hook: estos casos fijan lo que la ficha hace con ella.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
const registrations = vi.hoisted(() => ({ list: vi.fn(), bulkStatus: vi.fn() }));
vi.mock("@/lib/services/admin", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/admin")>()),
  adminService: { registrations },
}));

import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";
import { useTournamentRegistrations, REGISTRATIONS_PAGE_SIZE } from "@/lib/use-tournament-registrations";
import type { AdminRegistration } from "@/types";

let seq = 0;
/** Una pareja Ana + Bea en la categoría `cat-1`, con nadie cobrado. */
const reg = (patch: Partial<AdminRegistration> = {}): AdminRegistration => {
  const n = ++seq;
  return {
    id: `r${n}`, tournamentId: "t1", categoryId: "cat-1", userId: `u${n}`, partnerId: `p${n}`,
    user: { name: `Titular ${n}`, email: `t${n}@x.es` }, partner: { name: `Compañera ${n}`, email: `c${n}@x.es` },
    category: { gender: "F", level: "3a", price: 40 }, status: "CONFIRMED", paid: false,
    partnerPayment: { paid: false }, createdAt: "2026-12-01T10:00:00Z", ...patch,
  };
};
const paidReg = (patch: Partial<AdminRegistration> = {}) =>
  reg({ paid: true, paymentMethod: "CASH", partnerPayment: { paid: true, paymentMethod: "CASH" }, ...patch });

function setup(enabled = true) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const rendered = renderHook(() => useTournamentRegistrations("t1", enabled), {
    wrapper: ({ children }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>,
  });
  return { ...rendered, invalidated: () => invalidate.mock.calls.map(([f]) => (f as { queryKey: readonly unknown[] }).queryKey) };
}

beforeEach(() => {
  vi.resetAllMocks();
  seq = 0;
});

describe("useTournamentRegistrations: la lista", () => {
  it("no pide las inscripciones hasta que la ficha las necesita", async () => {
    registrations.list.mockResolvedValue([reg()]);
    const { result } = setup(false);
    expect(result.current.registrations).toEqual([]);
    expect(registrations.list).not.toHaveBeenCalled();
  });

  it("una pareja con dos filas espejo cuenta una vez, y el recuento separa los estados y las sin cobrar", async () => {
    const ab = reg({ userId: "a", partnerId: "b" });
    const ba = reg({ userId: "b", partnerId: "a" });
    registrations.list.mockResolvedValue([
      ab, ba, paidReg({ status: "PENDING" }), paidReg({ status: "WAITLIST" }), reg({ status: "CANCELLED" }),
    ]);
    const { result } = setup();
    await waitFor(() => expect(result.current.pairs).toHaveLength(4));

    expect(result.current.regCounts).toEqual({ all: 4, confirmed: 1, pending: 1, waitlist: 1, unpaid: 1 });
  });

  it("filtra por estado, «Sin cobrar», categoría y nombre del titular o del compañero", async () => {
    const ana = reg({ user: { name: "Ana López", email: "a@x.es" }, categoryId: "cat-1" });
    const bea = paidReg({ partner: { name: "Bea Ruiz", email: "b@x.es" }, categoryId: "cat-2", status: "PENDING" });
    registrations.list.mockResolvedValue([ana, bea]);
    const { result } = setup();
    await waitFor(() => expect(result.current.pairs).toHaveLength(2));

    act(() => result.current.handleFilterChange("PENDING"));
    expect(result.current.filteredPairs.map((p) => p.primary.id)).toEqual([bea.id]);

    act(() => result.current.handleFilterChange("UNPAID"));
    expect(result.current.filteredPairs.map((p) => p.primary.id)).toEqual([ana.id]);

    act(() => result.current.handleFilterChange("all"));
    act(() => result.current.setRegCatFilter("cat-2"));
    expect(result.current.filteredPairs.map((p) => p.primary.id)).toEqual([bea.id]);

    act(() => result.current.setRegCatFilter("all"));
    act(() => result.current.handleSearchChange("ruiz"));
    expect(result.current.filteredPairs.map((p) => p.primary.id)).toEqual([bea.id]);
    act(() => result.current.handleSearchChange("ana"));
    expect(result.current.filteredPairs.map((p) => p.primary.id)).toEqual([ana.id]);
  });

  it("la búsqueda no mira tildes ni mayúsculas y también encuentra por la categoría como se ve y por su nivel (D2, P3-6)", async () => {
    const inigo = reg({ user: { name: "Íñigo Pons", email: "i@x.es" }, categoryId: "c-mx", category: { gender: "MX", level: "4a", price: 40 } });
    const gema = reg({ user: { name: "Gema Ruiz", email: "g@x.es" }, categoryId: "c-g", category: { gender: "G", level: "3a", price: 40 } });
    registrations.list.mockResolvedValue([inigo, gema]);
    const { result } = setup();
    await waitFor(() => expect(result.current.pairs).toHaveLength(2));
    const names = () => result.current.filteredPairs.map((p) => p.primary.user.name);

    act(() => result.current.handleSearchChange("INIGO"));
    expect(names()).toEqual(["Íñigo Pons"]);
    // La mixta ya no sale como «Fem.»: se busca por su nombre
    act(() => result.current.handleSearchChange("mixta"));
    expect(names()).toEqual(["Íñigo Pons"]);
    act(() => result.current.handleSearchChange("general"));
    expect(names()).toEqual(["Gema Ruiz"]);
    // El nivel, como se escribe («4a», sin la «ª»)
    act(() => result.current.handleSearchChange("4a"));
    expect(names()).toEqual(["Íñigo Pons"]);
    // Varias palabras, en el orden que sea
    act(() => result.current.handleSearchChange("pons mixta"));
    expect(names()).toEqual(["Íñigo Pons"]);
    act(() => result.current.handleSearchChange("gema mixta"));
    expect(names()).toEqual([]);
  });

  it("«En espera» va en el orden de la cola de cada categoría (el de subir), no en el de inscripción", async () => {
    const late = reg({ user: { name: "Inscrita antes, bajó después", email: "a@x.es" }, status: "WAITLIST", createdAt: "2026-12-01T10:00:00Z", waitlistedAt: "2026-12-05T10:00:00Z" });
    const first = reg({ user: { name: "Entró primero en la cola", email: "b@x.es" }, status: "WAITLIST", createdAt: "2026-12-03T10:00:00Z", waitlistedAt: "2026-12-03T10:00:00Z" });
    registrations.list.mockResolvedValue([late, first, reg({ status: "CONFIRMED" })]);
    const { result } = setup();
    await waitFor(() => expect(result.current.pairs).toHaveLength(3));

    // Sin el filtro, el orden de la lista
    expect(result.current.filteredPairs.map((p) => p.primary.user.name)[0]).toBe("Inscrita antes, bajó después");
    act(() => result.current.handleFilterChange("WAITLIST"));
    expect(result.current.filteredPairs.map((p) => p.primary.user.name)).toEqual(["Entró primero en la cola", "Inscrita antes, bajó después"]);
  });

  it("con `refetchInterval` vuelve a pedir las inscripciones solo; sin él, no", async () => {
    registrations.list.mockResolvedValue([reg()]);
    const polling = renderHook(() => useTournamentRegistrations("t1", true, 40), {
      wrapper: ({ children }) => (
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
      ),
    });
    await waitFor(() => expect(registrations.list.mock.calls.length).toBeGreaterThanOrEqual(3));
    polling.unmount();

    registrations.list.mockClear();
    const quiet = setup();
    await waitFor(() => expect(quiet.result.current.pairs).toHaveLength(1));
    await new Promise((r) => setTimeout(r, 200));
    expect(registrations.list).toHaveBeenCalledTimes(1);
  });

  it("pagina de 25 en 25 y cambiar el filtro o la búsqueda vuelve a la primera página y vacía la selección", async () => {
    registrations.list.mockResolvedValue(Array.from({ length: REGISTRATIONS_PAGE_SIZE + 3 }, () => reg()));
    const { result } = setup();
    await waitFor(() => expect(result.current.pairs).toHaveLength(28));

    expect(result.current.totalPages).toBe(2);
    expect(result.current.pagedPairs).toHaveLength(25);
    act(() => result.current.setRegPage(1));
    expect(result.current.pagedPairs).toHaveLength(3);

    act(() => result.current.toggleSelectAll());
    expect(result.current.selectedKeys.size).toBe(3);

    act(() => result.current.handleFilterChange("CONFIRMED"));
    expect(result.current.regPage).toBe(0);
    expect(result.current.selectedKeys.size).toBe(0);

    act(() => result.current.setRegPage(1));
    act(() => result.current.toggleSelectAll());
    act(() => result.current.handleSearchChange("titular"));
    expect(result.current.regPage).toBe(0);
    expect(result.current.selectedKeys.size).toBe(0);
  });
});

describe("useTournamentRegistrations: la selección", () => {
  it("«Elegir todas» marca la página y, con todas marcadas, las desmarca; cada pareja se marca sola", async () => {
    const rows = [reg(), reg(), reg()];
    registrations.list.mockResolvedValue(rows);
    const { result } = setup();
    await waitFor(() => expect(result.current.pairs).toHaveLength(3));

    act(() => result.current.toggleSelect(result.current.pairs[0].pairKey));
    expect(result.current.allPageSelected).toBe(false);
    act(() => result.current.toggleSelectAll());
    expect(result.current.allPageSelected).toBe(true);
    expect(result.current.selectedKeys.size).toBe(3);
    act(() => result.current.toggleSelectAll());
    expect(result.current.selectedKeys.size).toBe(0);
  });

  it("el cambio en bloque junta las filas de las parejas elegidas y pide confirmación; sin elegidas no hace nada", async () => {
    const ab = reg({ userId: "a", partnerId: "b" });
    const ba = reg({ userId: "b", partnerId: "a" });
    const other = reg();
    registrations.list.mockResolvedValue([ab, ba, other]);
    const { result } = setup();
    await waitFor(() => expect(result.current.pairs).toHaveLength(2));

    act(() => result.current.handleBulkAction("CONFIRMED"));
    expect(result.current.confirmBulk).toBeNull();

    act(() => result.current.toggleSelect(result.current.pairs[0].pairKey));
    act(() => result.current.handleBulkAction("CONFIRMED"));
    expect(result.current.confirmBulk).toEqual({ ids: [ab.id, ba.id], status: "CONFIRMED", count: 1 });
    expect(registrations.bulkStatus).not.toHaveBeenCalled();
  });
});

describe("useTournamentRegistrations: cambiar el estado", () => {
  it("cancelar una pareja pregunta antes y no llama al back", async () => {
    const r = reg({ user: { name: "Ana López", email: "a@x.es" } });
    registrations.list.mockResolvedValue([r]);
    const { result } = setup();
    await waitFor(() => expect(result.current.pairs).toHaveLength(1));

    act(() => result.current.handlePairStatus(result.current.pairs[0], "CANCELLED"));

    expect(result.current.confirmCancel).toEqual({ ids: [r.id], name: "Ana López" });
    expect(registrations.bulkStatus).not.toHaveBeenCalled();
  });

  it("confirmar una pareja marca sus filas como en curso, avisa y recarga las inscripciones y el torneo", async () => {
    const r = reg({ status: "PENDING" });
    registrations.list.mockResolvedValue([r]);
    registrations.bulkStatus.mockResolvedValue({ count: 1 });
    const { result, invalidated } = setup();
    await waitFor(() => expect(result.current.pairs).toHaveLength(1));

    act(() => result.current.handlePairStatus(result.current.pairs[0], "CONFIRMED"));
    expect(result.current.updatingIds).toEqual(new Set([r.id]));

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("1 inscripción(es) actualizadas"));
    expect(registrations.bulkStatus).toHaveBeenCalledWith([r.id], "CONFIRMED", undefined);
    expect(result.current.updatingIds.size).toBe(0);
    expect(invalidated()).toContainEqual(["registrations", "t1"]);
    expect(invalidated()).toContainEqual(["tournament", "t1"]);
  });

  it("categoría llena (CATEGORY_FULL): no es un error, ofrece «Cambiar el estado igualmente» con el mensaje del back y la misma petición", async () => {
    const r = reg({ status: "WAITLIST" });
    registrations.list.mockResolvedValue([r]);
    registrations.bulkStatus.mockRejectedValue(new ApiError("La categoría está llena", 409, "CATEGORY_FULL"));
    const { result } = setup();
    await waitFor(() => expect(result.current.pairs).toHaveLength(1));

    act(() => result.current.handlePairStatus(result.current.pairs[0], "CONFIRMED"));

    await waitFor(() => expect(result.current.forcePrompt).toEqual({
      ids: [r.id], status: "CONFIRMED", message: "La categoría está llena",
    }));
    expect(toast.error).not.toHaveBeenCalled();
    expect(result.current.updatingIds.size).toBe(0);
  });

  it("cualquier otro error se enseña tal cual y no abre «Cambiar el estado igualmente»", async () => {
    registrations.list.mockResolvedValue([reg()]);
    registrations.bulkStatus.mockRejectedValue(new ApiError("Transición no válida", 409, "REGISTRATION_INVALID_TRANSITION"));
    const { result } = setup();
    await waitFor(() => expect(result.current.pairs).toHaveLength(1));

    act(() => result.current.handlePairStatus(result.current.pairs[0], "PENDING"));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Transición no válida"));
    expect(result.current.forcePrompt).toBeNull();
  });

  it("cancelar con el sorteo hecho avisa de los partidos que quedan sin jugar", async () => {
    const r = reg();
    registrations.list.mockResolvedValue([r]);
    registrations.bulkStatus.mockResolvedValue({
      count: 1, leftMatches: [{ matchId: "m1", categoryId: "cat-1", phase: "QF", label: "Cuartos: Ana / Bea vs por definir" }],
    });
    const { result } = setup();
    await waitFor(() => expect(result.current.pairs).toHaveLength(1));

    act(() => result.current.bulkStatus.mutate({ ids: [r.id], status: "CANCELLED" }));

    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(
      expect.stringContaining("Cuartos: Ana / Bea vs por definir"), { duration: 20_000 },
    ));
  });
});
