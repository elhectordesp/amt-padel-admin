"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link2, Shuffle, Unlink, UserPlus } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { EnrollSheet } from "@/components/admin/inscripciones-a/enroll-sheet";
import { RegistrationTable } from "@/components/admin/inscripciones-a/registration-table";
import { RuedaCancelledPayments } from "@/components/admin/rueda-a/rueda-cancelled-payments";
import { RuedaRandomPairsDialog } from "@/components/admin/rueda-a/rueda-random-pairs-dialog";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { MenuItem } from "@/components/ui/menu";
import { Skeleton } from "@/components/ui/skeleton";
import { canSeeRegistrationPrivateData } from "@/lib/club-permissions";
import { useRuedaSync } from "@/lib/use-rueda-sync";
import { useClubAccess } from "@/lib/use-club-access";
import { useTournamentRegistrations } from "@/lib/use-tournament-registrations";
import { adminService, registrationsQK, ruedaViewQK } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { formatEuros, paymentTotals } from "@/lib/utils/registration-amounts";
import { canManageRegistrations } from "@/lib/utils/registration-enroll";
import { needsForce } from "@/lib/utils/registration-force";
import type { PairRegistration } from "@/lib/utils/registration-pairs";
import { cancelledCollected, cancelledWithPayment } from "@/lib/utils/rueda-cancelled";
import { ruedaFrozenNotice } from "@/lib/utils/rueda-ficha";
import { isLiveRegistration, joinedMessage, pendingJoined } from "@/lib/utils/rueda-pairing";
import type { RuedaView, Tournament } from "@/types";

