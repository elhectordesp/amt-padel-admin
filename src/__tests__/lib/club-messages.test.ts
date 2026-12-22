/**
 * Los filtros de un mensaje del club: lo que manda el formulario al back
 * (`buildSegment`, solo los filtros que filtran) y lo que dice el historial de un
 * envío (`describeSegment`). Se movieron de la pantalla a `lib` sin cambiarlos.
 */
import { describe, it, expect } from "vitest";
import { buildSegment, describeSegment } from "@/lib/utils/club-messages";

const NONE = { members: false, tags: [], levels: [], inactiveDays: null };

describe("buildSegment", () => {
  it("sin filtros, un segmento vacío: a todos los clientes", () => {
    expect(buildSegment(NONE)).toEqual({});
  });

  it("solo manda los filtros que filtran", () => {
    expect(buildSegment({ members: true, tags: ["vip"], levels: ["3a", "iniciacion"], inactiveDays: 30 })).toEqual({
      members: true,
      tags: ["vip"],
      levels: ["3a", "iniciacion"],
      inactiveDays: 30,
    });
    expect(buildSegment({ ...NONE, tags: ["vip"] })).toEqual({ tags: ["vip"] });
    expect(buildSegment({ ...NONE, members: true })).toEqual({ members: true });
  });

  it("sin días (null) o a cero no hay filtro de inactividad", () => {
    expect(buildSegment({ ...NONE, inactiveDays: null })).toEqual({});
    expect(buildSegment({ ...NONE, inactiveDays: 0 })).toEqual({});
  });
});

describe("describeSegment", () => {
  it("sin filtros, «todos los clientes»", () => {
    expect(describeSegment({})).toBe("todos los clientes");
  });

  it("los filtros, en una línea y en el orden del formulario", () => {
    expect(describeSegment({ members: true, tags: ["vip", "profe"], levels: ["3a", "iniciacion"], inactiveDays: 30 })).toBe(
      "socios · etiqueta vip o profe · nivel 3ª o Iniciación · sin reservar en 30 días",
    );
  });

  it("un día va en singular", () => {
    expect(describeSegment({ inactiveDays: 1 })).toBe("sin reservar en 1 día");
  });

  it("un nivel que ya no existe se enseña tal cual, y las listas vacías no cuentan", () => {
    expect(describeSegment({ levels: ["7a"], tags: [] })).toBe("nivel 7a");
  });
});
