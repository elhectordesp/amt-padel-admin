"use client";

import { useState } from "react";
import { Download, Printer, ChevronLeft, ChevronRight } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { RegistrationTable } from "@/components/admin/inscripciones-a/registration-table";
import { RuedaCancelledPayments } from "@/components/admin/rueda-a/rueda-cancelled-payments";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { SearchInput } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/admin/error-state";
import { categoryLabel } from "@/lib/category-gender";
import { canSeeRegistrationPrivateData } from "@/lib/club-permissions";
import { useCancelRegistration } from "@/lib/use-cancel-registration";
import { useClubAccess } from "@/lib/use-club-access";
import type { useTournamentRegistrations } from "@/lib/use-tournament-registrations";
import { downloadCsv } from "@/lib/utils/csv";
import { printRegistrations } from "@/lib/utils/print";
import { formatEuros, paymentTotals } from "@/lib/utils/registration-amounts";
import { cancelConsequences } from "@/lib/utils/registration-cancel";
import { registrationStatusChip } from "@/lib/utils/registration-chips";
import { canManageRegistrations } from "@/lib/utils/registration-enroll";
import { pairsSummary, paymentCsvColumns } from "@/lib/utils/registration-pairs";
import { cancelledWithPayment } from "@/lib/utils/rueda-cancelled";
import type { Tournament } from "@/types";

/** El cambio de estado en bloque que se pide, a la espera de confirmarlo. */
const BULK_LABEL = { CONFIRMED: "Confirmada", WAITLIST: "En espera" } as const;

/**
 * La pestaña Inscripciones de la ficha (R3 E3): el resumen y los cobros del
 * torneo, la búsqueda y el filtro por categoría, y `RegistrationTable` de E2
 * con la lista de parejas ya filtrada y paginada por `useTournamentRegistrations`
 * (E0). Esta pestaña cablea lo que la tabla deja a quien la monta:
 *
 * - **Confirmar, mover a espera y reactivar** (`onStatusChange`): `handlePairStatus`
 *   del hook, con su aviso de «forzar» cuando la categoría está llena.
 * - **Acciones en bloque** de la selección (solo quien gestiona inscripciones):
 *   confirmar y mover a espera con `ConfirmModal`; cancelar, además, con la casilla
 *   «Avisar a los jugadores» y el dinero a devolver de cada jugador cobrado, como la
 *   cancelación de una sola pareja.
 * - **Exportar** a CSV e **imprimir** la lista.
 * - **Canceladas con cobro**: las parejas canceladas en las que alguien pagó, con
 *   quién, cuánto y cómo y «Corregir cobro de {nombre}» (la tarjeta de la rueda,
 *   `RuedaCancelledPayments`): el cobro no se devuelve solo y se queda en la
 *   inscripción cancelada, que se ve aquí aunque la tabla esté filtrada.
 *
 * «Inscribir pareja» está en la cabecera de la ficha, no aquí.
 */
