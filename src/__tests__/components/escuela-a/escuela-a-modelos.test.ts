/**
 * Lo que no es pantalla de la Escuela en A (R4 E1): las pestañas y su `?tab=`, el
 * modelo de pasar lista (todos «Presente» por defecto, cambios sin guardar, el lote
 * que se manda), las migas de la clase y lo que se le dice al gestor ante un fallo
 * del back.
 */
import { describe, it, expect } from "vitest";
import {
  absentText,
  applyEdit,
  attendanceEntries,
  attendanceSummary,
  baseStatus,
  classCrumbs,
  sheetState,
  shownStatus,
  studentPerson,
  unsavedCount,
  voucherWarningText,
} from "@/components/admin/escuela-a/attendance-model";
import { escuelaTabItems, escuelaTabs, parseEscuelaTab } from "@/components/admin/escuela-a/escuela-tabs";
import { isSessionClosedConflict, schoolErrorText } from "@/components/admin/escuela-a/school-errors";

const TZ = "Europe/Madrid";
// Miércoles 18/11/2026, 11:00 en Madrid
const NOW = new Date("2026-11-18T10:00:00.000Z");

const student = (id: string, status: "PRESENT" | "ABSENT" | "EXCUSED" | null = null) => ({ clubCustomerId: id, status });

describe("pestañas de la Escuela", () => {
  it("el gestor tiene las seis, en orden; quien solo lee, tres", () => {
    expect(escuelaTabs(true)).toEqual(["grupos", "bandeja", "clases-privadas", "cuotas", "recuperaciones", "entrenadores"]);
    expect(escuelaTabs(false)).toEqual(["grupos", "bandeja", "clases-privadas"]);
  });

  it("las claves de ?tab= son las que enlazan los avisos de E2 (cuotas y clases privadas)", () => {
    expect(parseEscuelaTab("cuotas", true)).toBe("cuotas");
    expect(parseEscuelaTab("clases-privadas", true)).toBe("clases-privadas");
    expect(parseEscuelaTab("clases-privadas", false)).toBe("clases-privadas");
  });

  it("una clave que no existe, vacía o de otro rol cae a Grupos", () => {
    expect(parseEscuelaTab(null, true)).toBe("grupos");
    expect(parseEscuelaTab("", true)).toBe("grupos");
    expect(parseEscuelaTab("inventada", true)).toBe("grupos");
    expect(parseEscuelaTab("cuotas", false)).toBe("grupos");
    expect(parseEscuelaTab("entrenadores", false)).toBe("grupos");
  });

  it("el contador de solicitudes solo sale en la Bandeja y si hay pendientes", () => {
    const withCount = escuelaTabItems(true, 3);
    expect(withCount.find((t) => t.value === "bandeja")).toMatchObject({ label: "Bandeja", count: 3 });
    expect(withCount.filter((t) => "count" in t)).toHaveLength(1);
    expect(escuelaTabItems(true, 0).some((t) => "count" in t)).toBe(false);
    expect(escuelaTabItems(false, 2).map((t) => t.label)).toEqual(["Grupos", "Bandeja", "Clases privadas"]);
  });
});

