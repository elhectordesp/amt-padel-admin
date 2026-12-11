"use client";

import { AlertTriangle, RefreshCw } from "lucide-react";

interface ErrorStateProps {
  title?:   string;
  message?: string;
  onRetry?: () => void;
}

/**
 * Lo que no ha podido cargar, con «Reintentar» (spec §4.16). Las clases sin
 * prefijo son las de siempre; lo que lleva `ui-a:` es el estilo del tema A.
 */
export function ErrorState({
  title   = "No se han podido cargar los datos",
  message = "Comprueba la conexión y vuelve a intentarlo.",
  onRetry,
}: ErrorStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-6 text-center gap-4 ui-a:py-12 ui-a:gap-3">
      <div className="p-4 rounded-full bg-destructive/10 border border-destructive/20 ui-a:p-3 ui-a:border-0 ui-a:bg-danger-soft">
        <AlertTriangle size={28} className="text-destructive ui-a:size-6" />
      </div>
      <div>
        <p className="text-sm font-semibold text-foreground ui-a:text-base">{title}</p>
        <p className="text-xs text-muted-foreground mt-1 max-w-xs ui-a:text-sm ui-a:max-w-sm">{message}</p>
      </div>
      {onRetry && (
        <button
          onClick={onRetry}
          className="flex items-center gap-2 px-4 py-2 rounded-md border border-border text-sm text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors ui-a:h-(--control-h-sm) ui-a:py-0 ui-a:px-3 ui-a:rounded-lg ui-a:border-control ui-a:bg-surface ui-a:text-foreground ui-a:font-medium ui-a:hover:bg-surface-muted"
        >
          <RefreshCw size={13} className="ui-a:size-4" />
          Reintentar
        </button>
      )}
    </div>
  );
}
