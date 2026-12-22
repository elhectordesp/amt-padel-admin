"use client";

import { AlertTriangle, RefreshCw } from "lucide-react";

interface ErrorStateProps {
  title?:   string;
  message?: string;
  onRetry?: () => void;
}

/** Lo que no ha podido cargar, con «Reintentar» (spec §4.16). */
export function ErrorState({
  title   = "No se han podido cargar los datos",
  message = "Comprueba la conexión y vuelve a intentarlo.",
  onRetry,
}: ErrorStateProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
      <div className="rounded-full bg-danger-soft p-3">
        <AlertTriangle className="size-6 text-destructive" />
      </div>
      <div>
        <p className="text-base font-semibold text-foreground">{title}</p>
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">{message}</p>
      </div>
      {onRetry && (
        <button
          onClick={onRetry}
          className="flex h-(--control-h-sm) items-center gap-2 rounded-lg border border-control bg-surface px-3 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted"
        >
          <RefreshCw className="size-4" />
          Reintentar
        </button>
      )}
    </div>
  );
}