describe("pasar lista: el modelo", () => {
  it("la clase está abierta de hoy en adelante hacia atrás, cerrada si es de otro día futuro o cancelada", () => {
    expect(sheetState({ status: "SCHEDULED", startsAt: "2026-11-18T17:00:00.000Z" }, NOW, TZ)).toBe("open");
    expect(sheetState({ status: "SCHEDULED", startsAt: "2026-11-11T17:00:00.000Z" }, NOW, TZ)).toBe("open");
    expect(sheetState({ status: "SCHEDULED", startsAt: "2026-11-19T17:00:00.000Z" }, NOW, TZ)).toBe("future");
    expect(sheetState({ status: "CANCELLED", startsAt: "2026-11-11T17:00:00.000Z" }, NOW, TZ)).toBe("cancelled");
    // Cancelada gana a «aún no es el día»
    expect(sheetState({ status: "CANCELLED", startsAt: "2026-12-11T17:00:00.000Z" }, NOW, TZ)).toBe("cancelled");
  });

  it("la zona del club manda: a las 23:30 de Madrid ya es mañana para quien mira desde UTC", () => {
    // 18/11 23:30 en Madrid = 22:30Z: el mismo día en el club
    expect(sheetState({ status: "SCHEDULED", startsAt: "2026-11-18T22:30:00.000Z" }, NOW, TZ)).toBe("open");
    // 19/11 00:30 en Madrid = 23:30Z del 18: ya es otro día en el club
    expect(sheetState({ status: "SCHEDULED", startsAt: "2026-11-18T23:30:00.000Z" }, NOW, TZ)).toBe("future");
  });

  it("sin lista pasada empiezan todos «Presente»; quien ya tiene estado (un aviso de ausencia) lo conserva", () => {
    expect(baseStatus({ status: null })).toBe("PRESENT");
    expect(baseStatus({ status: "EXCUSED" })).toBe("EXCUSED");
    expect(shownStatus(student("a"), {})).toBe("PRESENT");
    expect(shownStatus(student("a", "EXCUSED"), {})).toBe("EXCUSED");
    expect(shownStatus(student("a"), { a: "ABSENT" })).toBe("ABSENT");
  });

  it("un cambio es lo que se aparta de lo de antes: volver a lo de antes lo quita de lo pendiente", () => {
    const a = student("a");
    let edits = applyEdit({}, a, "ABSENT");
    expect(edits).toEqual({ a: "ABSENT" });
    edits = applyEdit(edits, a, "EXCUSED");
    expect(edits).toEqual({ a: "EXCUSED" });
    expect(applyEdit(edits, a, "PRESENT")).toEqual({});
    // El que ya venía «Justificada» no cambia si se queda como estaba
    expect(applyEdit({}, student("b", "EXCUSED"), "EXCUSED")).toEqual({});
    expect(applyEdit({}, student("b", "EXCUSED"), "PRESENT")).toEqual({ b: "PRESENT" });
    // No muta lo que recibe
    const before = { a: "ABSENT" as const };
    applyEdit(before, student("a"), "PRESENT");
    expect(before).toEqual({ a: "ABSENT" });
  });

  it("los sin pasar lista son los de estado nulo", () => {
    expect(unsavedCount([student("a"), student("b", "PRESENT"), student("c")])).toBe(2);
    expect(unsavedCount([])).toBe(0);
  });

  it("el lote lleva a todos los alumnos, cada uno con lo que se ve, en el orden de la lista", () => {
    expect(attendanceEntries([student("a"), student("b", "EXCUSED"), student("c", "PRESENT")], { a: "ABSENT", c: "ABSENT" })).toEqual([
      { clubCustomerId: "a", status: "ABSENT" },
      { clubCustomerId: "b", status: "EXCUSED" },
      { clubCustomerId: "c", status: "ABSENT" },
    ]);
    expect(attendanceEntries([], {})).toEqual([]);
  });

  it("el contador de ausentes", () => {
    expect(absentText(1)).toBe("1 ausente");
    expect(absentText(2)).toBe("2 ausentes");
  });

  it("el resumen: presentes siempre; ausentes, justificadas y sin apuntar solo si las hay", () => {
    const list = [student("a"), student("b"), student("c", "EXCUSED"), student("d")];
    expect(attendanceSummary(list, {}, true)).toBe("3 presentes · 1 justificada");
    expect(attendanceSummary(list, { a: "ABSENT", b: "ABSENT" }, true)).toBe("1 presente · 2 ausentes · 1 justificada");
    expect(attendanceSummary([student("a")], {}, true)).toBe("1 presente");
  });

  it("con la lista cerrada (otro día) se cuenta lo guardado y lo que queda sin apuntar, sin presuponer presentes", () => {
    const list = [student("a", "PRESENT"), student("b"), student("c")];
    expect(attendanceSummary(list, { b: "ABSENT" }, false)).toBe("1 presente · 2 sin apuntar");
  });

  it("el aviso del bono dice quién y por qué no se descontó la clase", () => {
    expect(voucherWarningText({ clubCustomerId: "a", name: "Ana", reason: "NO_VOUCHER" } as never)).toBe(
      "Ana: sin bono. Queda como presente, pero no se ha descontado ninguna clase.",
    );
    expect(voucherWarningText({ clubCustomerId: "a", name: null, reason: "EXHAUSTED" } as never)).toBe(
      "El alumno: bono agotado. Queda como presente, pero no se ha descontado ninguna clase.",
    );
  });

  it("de cada alumno sale lo que PersonName pinta; sin el dato (un back anterior), nada", () => {
    expect(studentPerson({ name: "Ana", hasApp: false, isMember: true, isMinor: true })).toEqual({
      name: "Ana", hasApp: false, member: true, minor: true,
    });
    expect(studentPerson({ name: null })).toEqual({ name: "Sin nombre", hasApp: undefined, member: undefined, minor: undefined });
  });
});

