"use client";

import { useQuery } from "@tanstack/react-query";
import { adminService } from "@/lib/services/admin";

/**
 * Si el club tiene encendido el módulo «Cuentas» (`Club.accountsEnabled`, lo
 * enciende AMT). Es la consulta del club de Mi club (`["my-club", clubId]`),
 * la misma que la zona horaria: no pide nada más. `known` es false mientras no
 * llega (o si falló): quien necesita decir «no está activado» espera a saberlo.
 */
export function useClubAccounts(clubId: string | null, enabled = true) {
  const query = useQuery({
    queryKey: ["my-club", clubId],
    queryFn:  () => adminService.clubs.findOne(clubId!),
    enabled:  enabled && !!clubId,
    // La cabecera de una pantalla de error observa esta misma consulta: si al
    // montarse la volviera a pedir, error → cargando → error no pararía. Tras un
    // fallo se vuelve a pedir con «Reintentar» (refetch) o al volver a la ventana.
    retryOnMount: false,
  });
  return {
    on:      query.data?.accountsEnabled === true,
    /** La tesorería (fase 3): la enciende AMT sobre «Cuentas». */
    treasuryOn: query.data?.treasuryEnabled === true,
    known:   query.data !== undefined,
    isError: query.isLoadingError,
    refetch: query.refetch,
  };
}

/** Solo si está encendido; mientras no se sabe, false: el panel sigue como siempre. */
export function useAccountsEnabled(clubId: string | null, enabled = true): boolean {
  return useClubAccounts(clubId, enabled).on;
}
