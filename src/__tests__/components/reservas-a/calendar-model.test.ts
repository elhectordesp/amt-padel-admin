/**
 * La URL del calendario de A (R2a, punto 14): día, franja y vista (Día · Semana)
 * viajan en la URL, y la ficha vuelve a la vista de la que vino.
 */
import { describe, it, expect } from "vitest";
import { calendarBackHref, calendarHref, viewFromParam } from "@/components/admin/reservas-a/calendar-model";

describe("viewFromParam", () => {
  it("«semana» es la semana; sin parámetro o con otro valor, el día", () => {
    expect(viewFromParam("semana")).toBe("week");
    expect(viewFromParam(null)).toBe("day");
    expect(viewFromParam("dia")).toBe("day");
    expect(viewFromParam("")).toBe("day");
  });
});

describe("calendarHref", () => {
  it("hoy, todo el día y en día: la ruta sola", () => {
    expect(calendarHref("todo", null)).toBe("/mi-club/reservas/calendario");
    expect(calendarHref("todo", null, "day")).toBe("/mi-club/reservas/calendario");
  });

  it("la semana añade `vista=semana`, sola o con el día y la franja", () => {
    expect(calendarHref("todo", null, "week")).toBe("/mi-club/reservas/calendario?vista=semana");
    expect(calendarHref("tarde", "2026-11-02", "week")).toBe("/mi-club/reservas/calendario?fecha=2026-11-02&franja=tarde&vista=semana");
  });

  it("el día y la franja, como hasta ahora", () => {
    expect(calendarHref("manana", "2026-11-02")).toBe("/mi-club/reservas/calendario?fecha=2026-11-02&franja=manana");
  });
});

describe("calendarBackHref", () => {
  it("la vuelta de la ficha lleva el día, la franja si no es todo el día y la semana si la había", () => {
    expect(calendarBackHref("2026-11-02", "todo")).toBe("/mi-club/reservas/calendario?fecha=2026-11-02");
    expect(calendarBackHref("2026-11-02", "tarde")).toBe("/mi-club/reservas/calendario?fecha=2026-11-02&franja=tarde");
    expect(calendarBackHref("2026-11-02", "todo", "week")).toBe("/mi-club/reservas/calendario?fecha=2026-11-02&vista=semana");
    expect(calendarBackHref("2026-11-02", "tarde", "week")).toBe(
      "/mi-club/reservas/calendario?fecha=2026-11-02&franja=tarde&vista=semana",
    );
  });
});