export function TournamentRegistrationsTab({
  tournament,
  registrations: reg,
  onAvailability,
}: {
  tournament: Tournament;
  registrations: ReturnType<typeof useTournamentRegistrations>;
  onAvailability: (registrationId: string) => void;
}) {
  const access = useClubAccess();
  const { can } = access;
  const manage = canManageRegistrations(can);
  // Resultados no recibe el contacto ni el cobro de los jugadores: ni totales, ni columnas de cobro en el CSV y la hoja
  const seePrivate = canSeeRegistrationPrivateData(access);
  const league = tournament.kind === "LEAGUE";
  const [notify, setNotify] = useState(true);
  const [cancelAsk, setCancelAsk] = useState<string[] | null>(null);

  const cancel = useCancelRegistration({
    tournamentId: tournament.id,
    onDone: () => {
      setCancelAsk(null);
      reg.setSelectedKeys(new Set());
    },
  });

  const totals = paymentTotals(reg.pairs, { perPlayer: false });
  const cancelledPaid = seePrivate ? cancelledWithPayment(reg.registrations) : [];
  const selectedPairs = reg.pairs.filter((p) => reg.selectedKeys.has(p.pairKey));

  // El email es un dato del cliente: sin ver clientes, el CSV no lo lleva
  const withEmail = seePrivate && can("customers", "read");
  const exportCsv = () => {
    const rows = reg.filteredPairs.map((p) => ({
      Jugador1: p.primary.user.name,
      ...(withEmail && { "Email J1": p.primary.user.email ?? "" }),
      "Nivel J1": p.primary.user.categoryLevel ?? "",
      "SPA J1": p.primary.user.spaPoints ?? "",
      Jugador2: p.primary.partner?.name ?? "",
      ...(withEmail && { "Email J2": p.primary.partner?.email ?? "" }),
      "Nivel J2": p.primary.partner?.categoryLevel ?? "",
      "SPA J2": p.primary.partner?.spaPoints ?? "",
      Categoría: categoryLabel(p.primary.category),
      // Con el texto de A («Por confirmar»), no el código («WAITLIST») ni el de la pantalla vieja («Pendiente»)
      Estado: registrationStatusChip(p.status).label,
      ...(seePrivate && paymentCsvColumns(p.primary)),
      Fecha: p.primary.createdAt,
    }));
    downloadCsv(`inscripciones-${tournament.id}`, rows);
  };

  if (reg.loadingRegs) return <Skeleton variant="table" />;
  if (reg.isErrorRegs) {
    return <ErrorState message="No se pudieron cargar las inscripciones." onRetry={() => void reg.refetchRegs()} />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div className="space-y-1">
          {/* Las que ocupan plaza y, aparte, las que esperan y las canceladas */}
          <p className="text-sm font-medium text-foreground">{pairsSummary(reg.pairs)}</p>
          {seePrivate && (
            <p role="group" aria-label="Cobros del torneo" className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground" title="Sin las parejas canceladas">
              <span>Cobrado <strong className="font-semibold text-success">{formatEuros(totals.collected)}</strong></span>
              <span>Sin cobrar <strong className="font-semibold text-warning">{formatEuros(totals.pending)}</strong></span>
              <span>Total <strong className="font-semibold text-foreground">{formatEuros(totals.total)}</strong></span>
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="md" iconStart={Download} onClick={exportCsv} disabled={reg.filteredPairs.length === 0}>
            Exportar CSV
          </Button>
          <Button
            variant="secondary"
            size="md"
            iconStart={Printer}
            onClick={() => printRegistrations(tournament, reg.pairs, seePrivate)}
            disabled={reg.pairs.length === 0}
          >
            Imprimir lista
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-56 flex-1 sm:max-w-sm">
          <SearchInput label="Buscar pareja o jugador" placeholder="Buscar pareja o jugador" value={reg.regSearch} onValueChange={reg.handleSearchChange} />
        </div>
        {tournament.categories.length > 1 && (
          <div className="w-full sm:w-64">
            <label htmlFor="inscripciones-categoria" className="sr-only">Categoría</label>
            <Select
              id="inscripciones-categoria"
              value={reg.regCatFilter}
              onChange={(e) => {
                reg.setRegCatFilter(e.target.value);
                reg.setRegPage(0);
              }}
              options={[
                { value: "all", label: "Todas las categorías" },
                ...tournament.categories.map((c) => ({ value: c.id, label: categoryLabel(c) })),
              ]}
            />
          </div>
        )}
      </div>

      {manage && reg.selectedKeys.size > 0 && (
        <Banner
          tone="info"
          title={`${reg.selectedKeys.size} ${reg.selectedKeys.size === 1 ? "pareja elegida" : "parejas elegidas"}`}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" size="sm" loading={reg.bulkStatus.isPending} onClick={() => reg.handleBulkAction("CONFIRMED")}>
                Confirmar
              </Button>
              <Button variant="secondary" size="sm" disabled={reg.bulkStatus.isPending} onClick={() => reg.handleBulkAction("WAITLIST")}>
                Mover a espera
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={reg.bulkStatus.isPending}
                onClick={() => {
                  setNotify(true);
                  setCancelAsk(selectedPairs.flatMap((p) => p.ids));
                }}
              >
                Cancelar inscripciones
              </Button>
              <Button variant="ghost" size="sm" onClick={() => reg.setSelectedKeys(new Set())}>
                Quitar la selección
              </Button>
            </div>
          }
        />
      )}

      <RegistrationTable
        tournament={tournament}
        pairs={reg.pagedPairs}
        queuePairs={reg.pairs}
        filter={reg.regFilter}
        onFilterChange={reg.handleFilterChange}
        counts={reg.regCounts}
        selection={{
          keys: reg.selectedKeys,
          onToggle: reg.toggleSelect,
          onToggleAll: reg.toggleSelectAll,
          allSelected: reg.allPageSelected,
        }}
        busyIds={reg.updatingIds}
        href={`${league ? "/ligas" : "/torneos"}/${tournament.id}?tab=inscripciones`}
        onStatusChange={reg.handlePairStatus}
        onAvailability={onAvailability}
      />

      {reg.totalPages > 1 && (
        <nav aria-label="Páginas de inscripciones" className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
          <span>{reg.filteredPairs.length} parejas · página {reg.regPage + 1} de {reg.totalPages}</span>
          <span className="flex items-center gap-2">
            <Button variant="secondary" size="md" iconStart={ChevronLeft} disabled={reg.regPage === 0} onClick={() => reg.setRegPage((p) => p - 1)}>
              Anterior
            </Button>
            <Button variant="secondary" size="md" iconEnd={ChevronRight} disabled={reg.regPage >= reg.totalPages - 1} onClick={() => reg.setRegPage((p) => p + 1)}>
              Siguiente
            </Button>
          </span>
        </nav>
      )}

      {cancelledPaid.length > 0 && (
        <Card title={`Canceladas con cobro (${cancelledPaid.length})`}>
          <p className="mb-3 text-sm text-muted-foreground">
            Ya no ocupan plaza, pero pagaron. Cancelar no devuelve nada solo: ese dinero sigue en la caja y, si hay que devolverlo, se hace aparte.
          </p>
          <RuedaCancelledPayments registrations={cancelledPaid} tournamentId={tournament.id} clubId={tournament.club?.id ?? null} />
        </Card>
      )}

      {/* Cambio de estado en bloque (Confirmar o Mover a espera) */}
      <ConfirmModal
        open={!!reg.confirmBulk}
        title={`Cambiar el estado de ${reg.confirmBulk?.count ?? 0} ${reg.confirmBulk?.count === 1 ? "pareja" : "parejas"}`}
        description={`Las inscripciones elegidas pasan a «${BULK_LABEL[(reg.confirmBulk?.status as keyof typeof BULK_LABEL) ?? "CONFIRMED"] ?? ""}».`}
        confirmLabel="Cambiar el estado"
        loading={reg.bulkStatus.isPending}
        onClose={() => reg.setConfirmBulk(null)}
        onConfirm={() => {
          const bulk = reg.confirmBulk;
          if (bulk) reg.bulkStatus.mutate({ ids: bulk.ids, status: bulk.status });
          reg.setConfirmBulk(null);
        }}
      />

      {/* Cancelar en bloque, con el aviso a elección como al cancelar una sola */}
      <ConfirmModal
        open={!!cancelAsk}
        danger
        title={`Cancelar ${selectedPairs.length} ${selectedPairs.length === 1 ? "inscripción" : "inscripciones"}`}
        description="Las parejas elegidas salen de la lista de inscritas y dejan libres sus plazas. Podrás reactivarlas desde su fila."
        // Las que ya estaban canceladas no cambian: su cobro no es de esta cancelación
        consequences={cancelConsequences(selectedPairs.filter((p) => p.status !== "CANCELLED").map((p) => p.primary))}
        confirmLabel="Cancelar inscripciones"
        cancelLabel="Volver"
        loading={cancel.pending}
        onClose={() => {
          setCancelAsk(null);
          cancel.reset();
        }}
        onConfirm={() => cancelAsk && cancel.cancel(cancelAsk, notify)}
      >
        <Checkbox label="Avisar a los jugadores" checked={notify} onCheckedChange={setNotify} disabled={cancel.pending} />
        {cancel.error && <Banner tone="danger">{cancel.error}</Banner>}
      </ConfirmModal>

      {/* La categoría está llena: el aviso del back y repetir el cambio forzándolo */}
      <ConfirmModal
        open={!!reg.forcePrompt}
        title="La categoría está llena"
        description={reg.forcePrompt?.message ?? ""}
        confirmLabel="Cambiar el estado igualmente"
        onClose={() => reg.setForcePrompt(null)}
        onConfirm={() => {
          const prompt = reg.forcePrompt;
          if (prompt) {
            reg.setUpdatingIds(new Set(prompt.ids));
            reg.bulkStatus.mutate({ ids: prompt.ids, status: prompt.status, force: true });
          }
          reg.setForcePrompt(null);
        }}
      />
    </div>
  );
}
