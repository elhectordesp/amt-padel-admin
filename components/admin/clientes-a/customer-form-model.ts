import type { ClubCustomer, UpdateClubCustomerPayload } from "@/lib/services/club-customers";

/**
 * El formulario de la ficha del cliente (R2b E8): contacto, socio, nacimiento,
 * tutor, etiquetas y notas, todo en un solo envío. Lo que sigue es la parte sin
 * pantalla: qué valores tiene, qué ha cambiado la persona, qué es válido y qué
 * se manda. Cada campo cambiado va en una única petición, y solo los cambiados:
 * lo que no se toca no se reescribe (el back anula el consentimiento del tutor
 * si se le manda un nombre o un email distintos, y rechaza el número y la fecha
 * de alta de quien no es socio).
 */

export interface CustomerFormValues {
  name: string;
  phone: string;
  email: string;
  isMember: boolean;
  memberNumber: string;
  /** AAAA-MM-DD */
  memberSince: string;
  /** AAAA-MM-DD */
  birthDate: string;
  guardianName: string;
  guardianPhone: string;
  guardianEmail: string;
  tags: string[];
  notes: string;
}

export type CustomerFormKey = keyof CustomerFormValues;

/** Lo que la persona ha tocado: solo esos campos; el resto, lo que dice el servidor. */
export type CustomerFormEdits = Partial<CustomerFormValues>;

export type CustomerFormErrors = Partial<Record<CustomerFormKey, string>>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Los valores del formulario tal como los guarda el servidor (lo que no hay, vacío). */
export function formValuesOf(c: ClubCustomer): CustomerFormValues {
  return {
    name: c.name ?? "",
    phone: c.phone ?? "",
    email: c.email ?? "",
    isMember: c.isMember,
    memberNumber: c.memberNumber ?? "",
    memberSince: c.memberSince ?? "",
    birthDate: c.birthDate ?? "",
    guardianName: c.guardianName ?? "",
    guardianPhone: c.guardianPhone ?? "",
    guardianEmail: c.guardianEmail ?? "",
    tags: c.tags,
    notes: c.notes ?? "",
  };
}

/** Lo que se ve en cada campo: lo que ha escrito la persona o, si no ha tocado nada, lo guardado. */
export function mergeValues(base: CustomerFormValues, edits: CustomerFormEdits): CustomerFormValues {
  return { ...base, ...edits };
}

/** Un campo cambia si su valor, sin espacios de los lados, no es el guardado. */
function sameValue(key: CustomerFormKey, a: CustomerFormValues, b: CustomerFormValues): boolean {
  if (key === "tags") return a.tags.length === b.tags.length && a.tags.every((tag, i) => tag === b.tags[i]);
  if (key === "isMember") return a.isMember === b.isMember;
  return (a[key] as string).trim() === (b[key] as string).trim();
}

/** Qué campos se pueden tocar según quién es y cómo está el formulario ahora. */
export interface CustomerFormScope {
  /** Con cuenta de AMT, el contacto es el de su cuenta y no se edita aquí. */
  contactEditable: boolean;
  /** La sección del tutor está a la vista (es menor, o la fecha que se está escribiendo lo dice). */
  guardianVisible: boolean;
}

/** Los campos que el formulario deja cambiar ahora: lo oculto o bloqueado no cuenta ni se manda. */
export function activeKeys(values: CustomerFormValues, scope: CustomerFormScope): CustomerFormKey[] {
  return [
    ...(scope.contactEditable ? (["name", "phone", "email"] as const) : []),
    "isMember",
    // Quien no es socio no tiene número ni fecha de alta
    ...(values.isMember ? (["memberNumber", "memberSince"] as const) : []),
    "birthDate",
    ...(scope.guardianVisible ? (["guardianName", "guardianPhone", "guardianEmail"] as const) : []),
    "tags",
    "notes",
  ];
}

/** Los campos cambiados respecto a lo guardado, en el orden del formulario. */
export function changedKeys(
  base: CustomerFormValues,
  values: CustomerFormValues,
  scope: CustomerFormScope,
): CustomerFormKey[] {
  return activeKeys(values, scope).filter((key) => !sameValue(key, base, values));
}

/**
 * Lo que no se puede guardar, por campo. `today` es el día de hoy (AAAA-MM-DD):
 * quien manda es el servidor, que cuenta «hoy» en la zona del club; esto solo
 * ahorra el viaje con lo evidente.
 */
export function validateForm(values: CustomerFormValues, keys: readonly CustomerFormKey[], today: string): CustomerFormErrors {
  const errors: CustomerFormErrors = {};
  const has = (key: CustomerFormKey) => keys.includes(key);
  if (has("name") && !values.name.trim()) errors.name = "El nombre no puede quedar vacío";
  if (has("email") && values.email.trim() && !EMAIL.test(values.email.trim())) errors.email = "El email no es válido";
  if (has("memberSince") && values.memberSince && !DAY.test(values.memberSince)) {
    errors.memberSince = "La fecha de alta no es válida";
  }
  if (has("birthDate") && values.birthDate && values.birthDate > today) {
    errors.birthDate = "La fecha de nacimiento no puede ser futura";
  }
  if (has("guardianEmail") && values.guardianEmail.trim() && !EMAIL.test(values.guardianEmail.trim())) {
    errors.guardianEmail = "El email del tutor no es válido";
  }
  return errors;
}

/**
 * El PATCH con solo lo cambiado. Vaciar un campo lo borra (`null`). Quitar a
 * alguien de socios manda solo `isMember: false` (el back vacía su número y su
 * fecha); marcarlo socio sin fecha deja que el back apunte la de hoy.
 */
export function buildPayload(values: CustomerFormValues, changed: readonly CustomerFormKey[]): UpdateClubCustomerPayload {
  const payload: UpdateClubCustomerPayload = {};
  const has = (key: CustomerFormKey) => changed.includes(key);
  const text = (value: string) => value.trim() || null;
  if (has("name")) payload.name = values.name.trim();
  if (has("phone")) payload.phone = text(values.phone);
  if (has("email")) payload.email = text(values.email);
  if (has("isMember")) payload.isMember = values.isMember;
  if (has("memberNumber")) payload.memberNumber = text(values.memberNumber);
  if (has("memberSince")) payload.memberSince = values.memberSince || null;
  if (has("birthDate")) payload.birthDate = values.birthDate || null;
  if (has("guardianName")) payload.guardianName = text(values.guardianName);
  if (has("guardianPhone")) payload.guardianPhone = text(values.guardianPhone);
  if (has("guardianEmail")) payload.guardianEmail = text(values.guardianEmail);
  if (has("tags")) payload.tags = values.tags;
  if (has("notes")) payload.notes = text(values.notes);
  return payload;
}

/**
 * Lo que queda por guardar tras un envío: se quitan los campos que se mandaron
 * y siguen valiendo lo que se mandó. Lo que la persona ha vuelto a escribir
 * mientras el servidor respondía se conserva como cambio pendiente.
 */
export function settleEdits(
  edits: CustomerFormEdits,
  sent: CustomerFormValues,
  keys: readonly CustomerFormKey[],
): CustomerFormEdits {
  const rest: CustomerFormEdits = { ...edits };
  const now = mergeValues(sent, edits);
  for (const key of keys) {
    if (sameValue(key, now, sent)) delete rest[key];
  }
  return rest;
}

/** «1 cambio sin guardar», «3 cambios sin guardar». */
export function changesText(count: number): string {
  return `${count} ${count === 1 ? "cambio" : "cambios"} sin guardar`;
}
