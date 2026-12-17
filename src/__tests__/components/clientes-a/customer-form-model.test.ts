/**
 * El modelo del formulario de la ficha del cliente (R2b E8): qué campos están
 * a la vista, cuáles ha cambiado la persona, qué es válido y qué se manda. Es lo
 * que decide que el PATCH lleve solo lo tocado: el back anula el consentimiento
 * del tutor si recibe un nombre o un email distintos y rechaza el número de
 * socio de quien no lo es, así que mandar de más no es inocuo.
 */
import { describe, it, expect } from "vitest";
import {
  activeKeys,
  buildPayload,
  changedKeys,
  changesText,
  formValuesOf,
  mergeValues,
  settleEdits,
  validateForm,
  type CustomerFormValues,
} from "@/components/admin/clientes-a/customer-form-model";
import type { ClubCustomer } from "@/lib/services/club-customers";

const CUSTOMER: ClubCustomer = {
  id: "cc-1", clubId: "c1", userId: null, hasAccount: false, name: "Ana Pérez", phone: "600111222", email: null,
  isMember: true, memberNumber: "042", memberSince: "2026-01-10", notes: "Prefiere las tardes", tags: ["profe"],
  source: "MANUAL", archivedAt: null, createdAt: "2026-01-01T00:00:00.000Z",
};

const base = formValuesOf(CUSTOMER);
const WRITABLE = { contactEditable: true, guardianVisible: false };
const TODAY = "2026-12-16";

const withValues = (patch: Partial<CustomerFormValues>): CustomerFormValues => ({ ...base, ...patch });

describe("formValuesOf / mergeValues", () => {
  it("lo que no hay (null, sin enviar) es vacío, y lo que hay se copia tal cual", () => {
    expect(base).toEqual({
      name: "Ana Pérez", phone: "600111222", email: "", isMember: true, memberNumber: "042", memberSince: "2026-01-10",
      birthDate: "", guardianName: "", guardianPhone: "", guardianEmail: "", tags: ["profe"], notes: "Prefiere las tardes",
    });
    expect(formValuesOf({ ...CUSTOMER, name: null, notes: null }).name).toBe("");
  });

  it("mergeValues pone lo que la persona ha escrito encima de lo guardado, sin tocar lo demás", () => {
    expect(mergeValues(base, { name: "Otra" })).toEqual({ ...base, name: "Otra" });
    expect(mergeValues(base, {})).toEqual(base);
  });
});

describe("activeKeys: qué campos deja cambiar el formulario ahora", () => {
  it("con todo a la vista, el orden del formulario", () => {
    expect(activeKeys(base, { contactEditable: true, guardianVisible: true })).toEqual([
      "name", "phone", "email", "isMember", "memberNumber", "memberSince", "birthDate",
      "guardianName", "guardianPhone", "guardianEmail", "tags", "notes",
    ]);
  });

  it("con cuenta de AMT el contacto es el de su cuenta: no se toca ni se manda", () => {
    const keys = activeKeys(base, { contactEditable: false, guardianVisible: false });
    for (const k of ["name", "phone", "email"] as const) expect(keys).not.toContain(k);
    expect(keys).toContain("notes");
  });

  it("quien no es socio no tiene número ni fecha de alta", () => {
    const keys = activeKeys(withValues({ isMember: false }), WRITABLE);
    expect(keys).not.toContain("memberNumber");
    expect(keys).not.toContain("memberSince");
    expect(keys).toContain("isMember");
  });

  it("sin la sección del tutor a la vista, el tutor no cuenta", () => {
    const keys = activeKeys(base, WRITABLE);
    for (const k of ["guardianName", "guardianPhone", "guardianEmail"] as const) expect(keys).not.toContain(k);
  });
});

describe("changedKeys", () => {
  it("sin tocar nada no hay cambios", () => {
    expect(changedKeys(base, base, WRITABLE)).toEqual([]);
  });

  it("los espacios de los lados no son un cambio, y las mayúsculas sí", () => {
    expect(changedKeys(base, withValues({ name: "  Ana Pérez " }), WRITABLE)).toEqual([]);
    expect(changedKeys(base, withValues({ name: "ana pérez" }), WRITABLE)).toEqual(["name"]);
  });

  it("las etiquetas cambian por contenido y por orden, no por ser otra lista", () => {
    expect(changedKeys(base, withValues({ tags: ["profe"] }), WRITABLE)).toEqual([]);
    expect(changedKeys(base, withValues({ tags: ["profe", "nivel 3"] }), WRITABLE)).toEqual(["tags"]);
    const two = withValues({ tags: ["a", "b"] });
    expect(changedKeys(two, withValues({ tags: ["b", "a"] }), WRITABLE)).toEqual(["tags"]);
  });

  it("un campo oculto o bloqueado que difiere no cuenta como cambio", () => {
    const blocked = changedKeys(base, withValues({ name: "Otra", guardianName: "Marta" }), {
      contactEditable: false,
      guardianVisible: false,
    });
    expect(blocked).toEqual([]);
    expect(changedKeys(base, withValues({ guardianName: "Marta" }), { contactEditable: true, guardianVisible: true })).toEqual([
      "guardianName",
    ]);
  });

  it("al quitarlo de socios, tocar su número ya no cuenta: solo cambia «isMember»", () => {
    const next = withValues({ isMember: false, memberNumber: "999" });
    expect(changedKeys(base, next, WRITABLE)).toEqual(["isMember"]);
  });
});

