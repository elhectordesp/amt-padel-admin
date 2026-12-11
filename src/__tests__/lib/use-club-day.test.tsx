/**
 * useClubDay: el día del club de «Hoy», un solo origen para los dos temas
 * (spec R1 §2.9, «Congelación»). Las mismas consultas; solo cambia el tope de
 * fecha de lo que se debe, que pide el tema A.
 *
 * Hoy es el 28/10/2026 a las 11:00 de Madrid; el club está en Madrid.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const admin = vi.hoisted(() => ({ clubs: { findOne: vi.fn() }, courts: { list: vi.fn() } }));
vi.mock("@/lib/services/admin", () => ({ adminService: admin }));
const bookings = vi.hoisted(() => ({
  operatingHours: { list: vi.fn() },
  exceptions: { list: vi.fn() },
  bookings: { listAll: vi.fn(), list: vi.fn() },
  occupations: { list: vi.fn() },
}));
vi.mock("@/lib/services/bookings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/services/bookings")>()),
  bookingsService: bookings,
}));

import { useClubDay } from "@/lib/use-club-day";

const BOOKING = {
  id: "b1", courtId: "p1", status: "CONFIRMED", matchMode: "ADMIN_MANUAL",
  startsAt: "2026-10-28T17:00:00.000Z", endsAt: "2026-10-28T18:30:00.000Z",
  clubCustomer: { name: "Sergio Mora" }, participants: [],
};

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-28T10:00:00.000Z"));
});

afterAll(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  vi.clearAllMocks();
  admin.clubs.findOne.mockResolvedValue({ id: "c1", name: "Helike Padel Club", timezone: "Europe/Madrid" });
  admin.courts.list.mockResolvedValue([{ id: "p1", name: "Pista 1", active: true }]);
  bookings.operatingHours.list.mockResolvedValue([{ dayOfWeek: 3, active: true, openTime: "09:00", closeTime: "23:00" }]);
  bookings.exceptions.list.mockResolvedValue([]);
  bookings.bookings.listAll.mockResolvedValue([BOOKING]);
  bookings.bookings.list.mockResolvedValue({ items: [], total: 3 });
  bookings.occupations.list.mockResolvedValue([]);
});

describe("useClubDay", () => {
  it("tema actual: lo que se debe, sin tope de fecha y sin esperar a saber la zona del club", async () => {
    admin.clubs.findOne.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useClubDay("c1"), { wrapper });
    await waitFor(() =>
      expect(bookings.bookings.list).toHaveBeenCalledWith({ clubId: "c1", unpaid: "true", limit: 1, offset: 0 }),
    );
    expect(Object.keys(bookings.bookings.list.mock.calls[0][0])).not.toContain("toDate");
    await waitFor(() => expect(result.current.unpaid.data?.total).toBe(3));
  });

  it("tema A (`unpaidToDate`): espera a la zona del club y pide hasta el inicio de hoy", async () => {
    let resolveClub: (club: unknown) => void = () => {};
    admin.clubs.findOne.mockReturnValue(new Promise((resolve) => { resolveClub = resolve; }));
    const { result } = renderHook(() => useClubDay("c1", { unpaidToDate: true }), { wrapper });
    await new Promise((r) => setTimeout(r, 30));
    expect(bookings.bookings.list).not.toHaveBeenCalled();

    resolveClub({ id: "c1", name: "Helike Padel Club", timezone: "Europe/Madrid" });
    await waitFor(() =>
      expect(bookings.bookings.list).toHaveBeenCalledWith({
        clubId: "c1", unpaid: "true", toDate: "2026-10-27T23:00:00.000Z", limit: 1, offset: 0,
      }),
    );
    await waitFor(() => expect(result.current.unpaid.data?.total).toBe(3));
  });

  it("el mismo día en los dos temas: reservas, ocupación y próximas", async () => {
    const actual = renderHook(() => useClubDay("c1"), { wrapper });
    const a = renderHook(() => useClubDay("c1", { unpaidToDate: true }), { wrapper });
    await waitFor(() => expect(actual.result.current.view).not.toBeNull());
    await waitFor(() => expect(a.result.current.view).not.toBeNull());

    for (const { result } of [actual, a]) {
      expect(result.current.loading).toBe(false);
      expect(result.current.failed).toBe(false);
      expect(result.current.timeZone).toBe("Europe/Madrid");
      expect(result.current.view?.count).toBe(1);
      expect(result.current.view?.occupancy.percent).toBe(11);
      expect(result.current.view?.next.map((b) => b.id)).toEqual(["b1"]);
      expect(result.current.view?.courtNames.get("p1")).toBe("Pista 1");
    }
    expect(bookings.bookings.listAll).toHaveBeenCalledWith({
      clubId: "c1", fromDate: "2026-10-27T23:00:00.000Z", toDate: "2026-10-28T22:59:59.999Z",
    });
  });

  it("si falla una consulta, `failed`; «Reintentar» vuelve a pedir solo lo que ha fallado", async () => {
    admin.courts.list.mockRejectedValueOnce(new Error("caída"));
    const { result } = renderHook(() => useClubDay("c1", { unpaidToDate: true }), { wrapper });
    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current.loading).toBe(false);

    const clubCalls = admin.clubs.findOne.mock.calls.length;
    result.current.retry();
    await waitFor(() => expect(result.current.failed).toBe(false));
    expect(admin.courts.list).toHaveBeenCalledTimes(2);
    expect(admin.clubs.findOne).toHaveBeenCalledTimes(clubCalls);
  });
});
