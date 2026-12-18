"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";
import { PageContainer } from "@/components/shell/page-container";
import { ErrorState } from "@/components/admin/error-state";

/** El error de cualquier pantalla del panel, dentro del armazón (spec §4.16). */
export default function PanelError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error("[Panel Error]", error);
    // Con digest es un error del servidor: ya lo envió onRequestError
    // (instrumentation.ts) con el error real; aquí llega uno genérico.
    if (!error.digest) Sentry.captureException(error);
  }, [error]);

  return (
    <PageContainer width="narrow">
      <ErrorState
        title="Algo salió mal"
        message={error.message || "Ha ocurrido un error inesperado en esta sección."}
        onRetry={() => retry()}
      />
    </PageContainer>
  );
}