interface Props {
  tournament: Tournament;
  /** La rueda: su fase dice si las inscripciones aún cambian. */
  view: RuedaView;
  /** Inscripciones señaladas (las que impiden empezar, venidas de las rondas): la lista se reduce a ellas. */
  highlight?: string[];
  /** Vuelve a la lista entera, sin las señaladas. */
  onShowAll?: () => void;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const isSolo = (p: PairRegistration) => isLiveRegistration(p.primary) && !p.primary.partnerId;
const isPaired = (p: PairRegistration) => isLiveRegistration(p.primary) && !!p.primary.partnerId;

/**
 * Las inscripciones de la rueda en A (R3 E5): `RegistrationTable` de E2 con
 * `perPlayer` (el precio es por jugador: un suelto se cobra solo y se llama
 * «Suelto») más lo propio de la rueda, que es juntar sueltos de dos en dos o al
 * azar y separar una pareja. Una rueda no cambia el compañero de una pareja
 * (borraría el pago del que sale): se separa y se junta con quien toque.
 *
 * La lista y el cambio de estado son los de la ficha de un torneo
 * (`useTournamentRegistrations`, E0). Empezada, terminada o cancelada la rueda, las inscripciones ya no cambian y
 * solo se cobra (`locked`). Lo que escribe en la rueda (juntar, separar)
 * devuelve su vista y con ella se repinta, sin volver a pedirla; si el back
 * responde con un 409, la rueda ya no es la que se ve y se vuelve a pedir.
 */
export function RuedaInscritos({ tournament, view, highlight = [], onShowAll }: Props) {
  const qc = useQueryClient();
  const id = tournament.id;
  // Las inscripciones de la rueda como las lleva la ficha de un torneo (E0): agrupadas por pareja, con el
  // filtro, la selección y el cambio de estado. Solo se piden cuando se abre esta pestaña
  const reg = useTournamentRegistrations(id, true);
  const sync = useRuedaSync(id);
  const access = useClubAccess();
  const { can } = access;
  // Resultados no recibe los cobros de los jugadores: ni totales ni canceladas con cobro
  const seePayments = canSeeRegistrationPrivateData(access);
  // Una rueda cancelada o terminada tampoco cambia sus inscripciones, aunque no hubiera empezado
  const locked = view.phase !== "REGISTRATION" || tournament.status === "CANCELLED" || tournament.status === "FINISHED";
  const frozenNotice = ruedaFrozenNotice(tournament.status, view.phase);
  const editable = canManageRegistrations(can) && !locked;

  const [enrollOpen, setEnrollOpen] = useState(false);
  const [randomOpen, setRandomOpen] = useState(false);
  const [splitting, setSplitting] = useState<PairRegistration | null>(null);

  const pairs = reg.pairs;
  const solos = pairs.filter(isSolo);
  const paired = pairs.filter(isPaired);
  const waiting = pairs.filter((p) => p.status === "WAITLIST");
  // Canceladas, pero con dinero cobrado: se siguen enseñando y su cobro cuenta en «Cobrado»
  const cancelledPaid = seePayments ? cancelledWithPayment(reg.registrations) : [];
  const category = tournament.categories[0];
  const mixed = category?.gender === "MX";

  // Solo se juntan sueltos: el elegido que deja de serlo (otro lo juntó, se canceló o pasó a la espera
  // con la lista que se vuelve a pedir) sale de lo elegido, para que ni se cuente ni se mande
  const soloKeys = new Set(solos.map((p) => p.pairKey));
  if ([...reg.selectedKeys].some((key) => !soloKeys.has(key))) {
    reg.setSelectedKeys(new Set([...reg.selectedKeys].filter((key) => soloKeys.has(key))));
  }
  const picked = solos.filter((p) => reg.selectedKeys.has(p.pairKey));

  // Lo que escribe en la rueda: su vista repinta la ficha y la lista de cobros se vuelve a pedir
  // (juntar y separar mueven el pago de un jugador de una inscripción a otra). La mutación sigue
  // «en curso» hasta tener la lista nueva: con la de antes, un clic más separaría lo que ya no existe
  const afterWrite = async (next: RuedaView) => {
    qc.setQueryData(ruedaViewQK(id), next);
    await qc.invalidateQueries({ queryKey: registrationsQK.list(id), exact: true });
  };

  const joinMut = useMutation({
    mutationFn: (pairIds: [string, string][]) => adminService.rueda.joinPairs(id, pairIds),
    onSuccess: async (next, pairIds) => {
      await afterWrite(next);
      reg.setSelectedKeys(new Set());
      setRandomOpen(false);
      // El back confirma la pareja solo si lo estaban los dos: si no, el aviso lo dice
      const pending = pendingJoined(next, pairIds);
      const message = joinedMessage(pairIds.length, pending);
      if (pending > 0) toast.warning(message);
      else toast.success(message);
    },
    // El back dice qué pareja falla («Pareja 2: …»): el mensaje, tal cual.
    // Con el diálogo abierto sale en él, junto a las parejas que hay que retocar
    onError: (err: Error) => {
      sync.failed(err);
      if (!randomOpen) toast.error(err.message || "No se pudo juntar las parejas");
    },
  });

  const splitMut = useMutation({
    mutationFn: (pair: PairRegistration) => adminService.rueda.splitPair(pair.primary.id),
    onSuccess: async (next, pair) => {
      await afterWrite(next);
      setSplitting(null);
      toast.success(
        `Pareja separada: ${pair.primary.user.name} y ${pair.primary.partner?.name ?? "su compañero"} vuelven a estar sueltos`,
      );
    },
    onError: (err: Error) => {
      sync.failed(err);
      setSplitting(null);
      toast.error(err.message || "No se pudo separar la pareja");
    },
  });

  // Confirmar, pasar a la espera y reactivar son los cambios de estado de la lista (E0), con su aviso de
  // «la categoría está llena». La lista no sabe de la rueda: con un 409 se vuelve a pedir su vista
  // (la pregunta de la categoría llena es otro 409, que no es un conflicto)
  const changeStatus = (pair: PairRegistration, status: "CONFIRMED" | "WAITLIST") => {
    reg.setUpdatingIds(new Set(pair.ids));
    reg.bulkStatus.mutate({ ids: pair.ids, status }, { onError: (err) => !needsForce(err) && sync.failed(err) });
  };

  // Juntar y separar tocan varias inscripciones: mientras tanto, ninguna fila se mueve
  const writing = joinMut.isPending || splitMut.isPending;
  const busyIds = writing ? new Set(pairs.flatMap((p) => p.ids)) : reg.updatingIds;

  const joinPicked = () => {
    if (picked.length === 2) joinMut.mutate([[picked[0].primary.id, picked[1].primary.id]]);
  };

  // La lista: sin las canceladas (las que pagaron van aparte), y, si se viene de lo que impide empezar, solo esas
  const shown = reg.filteredPairs
    .filter((p) => p.status !== "CANCELLED")
    .filter((p) => highlight.length === 0 || p.ids.some((pairId) => highlight.includes(pairId)));
  const counts = { ...reg.regCounts, all: pairs.filter((p) => p.status !== "CANCELLED").length };

  const extraItems = (pair: PairRegistration): MenuItem[] =>
    editable && isPaired(pair)
      ? [{ label: "Separar", icon: Unlink, disabled: writing, onSelect: () => setSplitting(pair) }]
      : [];

  const totals = paymentTotals(pairs, { perPlayer: true });
  const collectedCancelled = cancelledCollected(cancelledPaid);

  if (reg.loadingRegs) return <Skeleton variant="table" />;
  if (reg.isErrorRegs) {
    return <ErrorState message="No se pudieron cargar las inscripciones." onRetry={() => void reg.refetchRegs()} />;
  }

  // En una rueda cancelada están canceladas todas (la lista queda vacía): lo cobrado va arriba, que es lo que el club tiene que mirar
  const cancelledSection = cancelledPaid.length > 0 && (
    <Card title={`Canceladas con cobro (${cancelledPaid.length})`}>
      <p className="mb-3 text-sm text-muted-foreground">
        Ya no ocupan plaza, pero pagaron. La rueda no devuelve nada sola: ese dinero sigue en la caja y, si hay que devolverlo, se hace aparte.
      </p>
      <RuedaCancelledPayments registrations={cancelledPaid} tournamentId={id} clubId={tournament.club?.id ?? null} />
    </Card>
  );
  const cancelledFirst = tournament.status === "CANCELLED";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="space-y-1">
          <p className="text-sm font-medium text-foreground">
            {plural(paired.length, "pareja", "parejas")} · {plural(solos.length, "suelto", "sueltos")}
            {waiting.length > 0 && <span className="font-normal text-muted-foreground"> · {waiting.length} en espera</span>}
          </p>
          {category && (
            <p className="text-sm text-muted-foreground">
              {category.occupiedCount} de {category.totalSpots} plazas ocupadas (jugadores). Una pareja ocupa dos plazas y un suelto, una.
            </p>
          )}
          {seePayments && (
            <p
              role="group"
              aria-label="Cobros de la rueda"
              title={collectedCancelled > 0 ? "«Cobrado» incluye lo cobrado en inscripciones canceladas" : "Sin las parejas canceladas"}
              className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground"
            >
              <span>
                Cobrado <strong className="font-semibold text-success">{formatEuros(totals.collected + collectedCancelled)}</strong>
                {collectedCancelled > 0 && <> (con {formatEuros(collectedCancelled)} de canceladas)</>}
              </span>
              <span>
                Sin cobrar <strong className="font-semibold text-warning">{formatEuros(totals.pending)}</strong>
              </span>
              <span>
                Total <strong className="font-semibold text-foreground">{formatEuros(totals.total)}</strong>
              </span>
            </p>
          )}
        </div>
        {editable && (
          <Button variant="primary" size="md" iconStart={UserPlus} onClick={() => setEnrollOpen(true)}>
            Inscribir
          </Button>
        )}
      </div>

      {frozenNotice && <Banner tone="info">{frozenNotice}</Banner>}

      {highlight.length > 0 && (
        <Banner
          tone="warning"
          title="Las inscripciones que impiden empezar"
          action={
            onShowAll && (
              <Button variant="secondary" size="sm" onClick={onShowAll}>
                Ver todas
              </Button>
            )
          }
        >
          Se muestran solo las que hay que arreglar antes de empezar la rueda.
        </Banner>
      )}

      {cancelledFirst && cancelledSection}

      {editable && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="md"
            iconStart={Link2}
            disabled={picked.length !== 2 || joinMut.isPending}
            onClick={joinPicked}
          >
            Juntar{picked.length > 0 ? ` (${picked.length}/2)` : ""}
          </Button>
          <Button
            variant="secondary"
            size="md"
            iconStart={Shuffle}
            disabled={solos.length < 2 || joinMut.isPending}
            onClick={() => {
              joinMut.reset();
              setRandomOpen(true);
            }}
          >
            Emparejar al azar
          </Button>
          <p className="text-sm text-muted-foreground">
            {solos.length < 2
              ? "Hacen falta al menos dos sueltos para juntarlos."
              : "Elige dos sueltos con su casilla para juntarlos, o deja que el panel proponga las parejas al azar. No se puede empezar con sueltos."}
          </p>
        </div>
      )}

