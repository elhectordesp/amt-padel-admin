/**
 * Lo que choca con las pistas de una rueda (el `details` del 409
 * COURT_BLOCK_HAS_CONFLICTS): se reconoce solo ese error y se ordena por hora,
 * con la pista por su nombre, la hora en la zona del club, el cliente si viene
 * y el enlace al calendario de ese día.
 */
import { describe, it, expect } from "vitest";
import { ApiError } from "../../../lib/api";
import { calendarDayLink, franjaClashRows, franjaClashesOf, type FranjaClashes } from "../../../lib/utils/rueda-franja-clashes";

const DETAILS: FranjaClashes = {
  bookings: [{ id: "b1", shortCode: "AB12", courtId: "c1", startsAt: "2026-12-04T17:30:00.000Z", endsAt: "2026-12-04T19:00:00.000Z" }],
  blocks:   [{ id: "k1", courtId: "c2", label: "Mantenimiento", startsAt: "2026-12-04T17:00:00.000Z", endsAt: "2026-12-04T18:00:00.000Z" }],
  matches:  [{ id: "m1", courtId: "c1", label: "Open · Ronda 2", startsAt: "2026-12-04T18:00:00.000Z", endsAt: "2026-12-04T19:00:00.000Z", tournamentId: "t9" }],
};
const conflict = (details: unknown) => new ApiError("Pistas ocupadas", 409, "COURT_BLOCK_HAS_CONFLICTS", details);
const NAMES: Record<string, string> = { c1: "Central", c2: "Lateral" };
const rowsOf = (clashes: FranjaClashes, timeZone = "Europe/Madrid") =>
  franjaClashRows(clashes, { courtName: (id) => NAMES[id] ?? "Pista", timeZone });

describe("franjaClashesOf", () => {
  it("el 409 de franja ocupada con su lista, tal cual", () => {
    expect(franjaClashesOf(conflict(DETAILS))).toEqual(DETAILS);
  });

  it("lo que no viene en `details` es una lista vacía", () => {
    expect(franjaClashesOf(conflict({ bookings: DETAILS.bookings }))).toEqual({ bookings: DETAILS.bookings, blocks: [], matches: [] });
  });

  it("otro error, otro código o sin lista: null (el mensaje basta)", () => {
    expect(franjaClashesOf(new Error("x"))).toBeNull();
    expect(franjaClashesOf(new ApiError("x", 409, "RUEDA_ALREADY_STARTED", DETAILS))).toBeNull();
    expect(franjaClashesOf(new ApiError("x", 409, "COURT_BLOCK_HAS_CONFLICTS"))).toBeNull();
    expect(franjaClashesOf(conflict(null))).toBeNull();
    expect(franjaClashesOf(conflict("texto"))).toBeNull();
    expect(franjaClashesOf(conflict({ bookings: [], blocks: [], matches: [] }))).toBeNull();
    expect(franjaClashesOf(conflict({ bookings: "no", blocks: {}, matches: null }))).toBeNull();
    expect(franjaClashesOf(null)).toBeNull();
  });
});

describe("franjaClashRows", () => {
  it("por hora; cada fila con su pista por nombre, su hora en la zona del club y su título", () => {
    expect(rowsOf(DETAILS).map(({ kind, title, court, time }) => ({ kind, title, court, time }))).toEqual([
      { kind: "block",   title: "Mantenimiento",  court: "Lateral", time: "18:00–19:00" },
      { kind: "booking", title: "Reserva AB12",   court: "Central", time: "18:30–20:00" },
      { kind: "match",   title: "Open · Ronda 2", court: "Central", time: "19:00–20:00" },
    ]);
  });

  it("a la misma hora, por pista", () => {
    const same = "2026-12-04T17:00:00.000Z";
    const rows = rowsOf({
      bookings: [{ id: "b1", shortCode: "ZZ99", courtId: "c2", startsAt: same, endsAt: "2026-12-04T18:00:00.000Z" }],
      blocks:   [],
      matches:  [{ id: "m1", label: "Liga", courtId: "c1", startsAt: same, endsAt: "2026-12-04T18:00:00.000Z", tournamentId: null }],
    });
    expect(rows.map((r) => r.court)).toEqual(["Central", "Lateral"]);
  });

  it("el día sale en la zona del club: a las 00:30 de Madrid ya es el día siguiente, y en Canarias no", () => {
    const late: FranjaClashes = {
      bookings: [{ id: "b1", shortCode: "AB12", courtId: "c1", startsAt: "2026-12-04T23:30:00.000Z", endsAt: "2026-12-05T00:30:00.000Z" }],
      blocks: [], matches: [],
    };
    const [madrid] = rowsOf(late, "Europe/Madrid");
    expect(madrid.time).toBe("00:30–01:30");
    expect(madrid.calendarHref).toBe("/mi-club/reservas/calendario?fecha=2026-12-05");
    expect(madrid.dayLabel).toMatch(/sáb.*5.*dic/);
    const [canarias] = rowsOf(late, "Atlantic/Canary");
    expect(canarias.time).toBe("23:30–00:30");
    expect(canarias.calendarHref).toBe("/mi-club/reservas/calendario?fecha=2026-12-04");
  });

  it("el cliente solo sale si viene (y sin espacios de más)", () => {
    const withCustomer = { ...DETAILS.bookings[0], customerName: "  Ana López " };
    expect(rowsOf({ ...DETAILS, bookings: [withCustomer] }).find((r) => r.kind === "booking")?.customer).toBe("Ana López");
    expect(rowsOf(DETAILS).find((r) => r.kind === "booking")?.customer).toBeNull();
    expect(rowsOf({ ...DETAILS, bookings: [{ ...DETAILS.bookings[0], customerName: "  " }] }).find((r) => r.kind === "booking")?.customer).toBeNull();
  });

  it("una pista que no se conoce sale como «Pista», no vacía", () => {
    const [row] = rowsOf({ bookings: [{ ...DETAILS.bookings[0], courtId: "otra" }], blocks: [], matches: [] });
    expect(row.court).toBe("Pista");
  });
});

describe("calendarDayLink", () => {
  it("lleva al calendario de reservas en ese día", () => {
    expect(calendarDayLink("2026-12-04")).toBe("/mi-club/reservas/calendario?fecha=2026-12-04");
  });
});
