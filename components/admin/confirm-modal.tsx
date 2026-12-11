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
  /** Texto del botón que cierra sin hacer nada (por defecto, «Cancelar»; «Volver» en el tema A). */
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

/** Lo de los dos botones del pie en el tema A: alto de control, a la derecha y sin estirarse. */
const A_FOOTER_BUTTON =
  "ui-a:h-(--control-h) ui-a:flex-none ui-a:rounded-lg ui-a:px-3 ui-a:py-0 ui-a:font-semibold";
const PRIMARY_BUTTON =
  "bg-primary text-primary-foreground hover:bg-primary-hover";

/**
 * Confirmación con consecuencia (spec §4.15), sobre `@base-ui/react/alert-dialog`:
 * foco atrapado y fondo inerte, pulsar fuera no la cierra, Escape, «Cancelar» y
 * la X sí (salvo mientras trabaja: van apagados) y el foco vuelve a lo que la abrió.
 *
 * Foco al abrir: en «Cancelar» con `danger` o `focusCancel` (Intro no confirma);
 * si no, en el primer campo que lleve dentro o, si no hay, en la acción principal.
 *
 * Mantiene `role="dialog"`: las pantallas se buscan así en sus tests (139 tests de
 * 28 ficheros, medido el 09/12), y pasar a `alertdialog` es un cambio aparte.
 */
export function ConfirmModal({
  open, title, description, confirmLabel = "Confirmar", cancelLabel,
  danger = false, onClose, onConfirm, loading, confirmDisabled, hideConfirm = false, focusCancel = false,
  consequences, irreversible = false, children,
}: Props) {
  const { mark, container, inA, openerRef } = useUiPortal(open);
  const bodyRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const exitLabel = cancelLabel ?? (inA ? "Volver" : "Cancelar");
  // En A pasa a `md` con algo dentro o una lista larga; en el tema actual, la anchura de siempre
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
          <AlertDialog.Backdrop forceRender className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm ui-a:bg-backdrop ui-a:backdrop-blur-none" />
          <AlertDialog.Viewport className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <AlertDialog.Popup
              role="dialog"
              aria-modal="true"
              initialFocus={false}
              finalFocus={() => {
                const opener = openerRef.current;
                return opener?.isConnected ? opener : true;
              }}
              className={`relative w-full max-w-sm bg-card border border-border rounded-xl shadow-2xl p-6 space-y-4 outline-none ui-a:bg-surface ui-a:shadow-e3 ui-a:p-5 ${wide ? "ui-a:max-w-md" : ""}`}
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
                  className="p-1.5 rounded-md hover:bg-secondary text-muted-foreground disabled:opacity-40 ui-a:-mr-2 ui-a:inline-flex ui-a:size-11 ui-a:items-center ui-a:justify-center ui-a:rounded-lg ui-a:p-0 ui-a:text-foreground ui-a:hover:bg-muted"
                >
                  <X size={15} className="ui-a:size-5" />
                </button>
              </div>
              <div ref={bodyRef} className="space-y-4">
                <div>
                  <AlertDialog.Title className="font-heading text-lg text-foreground ui-a:font-semibold">{title}</AlertDialog.Title>
                  <AlertDialog.Description className="text-sm text-muted-foreground mt-1">{description}</AlertDialog.Description>
                </div>
                {consequences && consequences.length > 0 && (
                  <ul className="list-disc space-y-1 pl-5 text-sm text-foreground">
                    {consequences.map((c) => <li key={c}>{c}</li>)}
                  </ul>
                )}
                {children}
                {irreversible && <p className="text-sm font-semibold text-foreground">No se puede deshacer.</p>}
              </div>
              <div className="flex gap-3 pt-1 ui-a:justify-end ui-a:gap-2">
                <button
                  ref={cancelRef}
                  type="button"
                  onClick={onClose}
                  disabled={loading}
                  className={hideConfirm
                    ? `flex-1 py-2 rounded-md text-sm font-semibold ${PRIMARY_BUTTON} transition-colors disabled:opacity-40 ${A_FOOTER_BUTTON}`
                    : `flex-1 py-2 rounded-md border border-border text-sm text-muted-foreground hover:bg-secondary transition-colors disabled:opacity-40 ${A_FOOTER_BUTTON} ui-a:border-control ui-a:bg-surface ui-a:text-foreground ui-a:font-medium ui-a:hover:bg-surface-muted`}
                >
                  {exitLabel}
                </button>
                {!hideConfirm && (
                  <button
                    ref={confirmRef}
                    type="button"
                    onClick={onConfirm}
                    disabled={loading || confirmDisabled}
                    className={`flex-1 py-2 rounded-md text-sm font-semibold disabled:opacity-60 transition-colors ${A_FOOTER_BUTTON} ${
                      danger ? "bg-destructive text-white hover:bg-destructive/80 ui-a:hover:bg-danger-hover" : PRIMARY_BUTTON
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
