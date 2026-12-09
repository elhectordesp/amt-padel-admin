/**
 * Los avisos del panel (spec §4.13): la misma API que sonner, con los errores
 * más largos y con un botón de cerrar de 44 px en los dos temas.
 *
 * - `toast.error(msg)`: 10 s (se pausa al pasar el ratón o al tocarlo, como ya
 *   hace sonner) y botón de cerrar.
 * - `toast.error(msg, { persist: true })`: hasta que se cierra. Solo para los
 *   errores que piden una acción (WCAG 2.2.1); el resto, 10 s, para no tapar
 *   una franja del móvil con cada error.
 *
 * El botón de cerrar se agranda con `classNames` y con `!`: los estilos de sonner
 * van fuera de capas y ganarían a una utilidad normal.
 */
import { toast as sonnerToast, type ExternalToast } from "sonner";
import { cn } from "@/lib/utils";

export const ERROR_TOAST_DURATION_MS = 10_000;

/** El aspa, de 44 × 44 px dentro del aviso, arriba a la derecha. */
export const CLOSE_BUTTON_44_CLASS =
  "!top-0 !right-0 !left-auto !size-11 !transform-none !rounded-lg !border-0 !bg-transparent hover:!bg-foreground/10 [&>svg]:!size-4";
/** Sitio para el aspa: el texto no pasa por debajo. */
const WITH_CLOSE_BUTTON_CLASS = "!pr-12";

export type ErrorToastOptions = ExternalToast & {
  /** Hasta que se cierre: solo si el error pide hacer algo. */
  persist?: boolean;
};

type Message = Parameters<typeof sonnerToast>[0];

function error(message: Message, options: ErrorToastOptions = {}) {
  const { persist = false, classNames, ...rest } = options;
  return sonnerToast.error(message, {
    duration: persist ? Infinity : ERROR_TOAST_DURATION_MS,
    closeButton: true,
    ...rest,
    classNames: {
      ...classNames,
      toast: cn(WITH_CLOSE_BUTTON_CLASS, classNames?.toast),
      closeButton: cn(CLOSE_BUTTON_44_CLASS, classNames?.closeButton),
    },
  });
}

type Toast = ((message: Message, data?: ExternalToast) => string | number) &
  Omit<typeof sonnerToast, "error"> & { error: typeof error };

/** `toast` de sonner con el `error` del panel. */
export const toast: Toast = Object.assign(
  (message: Message, data?: ExternalToast) => sonnerToast(message, data),
  sonnerToast,
  { error },
);
