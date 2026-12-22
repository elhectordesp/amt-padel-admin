"use client";

import { useRef } from "react";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { AlertTriangle, X } from "lucide-react";
import { FocusOnOpen } from "@/components/ui/modal";
import { useUiPortal } from "@/components/ui/ui-portal";

interface Props {
  open:        boolean;
  title:       string;
  description: string;
  confirmLabel?: string;
  /** Texto del botón que cierra sin hacer nada (por defecto, «Volver»). */
  cancelLabel?: string;
  danger?:     boolean;
  onClose:     () => void;
  onConfirm:   () => void;
  loading?:    boolean;
  /** Mantiene el botón de confirmar apagado (p. ej. hasta que se teclee la palabra de seguridad). */
  confirmDisabled?: boolean;
  /**
   * Un aviso que solo informa: sin botón de confirmar, `cancelLabel` (p. ej.
   * «Entendido») es el único y cierra.
   */
  hideConfirm?: boolean;
  /**
   * Al abrir, el foco va al botón que cierra sin hacer nada (la opción segura):
   * para las confirmaciones que mueven dinero. Con `danger` ya va ahí siempre.
   */
  focusCancel?: boolean;
  /** Lo que va a pasar, cada punto con su importe o su persona. */
  consequences?: string[];
  /** Termina con «No se puede deshacer.»: para lo que no tiene vuelta atrás (va con `danger`). */
  irreversible?: boolean;
  /** Contenido extra entre la descripción y los botones (p. ej. un campo de motivo). */
  children?:   React.ReactNode;
}

const FIELD_SELECTOR =
  'input:not([type="hidden"]):not(:disabled), select:not(:disabled), textarea:not(:disabled)';

/** Lo de los dos botones del pie: alto de control, a la derecha y sin estirarse. */
const FOOTER_BUTTON = "h-(--control-h) flex-none rounded-lg px-3 text-sm font-semibold transition-colors";
const PRIMARY_BUTTON =
  "bg-primary text-primary-foreground hover:bg-primary-hover";

/**
 * Confirmación con consecuencia (spec §4.15), sobre `@base-ui/react/alert-dialog`:
 * foco atrapado y fondo inerte, pulsar fuera no la cierra, Escape, «Volver» y
 * la X sí (salvo mientras trabaja: van apagados) y el foco vuelve a lo que la abrió.
 *
 * Foco al abrir: en «Volver» con `danger` o `focusCancel` (Intro no confirma);
 * si no, en el primer campo que lleve dentro o, si no hay, en la acción principal.
 *
 * Es un `alertdialog` (el rol que le da base-ui): pide una respuesta antes de seguir.
 */
export function ConfirmModal({
  open, title, description, confirmLabel = "Confirmar", cancelLabel,
  danger = false, onClose, onConfirm, loading, confirmDisabled, hideConfirm = false, focusCancel = false,
  consequences, irreversible = false, children,
}: Props) {
  const { mark, container, openerRef } = useUiPortal(open);
  const bodyRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const exitLabel = cancelLabel ?? "Volver";
  // Pasa a `md` con algo dentro o una lista larga
  const wide = !!children || (consequences?.length ?? 0) > 2;

  return (
    <>
      {mark}
      <AlertDialog.Root
        open={open}
        onOpenChange={(next) => {
          if (!next && !loading) onClose();
        }}
      >
        <AlertDialog.Portal container={container}>
          {/* forceRender: base-ui no pinta el fondo de un diálogo anidado (dentro de un SchoolDialog) sin él */}
          <AlertDialog.Backdrop forceRender className="fixed inset-0 z-50 bg-backdrop" />
          <AlertDialog.Viewport className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <AlertDialog.Popup
              aria-modal="true"
              initialFocus={false}
              finalFocus={() => {
                const opener = openerRef.current;
                return opener?.isConnected ? opener : true;
              }}
              className={`relative w-full ${wide ? "max-w-md" : "max-w-sm"} bg-surface border border-border rounded-xl shadow-e3 p-5 space-y-4 outline-none`}
            >
              <div className="flex items-center justify-between">
                <div className={`p-2.5 rounded-full border ${danger ? "bg-destructive/10 border-destructive/20" : "bg-primary/10 border-primary/30"}`}>
                  <AlertTriangle size={18} className={danger ? "text-destructive" : "text-primary"} />
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  disabled={loading}
                  aria-label="Cerrar"
                  className="-mr-2 inline-flex size-11 items-center justify-center rounded-lg text-foreground hover:bg-muted disabled:opacity-40"
                >
                  <X className="size-5" />
                </button>
              </div>
              <div ref={bodyRef} className="space-y-4">
                <div>
                  <AlertDialog.Title className="font-heading text-lg font-semibold text-foreground">{title}</AlertDialog.Title>
                  <AlertDialog.Description className="text-sm text-muted-foreground mt-1">{description}</AlertDialog.Description>
                </div>
                {consequences && consequences.length > 0 && (
                  <ul className="list-disc space-y-1 pl-5 text-sm text-foreground">
                    {consequences.map((c, i) => <li key={`${i}-${c}`}>{c}</li>)}
                  </ul>
                )}
                {children}
                {irreversible && <p className="text-sm font-semibold text-foreground">No se puede deshacer.</p>}
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  ref={cancelRef}
                  type="button"
                  onClick={onClose}
                  disabled={loading}
                  className={hideConfirm
                    ? `${FOOTER_BUTTON} ${PRIMARY_BUTTON} disabled:opacity-40`
                    : `${FOOTER_BUTTON} border border-control bg-surface font-medium text-foreground hover:bg-surface-muted disabled:opacity-40`}
                >
                  {exitLabel}
                </button>
                {!hideConfirm && (
                  <button
                    ref={confirmRef}
                    type="button"
                    onClick={onConfirm}
                    disabled={loading || confirmDisabled}
                    className={`${FOOTER_BUTTON} disabled:opacity-60 ${
                      danger ? "bg-destructive text-white hover:bg-danger-hover" : PRIMARY_BUTTON
                    }`}
                  >
                    {loading ? "..." : confirmLabel}
                  </button>
                )}
              </div>
              <FocusOnOpen
                pick={() => {
                  if (danger || focusCancel || hideConfirm) return cancelRef.current;
                  const field = bodyRef.current?.querySelector<HTMLElement>(FIELD_SELECTOR);
                  if (field) return field;
                  const confirm = confirmRef.current;
                  return confirm && !confirm.disabled ? confirm : cancelRef.current;
                }}
              />
            </AlertDialog.Popup>
          </AlertDialog.Viewport>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </>
  );
}
