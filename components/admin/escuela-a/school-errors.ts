/**
 * Lo que se le dice al gestor cuando el back rechaza una acción de la escuela
 * (R4 E1). El back responde `{ code, message }` en castellano (axios lo deja en
 * `err.response.data`); aquí solo se traducen los códigos cuyo texto del back suena
 * a consigna técnica o que la pantalla sabe decir mejor (regla de traducción del
 * `CLAUDE.md` del back, §5). El resto, el mensaje del back tal cual.
 */
const MESSAGES: Record<string, string> = {
  SCHOOL_SESSION_NOT_STARTED: "Aún no es el día de la clase: podrás pasar lista ese día.",
  SCHOOL_SESSION_CANCELLED: "La clase está cancelada: no se pasa lista.",
};

/** Sin mensaje ni código que traducir (un fallo de red sin respuesta, p. ej.): se dice que no se hizo. */
const UNKNOWN = "No se ha podido completar la acción. Inténtalo de nuevo.";

interface ApiError {
  isAxiosError?: boolean;
  response?: { data?: { code?: unknown; message?: unknown } };
}

/** El `code` que mandó el back, si lo hay. */
function backCode(err: unknown): string | null {
  const code = (err as ApiError | null)?.response?.data?.code;
  return typeof code === "string" ? code : null;
}

export function schoolErrorText(err: unknown): string {
  const code = backCode(err);
  if (code && code in MESSAGES) return MESSAGES[code];
  const message = (err as ApiError | null)?.response?.data?.message;
  // La validación del back manda a veces una lista de mensajes
  if (Array.isArray(message) && message.length > 0 && message.every((m) => typeof m === "string")) return message.join(". ");
  if (typeof message === "string" && message) return message;
  // Un fallo de axios sin mensaje del back («Request failed with status code 500»): no es para el gestor
  if ((err as ApiError | null)?.isAxiosError) return UNKNOWN;
  // Lo que lanza la propia pantalla antes de llamar al back («Elige la clase a la que falta»)
  return err instanceof Error && err.message ? err.message : UNKNOWN;
}

/** ¿Es un 409 que dice «esta clase ya no admite lista» (día futuro o cancelada)? La hoja se recarga. */
export function isSessionClosedConflict(err: unknown): boolean {
  const code = backCode(err);
  return code === "SCHOOL_SESSION_NOT_STARTED" || code === "SCHOOL_SESSION_CANCELLED";
}