describe("validateForm", () => {
  it("valores buenos: sin errores", () => {
    expect(validateForm(base, activeKeys(base, WRITABLE), TODAY)).toEqual({});
  });

  it("nombre vacío (o solo espacios)", () => {
    expect(validateForm(withValues({ name: "   " }), ["name"], TODAY)).toEqual({ name: "El nombre no puede quedar vacío" });
  });

  it("email mal escrito; vacío vale (se borra)", () => {
    expect(validateForm(withValues({ email: "ana@" }), ["email"], TODAY).email).toBe("El email no es válido");
    expect(validateForm(withValues({ email: "ana@ejemplo.com" }), ["email"], TODAY)).toEqual({});
    expect(validateForm(withValues({ email: "" }), ["email"], TODAY)).toEqual({});
  });

  it("fecha de alta con formato raro", () => {
    expect(validateForm(withValues({ memberSince: "10/01/2026" }), ["memberSince"], TODAY).memberSince).toBe(
      "La fecha de alta no es válida",
    );
    expect(validateForm(withValues({ memberSince: "" }), ["memberSince"], TODAY)).toEqual({});
  });

  it("nacimiento futuro: hoy sí, mañana no", () => {
    expect(validateForm(withValues({ birthDate: TODAY }), ["birthDate"], TODAY)).toEqual({});
    expect(validateForm(withValues({ birthDate: "2026-12-17" }), ["birthDate"], TODAY).birthDate).toBe(
      "La fecha de nacimiento no puede ser futura",
    );
  });

  it("email del tutor mal escrito", () => {
    expect(validateForm(withValues({ guardianEmail: "marta@" }), ["guardianEmail"], TODAY).guardianEmail).toBe(
      "El email del tutor no es válido",
    );
  });

  it("solo valida los campos que se mandan: uno malo que no se toca no bloquea", () => {
    expect(validateForm(withValues({ name: "", email: "x@" }), ["notes"], TODAY)).toEqual({});
  });
});

describe("buildPayload: solo lo cambiado", () => {
  it("manda los campos cambiados y nada más", () => {
    const values = withValues({ name: " Ana María ", notes: "Mejor por la mañana" });
    expect(buildPayload(values, ["name", "notes"])).toEqual({ name: "Ana María", notes: "Mejor por la mañana" });
    expect(buildPayload(values, [])).toEqual({});
  });

  it("vaciar un campo lo borra (null), también si solo hay espacios", () => {
    const values = withValues({ phone: "", email: " ", memberNumber: "", memberSince: "", birthDate: "", notes: " ", tags: [] });
    expect(buildPayload(values, ["phone", "email", "memberNumber", "memberSince", "birthDate", "notes", "tags"])).toEqual({
      phone: null, email: null, memberNumber: null, memberSince: null, birthDate: null, notes: null, tags: [],
    });
  });

  it("el tutor, con su nombre, su teléfono y su email", () => {
    const values = withValues({ guardianName: " Marta ", guardianPhone: "", guardianEmail: "marta@ejemplo.com" });
    expect(buildPayload(values, ["guardianName", "guardianPhone", "guardianEmail"])).toEqual({
      guardianName: "Marta", guardianPhone: null, guardianEmail: "marta@ejemplo.com",
    });
  });

  it("de socio a no socio: solo «isMember: false», aunque se hubiera tocado su número", () => {
    const values = withValues({ isMember: false, memberNumber: "999" });
    const changed = changedKeys(base, values, WRITABLE);
    expect(buildPayload(values, changed)).toEqual({ isMember: false });
  });

  it("de no socio a socio: «isMember: true» y, si se escribe, su número (sin fecha, la apunta el back)", () => {
    const from = withValues({ isMember: false, memberNumber: "", memberSince: "" });
    const values = { ...from, isMember: true, memberNumber: "007" };
    expect(buildPayload(values, changedKeys(from, values, WRITABLE))).toEqual({ isMember: true, memberNumber: "007" });
  });
});

describe("settleEdits: lo que queda por guardar tras un envío", () => {
  it("lo enviado y sin tocar después se va", () => {
    const sent = withValues({ name: "Otra", notes: "Nota" });
    expect(settleEdits({ name: "Otra", notes: "Nota" }, sent, ["name", "notes"])).toEqual({});
  });

  it("lo que se ha vuelto a escribir mientras el servidor respondía se queda", () => {
    const sent = withValues({ name: "Otra" });
    expect(settleEdits({ name: "Otra", notes: "Nueva nota" }, sent, ["name"])).toEqual({ notes: "Nueva nota" });
    // Ni siquiera el mismo campo: si se ha seguido escribiendo en él, no era lo enviado
    expect(settleEdits({ name: "Otra más" }, sent, ["name"])).toEqual({ name: "Otra más" });
  });

  it("lo que no se envió se queda aunque coincida con otra cosa", () => {
    const sent = withValues({ name: "Otra" });
    expect(settleEdits({ name: "Otra", tags: ["x"] }, sent, ["name"])).toEqual({ tags: ["x"] });
  });
});

describe("changesText", () => {
  it("singular y plural", () => {
    expect(changesText(1)).toBe("1 cambio sin guardar");
    expect(changesText(3)).toBe("3 cambios sin guardar");
  });
});