      <RegistrationTable
        tournament={tournament}
        pairs={shown}
        queuePairs={pairs}
        filter={reg.regFilter}
        onFilterChange={reg.handleFilterChange}
        counts={counts}
        selection={{ keys: reg.selectedKeys, onToggle: reg.toggleSelect, canSelect: isSolo }}
        busyIds={busyIds}
        perPlayer
        locked={locked}
        href={`/ruedas/${id}?tab=inscritos`}
        onStatusChange={changeStatus}
        // Cancelar con un 409 (la rueda ya empezó): se vuelve a pedir su vista y la tabla deja de ser editable
        onCancelError={sync.failed}
        // Una rueda no tiene jornadas: con `perPlayer` la fila no ofrece «Disponibilidad»
        onAvailability={() => undefined}
        extraItems={extraItems}
      />

      {!cancelledFirst && cancelledSection}

      {enrollOpen && editable && <EnrollSheet tournament={tournament} onClose={() => setEnrollOpen(false)} />}

      {randomOpen && (
        <RuedaRandomPairsDialog
          solos={solos.map((p) => p.primary)}
          mixed={mixed}
          saving={joinMut.isPending}
          error={joinMut.error?.message ?? null}
          onConfirm={(pairIds) => joinMut.mutate(pairIds)}
          onClose={() => setRandomOpen(false)}
        />
      )}