describe("migas de la clase", () => {
  const group = { id: "g1", name: "Iniciación" };

  it("por defecto, Escuela › el grupo", () => {
    expect(classCrumbs(group, null)).toEqual([
      { label: "Escuela", href: "/mi-club/escuela" },
      { label: "Iniciación", href: "/mi-club/escuela/grupos/g1" },
    ]);
  });

  it("desde Hoy (?volver=/dashboard) se vuelve a Hoy", () => {
    expect(classCrumbs(group, "/dashboard")).toEqual([{ label: "Hoy", href: "/dashboard" }]);
  });

  it("una dirección ajena, o una ruta del panel que no es un origen conocido, se ignora", () => {
    const normal = classCrumbs(group, null);
    expect(classCrumbs(group, "https://malo.example/dashboard")).toEqual(normal);
    expect(classCrumbs(group, "//malo.example/dashboard")).toEqual(normal);
    expect(classCrumbs(group, "/mi-club/cuentas")).toEqual(normal);
    expect(classCrumbs(group, "")).toEqual(normal);
  });
});

describe("errores del back", () => {
  const api = (data: Record<string, unknown>) => ({ isAxiosError: true, response: { data } });

  it("traduce los dos 409 de la lista y los reconoce como «la clase ya no admite lista»", () => {
    const notStarted = api({ code: "SCHOOL_SESSION_NOT_STARTED", message: "Session not started" });
    const cancelled = api({ code: "SCHOOL_SESSION_CANCELLED", message: "Session cancelled" });
    expect(schoolErrorText(notStarted)).toBe("Aún no es el día de la clase: podrás pasar lista ese día.");
    expect(schoolErrorText(cancelled)).toBe("La clase está cancelada: no se pasa lista.");
    expect(isSessionClosedConflict(notStarted)).toBe(true);
    expect(isSessionClosedConflict(cancelled)).toBe(true);
    expect(isSessionClosedConflict(api({ code: "OTRO", message: "x" }))).toBe(false);
    expect(isSessionClosedConflict(new Error("x"))).toBe(false);
    expect(isSessionClosedConflict(null)).toBe(false);
  });

  it("el resto, el mensaje del back tal cual, también si manda una lista", () => {
    expect(schoolErrorText(api({ code: "SCHOOL_GROUP_FULL", message: "El grupo está completo" }))).toBe("El grupo está completo");
    expect(schoolErrorText(api({ message: ["name no puede estar vacío", "level es muy largo"] }))).toBe(
      "name no puede estar vacío. level es muy largo",
    );
  });

  it("un fallo de axios sin mensaje del back no enseña «Request failed with status code 500»", () => {
    const err = Object.assign(new Error("Request failed with status code 500"), { isAxiosError: true, response: { data: {} } });
    expect(schoolErrorText(err)).toBe("No se ha podido completar la acción. Inténtalo de nuevo.");
    expect(schoolErrorText(Object.assign(new Error("Network Error"), { isAxiosError: true }))).toBe(
      "No se ha podido completar la acción. Inténtalo de nuevo.",
    );
  });

  it("lo que lanza la propia pantalla se dice tal cual; lo desconocido, que no se hizo", () => {
    expect(schoolErrorText(new Error("Elige la clase a la que falta"))).toBe("Elige la clase a la que falta");
    expect(schoolErrorText(undefined)).toBe("No se ha podido completar la acción. Inténtalo de nuevo.");
    expect(schoolErrorText("algo")).toBe("No se ha podido completar la acción. Inténtalo de nuevo.");
  });
});
