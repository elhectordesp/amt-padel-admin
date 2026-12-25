"use client";

import { useMemo, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import type { MenuItem } from "@/components/ui/menu";
import { Segmented } from "@/components/ui/segmented";
import { Table } from "@/components/ui/table";
import { CancelRegistrationDialog } from "@/components/admin/inscripciones-a/cancel-registration-dialog";
import { CorrectPaymentDialog } from "@/components/admin/inscripciones-a/correct-payment-dialog";
import { MoveCategorySheet } from "@/components/admin/inscripciones-a/move-category-sheet";
import { PayRegistrationDialog } from "@/components/admin/inscripciones-a/pay-registration-dialog";
import { RegistrationRow } from "@/components/admin/inscripciones-a/registration-row";
import { ReplacePartnerSheet } from "@/components/admin/inscripciones-a/replace-partner-sheet";
import { canSeeRegistrationPrivateData } from "@/lib/club-permissions";
import { useClubAccess } from "@/lib/use-club-access";
import { useClubTimeZone } from "@/lib/use-club-time-zone";
import type { RegFilter } from "@/lib/use-tournament-registrations";
import { cannotYet } from "@/lib/utils/booking-payment";
import { canManageRegistrations } from "@/lib/utils/registration-enroll";
import { waitlistPositions, type PairRegistration, type PaymentPlayer } from "@/lib/utils/registration-pairs";
import { tournamentTimeZone } from "@/lib/utils/time-zone";
import type { AdminRegistration, Tournament } from "@/types";

/** Lo que la tabla necesita saber del torneo, la liga o la rueda. */
export type RegistrationTournament = Pick<Tournament, "id" | "kind" | "categories" | "timezone" | "club">;

/** El número de parejas de cada filtro (los de `useTournamentRegistrations`). */
export interface RegistrationCounts {
  all: number;
  confirmed: number;
  pending: number;
  waitlist: number;
  unpaid: number;
}

/**
 * La selección de filas (para las acciones en bloque de quien monta la tabla); solo se ofrece a quien gestiona.
 * `canSelect` deja elegir solo algunas filas (la rueda: los sueltos, que son los que se juntan); las demás
 * guardan el hueco de la casilla. Sin `onToggleAll` no sale «Elegir todas».
 */
export interface RegistrationSelection {
  keys: ReadonlySet<string>;
  onToggle: (pairKey: string) => void;
  onToggleAll?: () => void;
  allSelected?: boolean;
  canSelect?: (pair: PairRegistration) => boolean;
}

/**
 * La lista de inscripciones de A (R3 E2, contrato §E2): `Table` con tarjeta en
 * el móvil, los filtros (Todas · Confirmadas · Por confirmar · En espera · Sin
 * cobrar, cada uno con su número), «Elegir todas» con su estado y, en cada fila,
 * una acción principal y «⋯» (`RegistrationRow`).
 *
 * Es de las pantallas que la montan (la ficha del torneo, la lista global de
 * inscripciones y la rueda con `perPlayer`): recibe las parejas ya filtradas y
 * paginadas y los números, y se ocupa de todo lo que se hace con una inscripción
 * salvo el cambio de estado, que sigue en el hook de la lista (E0, con su aviso
 * de «forzar» cuando la categoría está llena):
 *
 * - **Cobrar** (`PayRegistrationDialog`), **corregir el cobro**
 *   (`CorrectPaymentDialog`), **cambiar o poner pareja** (`ReplacePartnerSheet`),
 *   **cambiar categoría** (`MoveCategorySheet`) y **cancelar con el aviso a
 *   elección** (`CancelRegistrationDialog`) son diálogos de la propia tabla.
 * - **Confirmar, mover a espera y reactivar** llaman a `onStatusChange` (en la
 *   ficha, `handlePairStatus` del hook de E0); `busyIds` apaga la fila mientras tanto.
 * - **Disponibilidad** llama a `onAvailability(registrationId)`.
 * - **Cancelar** que el back rechaza avisa a `onCancelError` (además de decirlo en su diálogo).
 *
 * Lo que se ofrece depende del rol (`registrationRowPlan`): Recepción cobra y
 * corrige el cobro pero no ve las acciones de gestión ni las casillas; Resultados
 * solo mira y, como el back no le manda los cobros (`canSeeRegistrationPrivateData`),
 * tampoco ve la columna Cobro ni el filtro «Sin cobrar». `extraItems(pair)` añade
 * entradas a «⋯» (la rueda: «Separar»).
 * `locked` (una rueda empezada): las inscripciones ya no cambian, solo se cobra.
 */
export function RegistrationTable({
  tournament,
  pairs,
  queuePairs,
  filter,
  onFilterChange,
  counts,
  selection,
  busyIds,
  perPlayer = tournament.kind === "RUEDA",
  locked = false,
  href,
  onStatusChange,
  onAvailability,
  onCancelError,
  extraItems,
}: {
  tournament: RegistrationTournament;
  /** Las parejas que se ven (ya filtradas y paginadas). */
  pairs: readonly PairRegistration[];
  /** Todas las parejas del torneo, para el puesto en la cola de espera; sin ellas, las que se ven. */
  queuePairs?: readonly PairRegistration[];
  filter: RegFilter;
  onFilterChange: (filter: RegFilter) => void;
  counts: RegistrationCounts;
  selection?: RegistrationSelection;
  /** Las inscripciones que están cambiando de estado. */
  busyIds?: ReadonlySet<string>;
  /** Cobrar por jugador (una rueda): un suelto se cobra solo y no se cambia el compañero desde aquí. */
  perPlayer?: boolean;
  /** Las inscripciones ya no cambian y solo se cobra: una rueda empezada, terminada o cancelada. */
  locked?: boolean;
  /** La ficha donde se ve el cobro, para el aviso de fin. */
  href: string;
  onStatusChange: (pair: PairRegistration, status: "CONFIRMED" | "WAITLIST") => void;
  onAvailability: (registrationId: string) => void;
  /** El back ha rechazado una cancelación desde la tabla (la rueda recarga su vista con un 409). */
  onCancelError?: (err: Error) => void;
  extraItems?: (pair: PairRegistration) => readonly MenuItem[];
}) {
  const access = useClubAccess();
  const { can: canNow, known } = access;
  // Hasta saber los roles (el primer pintado) no se ofrece nada: tampoco corregir un cobro de otro día, que es de quien lleva las cuentas
  const can = known ? canNow : cannotYet;
  // Sin ver los cobros (Resultados) el back no los manda: ni columna Cobro ni filtro «Sin cobrar»
  const showPayment = canSeeRegistrationPrivateData(access);
  const manage = canManageRegistrations(can) && !locked;
  const selectable = !!selection && manage;
  const timeZone = tournamentTimeZone(tournament);
  const clubId = tournament.club?.id ?? null;
  // «Hoy» para corregir un cobro es el del CLUB (como lo cuenta su caja), no el del torneo, que puede tener otra zona
  const { timeZone: clubTimeZone } = useClubTimeZone(clubId);
  const clock = { timeZone: clubTimeZone, now: new Date() };
  const positions = useMemo(() => waitlistPositions([...(queuePairs ?? pairs)]), [queuePairs, pairs]);

  const [paying, setPaying] = useState<AdminRegistration | null>(null);
  const [correcting, setCorrecting] = useState<{ reg: AdminRegistration; player: PaymentPlayer } | null>(null);
  const [replacing, setReplacing] = useState<AdminRegistration | null>(null);
  const [moving, setMoving] = useState<PairRegistration | null>(null);
  const [cancelling, setCancelling] = useState<PairRegistration | null>(null);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented<RegFilter>
          label="Filtrar inscripciones"
          value={filter}
          onValueChange={onFilterChange}
          items={[
            { value: "all", label: "Todas", count: counts.all },
            { value: "CONFIRMED", label: "Confirmadas", count: counts.confirmed },
            { value: "PENDING", label: "Por confirmar", count: counts.pending },
            { value: "WAITLIST", label: "En espera", count: counts.waitlist },
            ...(showPayment ? [{ value: "UNPAID" as const, label: "Sin cobrar", count: counts.unpaid }] : []),
          ]}
        />
        {selectable && selection.onToggleAll && pairs.length > 0 && (
          <Checkbox
            label="Elegir todas"
            checked={!!selection.allSelected}
            indeterminate={!selection.allSelected && selection.keys.size > 0}
            onCheckedChange={selection.onToggleAll}
          />
        )}
      </div>

      {pairs.length === 0 ? (
        filter === "all" ? (
          <EmptyState
            kind="first-use"
            title="No hay inscripciones"
            description={
              manage
                ? tournament.kind === "RUEDA"
                  ? "Inscribe al primer jugador con «Inscribir»."
                  : "Inscribe a la primera pareja con «Inscribir pareja»."
                : undefined
            }
          />
        ) : (
          <EmptyState
            kind="no-results"
            title="Ninguna inscripción coincide con el filtro"
            action={
              <Button variant="secondary" size="md" onClick={() => onFilterChange("all")}>
                Quitar el filtro
              </Button>
            }
          />
        )
      ) : (
        <Table label="Inscripciones">
          <Table.Head>
            {selectable && <Table.Col select>Elegir</Table.Col>}
            <Table.Col primary>Pareja</Table.Col>
            <Table.Col>Categoría</Table.Col>
            <Table.Col status>Estado</Table.Col>
            {showPayment && <Table.Col>Cobro</Table.Col>}
            <Table.Col actions>Acciones</Table.Col>
          </Table.Head>
          {pairs.map((pair) => (
            <RegistrationRow
              key={pair.pairKey}
              pair={pair}
              waitPosition={positions.get(pair.pairKey)}
              can={can}
              clock={clock}
              perPlayer={perPlayer}
              showPayment={showPayment}
              locked={locked}
              severalCategories={tournament.categories.length > 1}
              selectColumn={selectable}
              selectable={selectable && (selection?.canSelect?.(pair) ?? true)}
              selected={!!selection?.keys.has(pair.pairKey)}
              onToggle={() => selection?.onToggle(pair.pairKey)}
              busy={pair.ids.some((id) => busyIds?.has(id))}
              extraItems={extraItems?.(pair)}
              onCollect={setPaying}
              onCorrect={(reg, player) => setCorrecting({ reg, player })}
              onStatus={onStatusChange}
              onReplacePartner={setReplacing}
              onMoveCategory={setMoving}
              onAvailability={onAvailability}
              onCancel={setCancelling}
            />
          ))}
        </Table>
      )}

      {paying && (
        <PayRegistrationDialog
          key={paying.id}
          registration={paying}
          tournamentId={tournament.id}
          clubId={clubId}
          perPlayer={perPlayer}
          timeZone={timeZone}
          href={href}
          onClose={() => setPaying(null)}
        />
      )}
      {correcting && (
        <CorrectPaymentDialog
          key={`${correcting.reg.id}-${correcting.player}`}
          registration={correcting.reg}
          player={correcting.player}
          tournamentId={tournament.id}
          clubId={clubId}
          onClose={() => setCorrecting(null)}
        />
      )}
      {replacing && <ReplacePartnerSheet key={replacing.id} registration={replacing} tournament={tournament} onClose={() => setReplacing(null)} />}
      {moving && (
        <MoveCategorySheet
          key={moving.pairKey}
          pair={moving}
          categories={tournament.categories}
          tournamentId={tournament.id}
          onClose={() => setMoving(null)}
        />
      )}
      {cancelling && (
        <CancelRegistrationDialog
          key={cancelling.pairKey}
          pair={cancelling}
          tournamentId={tournament.id}
          onClose={() => setCancelling(null)}
          onError={onCancelError}
        />
      )}
    </div>
  );
}
