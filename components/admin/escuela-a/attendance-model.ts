import type { PersonNameData } from "@/components/ui/person-name";
import { formatCount } from "@/lib/format";
import type { NavLink } from "@/lib/nav-config";
import { canTakeAttendance } from "@/lib/utils/school";
import { safeRedirectPath } from "@/lib/utils/safe-redirect";
import type {
  AttendanceEntryPayload,
  SchoolAttendanceStatus,
  SchoolAttendanceStudent,
  SchoolSession,
  SchoolVoucherWarning,
} from "@/types/school";

/*
 * Pasar lista en A (R4 E1): lo que no es pantalla. Todos «Presente» por defecto:
 * el gestor solo toca a los ausentes y guarda la lista entera de una vez (un solo
 * lote `entries[]`, como espera el back: `PUT sessions/:id/attendance`).
 */

/** Cómo está la clase para pasar lista: el mismo criterio que el back (`canTakeAttendance`). */
export type SheetState = "open" | "cancelled" | "future";

export function sheetState(session: Pick<SchoolSession, "status" | "startsAt">, now: Date, timeZone: string): SheetState {
  if (session.status === "CANCELLED") return "cancelled";
  return canTakeAttendance(session, now, timeZone) ? "open" : "future";
}

/** Lo que el gestor ha cambiado y aún no ha guardado, por cliente. */
export type AttendanceEdits = Record<string, SchoolAttendanceStatus>;

/**
 * Con qué empieza un alumno en pantalla: lo ya apuntado o, si nadie le ha pasado
 * lista, «Presente». Quien avisó de que faltaba ya viene apuntado como
 * «Justificada» (con su aviso): no se le cambia por defecto, o perdería la
 * recuperación que ganó.
 */
export function baseStatus(student: Pick<SchoolAttendanceStudent, "status">): SchoolAttendanceStatus {
  return student.status ?? "PRESENT";
}

/** Lo que se ve de un alumno: lo que ha cambiado el gestor o, si no, con lo que empezó. */
export function shownStatus(
  student: Pick<SchoolAttendanceStudent, "clubCustomerId" | "status">,
  edits: AttendanceEdits,
): SchoolAttendanceStatus {
  return edits[student.clubCustomerId] ?? baseStatus(student);
}

/** Cambia a un alumno. Volver a lo de antes no es un cambio: se quita de lo pendiente. */
export function applyEdit(
  edits: AttendanceEdits,
  student: Pick<SchoolAttendanceStudent, "clubCustomerId" | "status">,
  next: SchoolAttendanceStatus,
): AttendanceEdits {
  const rest = { ...edits };
  delete rest[student.clubCustomerId];
  return next === baseStatus(student) ? rest : { ...rest, [student.clubCustomerId]: next };
}

/** Los alumnos a los que nadie ha pasado lista aún: se guardan con su «Presente» por defecto. */
export function unsavedCount(students: readonly Pick<SchoolAttendanceStudent, "status">[]): number {
  return students.filter((s) => s.status === null).length;
}

/** El lote que se manda al guardar: todos los alumnos de la lista, cada uno con lo que se ve. */
export function attendanceEntries(
  students: readonly Pick<SchoolAttendanceStudent, "clubCustomerId" | "status">[],
  edits: AttendanceEdits,
): AttendanceEntryPayload[] {
  return students.map((s) => ({ clubCustomerId: s.clubCustomerId, status: shownStatus(s, edits) }));
}

/** «1 ausente», «2 ausentes». */
export function absentText(count: number): string {
  return formatCount(count, "ausente", "ausentes");
}

/**
 * El resumen del pie y de la cabecera: «5 presentes · 1 ausente · 1 justificada».
 * Con la lista aún sin pasar (otro día), también cuántos quedan sin apuntar.
 */
export function attendanceSummary(
  students: readonly Pick<SchoolAttendanceStudent, "clubCustomerId" | "status">[],
  edits: AttendanceEdits,
  open: boolean,
): string {
  const shown = students.map((s) => (open ? shownStatus(s, edits) : s.status));
  const count = (status: SchoolAttendanceStatus | null) => shown.filter((s) => s === status).length;
  const parts = [formatCount(count("PRESENT"), "presente", "presentes")];
  const absent = count("ABSENT");
  if (absent > 0) parts.push(absentText(absent));
  const excused = count("EXCUSED");
  if (excused > 0) parts.push(formatCount(excused, "justificada", "justificadas"));
  const pending = count(null);
  if (pending > 0) parts.push(`${pending} sin apuntar`);
  return parts.join(" · ");
}

/** Por qué no se descontó la clase del bono de un alumno que paga con bono. */
export function voucherWarningText(w: SchoolVoucherWarning): string {
  const who = w.name ?? "El alumno";
  return w.reason === "NO_VOUCHER"
    ? `${who}: sin bono. Queda como presente, pero no se ha descontado ninguna clase.`
    : `${who}: bono agotado. Queda como presente, pero no se ha descontado ninguna clase.`;
}

/**
 * De un alumno de la lista, lo que `PersonName` pinta junto a su nombre: «Sin
 * app» y «Menor» (con la edad que ya manda el back) y «Socio». Sin el dato (un
 * back anterior), no se dice nada.
 */
export function studentPerson(
  student: { name: string | null; hasApp?: boolean; isMember?: boolean; isMinor?: boolean },
): PersonNameData {
  return {
    name: student.name ?? "Sin nombre",
    hasApp: student.hasApp,
    member: student.isMember,
    minor: student.isMinor,
  };
}

/** Desde dónde se llegó a la clase, para el enlace de volver (`?volver=/dashboard`: «Pasar lista» de Hoy). */
const SOURCES: Record<string, string> = { "/dashboard": "Hoy" };

/**
 * Las migas de la clase: «Escuela › Grupo». Si se llegó desde otra pantalla del
 * panel (`?volver=`), el rastro es ese sitio: se vuelve a donde se estaba. Solo
 * rutas del propio panel (`safeRedirectPath`): una dirección ajena se ignora.
 */
export function classCrumbs(group: { id: string; name: string }, volver: string | null): NavLink[] {
  if (volver) {
    const href = safeRedirectPath(volver, "");
    if (href && href in SOURCES) return [{ label: SOURCES[href], href }];
  }
  return [
    { label: "Escuela", href: "/mi-club/escuela" },
    { label: group.name, href: `/mi-club/escuela/grupos/${group.id}` },
  ];
}