      <ConfirmModal
        open={!!splitting}
        title="Separar la pareja"
        description={
          splitting
            ? `${splitting.primary.user.name} y ${splitting.primary.partner?.name ?? "su compañero"} pasarán a ser dos sueltos, cada uno con su pago, y podrás juntarlos con otros.`
            : ""
        }
        confirmLabel="Separar"
        focusCancel
        loading={splitMut.isPending}
        onClose={() => setSplitting(null)}
        onConfirm={() => splitting && splitMut.mutate(splitting)}
      />

      {/* La categoría está llena o hay cola por delante: el aviso del back y repetir el cambio confirmándolo */}
      <ConfirmModal
        open={!!reg.forcePrompt}
        title="¿Confirmar igualmente?"
        description={reg.forcePrompt?.message ?? ""}
        confirmLabel="Confirmar igualmente"
        onClose={() => reg.setForcePrompt(null)}
        onConfirm={() => {
          const prompt = reg.forcePrompt;
          if (prompt) {
            reg.setUpdatingIds(new Set(prompt.ids));
            reg.bulkStatus.mutate(
              { ids: prompt.ids, status: prompt.status, force: true },
              { onError: (err) => sync.failed(err) },
            );
          }
          reg.setForcePrompt(null);
        }}
      />
    </div>
  );
}
