import type { SchoolStudentMinor } from "@/types/school";

/**
 * Nombre y teléfono del tutor de un menor: es a quien avisa el entrenador (que
 * se ausenta, que se retrasa la clase...). El teléfono se puede pulsar para
 * llamar desde el móvil. Un menor sin tutor apuntado lo dice, para que se
 * rellene en su ficha de cliente.
 */
export function SchoolGuardianLine({ student }: { student: SchoolStudentMinor }) {
  const { guardianName, guardianPhone } = student;
  if (!guardianName && !guardianPhone) {
    return student.isMinor ? (
      <p className="text-xs text-amber-600 dark:text-amber-400">
        Sin tutor apuntado: añádelo en su ficha de cliente.
      </p>
    ) : null;
  }
  return (
    <p className="text-xs text-muted-foreground">
      Tutor: {guardianName ?? "sin nombre"}
      {guardianPhone && (
        <>
          {" · "}
          <a href={`tel:${guardianPhone.replace(/\s+/g, "")}`} className="underline-offset-2 hover:underline">
            {guardianPhone}
          </a>
        </>
      )}
    </p>
  );
}
