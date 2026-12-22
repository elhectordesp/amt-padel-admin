/**
 * Las cifras de Hoy (spec §3.7). En el PC, tres tarjetas en fila; en el móvil
 * (<640 px), una sola tarjeta con una fila de 52 px por cifra: el rótulo a la
 * izquierda (y su pista debajo) y la cifra a la derecha. Si la cifra es un
 * enlace, la fila entera lo es, con la flecha al final.
 */
export function StatGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section
      aria-label={label}
      data-slot="stat-group"
      className="max-sm:divide-y max-sm:divide-border max-sm:rounded-lg max-sm:border max-sm:border-border max-sm:bg-card sm:grid sm:grid-cols-3 sm:gap-3"
    >
      {children}
    </section>
  );
}

/**
 * Para el `className` de cada `Stat` de un `StatGroup`: en el móvil pasa de
 * tarjeta a fila. Sus hijos son rótulo, cifra y pista; la cifra ocupa la columna
 * de la derecha en las dos líneas.
 */
export const STAT_ROW_ON_MOBILE =
  "max-sm:grid max-sm:min-h-13 max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:items-center max-sm:gap-x-3 max-sm:gap-y-0 max-sm:rounded-none max-sm:border-0 max-sm:bg-transparent max-sm:py-1.5 max-sm:[&>*:nth-child(2)]:col-start-2 max-sm:[&>*:nth-child(2)]:row-span-2 max-sm:[&>*:nth-child(2)]:row-start-1";
