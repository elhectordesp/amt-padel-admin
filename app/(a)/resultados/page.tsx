import { ResultadosPage } from "@/components/admin/resultados-a/resultados-page";

/**
 * /resultados en A (T2, R5 E3): los partidos de un torneo o de una liga para meter
 * y corregir resultados. La comparten AMT y los roles de un club que escriben
 * «results»; no tiene gemela en `ui-a/` porque la vieja de `(admin)` se borra.
 */
export default function ResultadosRoutePage() {
  return <ResultadosPage />;
}
