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
 * - `toast.undo({ message, onUndo, … })`: lo hecho, con «Deshacer» durante
 *   10 s (spec §4.13 y §5.4). Solo donde el back sabe deshacer.
 *
 * El botón de cerrar se agranda con `classNames` y con `!`: los estilos de sonner
 * van fuera de capas y ganarían a una utilidad normal.
 */
import { createElement, type ButtonHTMLAttributes, type ComponentProps } from "react";
import Link from "next/link";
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

/** Plazo para deshacer desde el aviso (spec §5.4). */
export const UNDO_SECONDS = 10;
/**
 * Dónde se deshace a mano si el aviso llega tarde o falla (R2a: una reserva),
 * qué dice «Deshacer» al terminar y qué dice el enlace: lo que `place`,
 * `doneText` y `hrefLabel` cambian en las demás pantallas (R2b: «la ficha del
 * cliente», «Venta anulada»).
 */
const UNDO_PLACE = "la reserva";
const UNDO_DONE_TEXT = "Cobro deshecho";
const UNDO_HREF_LABEL = "Abrir la reserva";
/** Pasado el plazo: el botón ya no deshace y el aviso dice dónde hacerlo. */
const undoExpiredText = (place: string) => `Ya no se puede deshacer desde aquí: hazlo desde ${place}`;
/** Si el back no dice por qué no se ha podido. */
const undoFailedText = (place: string) => `No se ha podido deshacer el cobro. Hazlo desde ${place}.`;
/** Lo que se ven «Cobro deshecho» y el aviso de plazo pasado: como los avisos de A. */
const UNDO_NOTICE_MS = 8_000;
/**
 * Pasado el plazo, se espera esto antes de cambiar el texto: si nadie ha tocado
 * el aviso, sonner ya lo ha cerrado (su reloj empieza un poco después) y no se
 * vuelve a abrir solo para decir que ya no se puede.
 */
const EXPIRED_TEXT_DELAY_MS = 1_000;
/** «Deshacer» y su enlace a la ficha: 44 px de alto con el dedo; apagado, sin la mano. */
const UNDO_ACTION_CLASS = "pointer-coarse:!h-11 pointer-coarse:!px-4 disabled:!cursor-default disabled:opacity-60";

type DataAttributes = { [key: `data-${string}`]: string };

export interface UndoToastOptions {
  /** Lo que se ha hecho: «Cobrada en efectivo: 20,00 €». */
  message: Message;
  /** Lo deshace en el back. Si falla, el aviso enseña su mensaje. */
  onUndo: () => Promise<unknown>;
  /** La ficha donde se deshace a mano: el enlace si falla. Sin ella, el aviso de error no lleva enlace. */
  href?: string;
  /** Lo que dice el enlace; sin él, «Abrir la reserva». Solo cuenta con `href`. */
  hrefLabel?: string;
  /** Dónde se deshace a mano («la ficha del cliente»); sin él, «la reserva». */
  place?: string;
  /** Lo que sale al deshacer («Venta anulada»); sin él, «Cobro deshecho». */
  doneText?: string;
  seconds?: number;
}

let undoCount = 0;

/**
 * Lo hecho, con «Deshacer». El plazo se fija al crear el aviso y no se pausa:
 * sonner sí pausa el aviso al pasar el ratón, y el aviso sobrevive al cambiar de
 * pantalla, pero pasado el plazo el botón ya no deshace y el aviso lo dice.
 * Mientras deshace, el botón se apaga y no se puede cerrar; un segundo toque no
 * vuelve a llamar a `onUndo`. Sale «Cobro deshecho» o, si falla, el error hasta
 * que se cierre, con el enlace a la ficha.
 */
function undo({
  message, onUndo, href, hrefLabel = UNDO_HREF_LABEL, place = UNDO_PLACE, doneText = UNDO_DONE_TEXT, seconds = UNDO_SECONDS,
}: UndoToastOptions) {
  const id = `undo-${++undoCount}`;
  const deadline = Date.now() + seconds * 1000;
  let state: "waiting" | "undoing" | "settled" = "waiting";
  let open = true;

  const expire = () => {
    state = "settled";
    sonnerToast(message, { id, description: undoExpiredText(place), action: undefined, duration: UNDO_NOTICE_MS });
  };

  const press = () => {
    if (state !== "waiting") return;
    if (Date.now() >= deadline) {
      expire();
      return;
    }
    state = "undoing";
    sonnerToast(message, { id, action: undoButton(true), duration: Infinity, dismissible: false });
    void onUndo().then(
      () => {
        state = "settled";
        sonnerToast.success(doneText, { id, description: undefined, action: undefined, duration: UNDO_NOTICE_MS });
      },
      (err: unknown) => {
        state = "settled";
        const linkProps: (ComponentProps<typeof Link> & DataAttributes) | null = href
          ? { href, "data-button": "", "data-action": "", className: UNDO_ACTION_CLASS }
          : null;
        error(err instanceof Error && err.message ? err.message : undoFailedText(place), {
          id,
          persist: true,
          description: undefined,
          // Sin ficha donde ir, el aviso se queda con el mensaje y sin enlace
          action: linkProps ? createElement(Link, linkProps, hrefLabel) : undefined,
        });
      },
    );
  };

  // Un botón propio, no el `action` de sonner: este se puede apagar
  function undoButton(busy: boolean) {
    const props: ButtonHTMLAttributes<HTMLButtonElement> & DataAttributes = {
      type: "button",
      "data-button": "",
      "data-action": "",
      disabled: busy,
      onClick: press,
      className: UNDO_ACTION_CLASS,
    };
    return createElement("button", props, busy ? "Deshaciendo…" : "Deshacer");
  }

  // Si sigue a la vista pasado el plazo (en pausa o en otra pestaña), lo dice
  setTimeout(() => {
    if (open && state === "waiting") expire();
  }, seconds * 1000 + EXPIRED_TEXT_DELAY_MS);

  const closed = () => {
    open = false;
  };
  return sonnerToast(message, {
    id,
    action: undoButton(false),
    duration: seconds * 1000,
    onAutoClose: closed,
    onDismiss: closed,
  });
}

type Toast = ((message: Message, data?: ExternalToast) => string | number) &
  Omit<typeof sonnerToast, "error"> & { error: typeof error; undo: typeof undo };

/** `toast` de sonner con el `error` y el `undo` del panel. */
export const toast: Toast = Object.assign(
  (message: Message, data?: ExternalToast) => sonnerToast(message, data),
  sonnerToast,
  { error, undo },
);
