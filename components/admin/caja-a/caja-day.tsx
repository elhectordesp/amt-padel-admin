"use client";

import { useQuery } from "@tanstack/react-query";
import { ErrorState } from "@/components/admin/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { cashQK, cashService } from "@/lib/services/cash";
import { CajaBizum } from "./caja-bizum";
import { CajaClosure } from "./caja-closure";
import { CajaKpis } from "./caja-kpis";
import { CajaMovements } from "./caja-movements";
import { CajaShop } from "./caja-shop";

/**
 * La caja de un día. La comparten la vista del día y «Imprimir». Al cambiar de
 * día no se queda con las cifras del anterior mientras llegan las nuevas: bajo
 * la fecha nueva no puede verse el dinero de otro día.
 */
export function useCashDay(clubId: string, date: string) {
  return useQuery({
    queryKey: cashQK.day(clubId, date),
    queryFn: () => cashService.day(clubId, date),
  });
}

/**
 * «Caja del día»: el cierre del día, lo cobrado por método, el Bizum por
 * receptor, cada movimiento y la tienda del día.
 */
export function CajaDay({ clubId, date, today, timeZone }: { clubId: string; date: string; today: string; timeZone: string }) {
  const query = useCashDay(clubId, date);
  const cash = query.data;

  return (
    <div className="space-y-5">
      <CajaClosure clubId={clubId} date={date} timeZone={timeZone} />
      {query.isError && !cash ? (
        <ErrorState title="No se pudo cargar la caja" onRetry={() => void query.refetch()} />
      ) : !cash ? (
        <Skeleton variant="table" rows={4} />
      ) : (
        <>
          <CajaKpis cash={cash} />
          <CajaBizum cash={cash} />
          <CajaMovements cash={cash} today={today} />
          <CajaShop clubId={clubId} date={date} />
        </>
      )}
    </div>
  );
}
