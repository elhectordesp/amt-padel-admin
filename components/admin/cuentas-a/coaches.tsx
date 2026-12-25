"use client";

/**
 * «Cuentas» → «Entrenadores» (F8-C2, en A): las horas que da cada entrenador del
 * club (clases de grupo, privadas y horas a mano), lo que se le devenga con la
 * tarifa de cada día (el gasto de entrenadores es lo devengado, no lo pagado), lo
 * que se le ha pagado y lo que se le debe. Pagar apunta un gasto; deshacer el
 * pago es borrarlo. Quien está de baja sale con «De baja» y sus horas de antes,
 * sin altas de horas desde su baja. Solo propietario y gestor.
 */

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { CoachDetailDialog, CoachHoursDialog, CoachPayDialog } from "@/components/admin/cuentas-a/coaches-dialogs";
import { CoachRates } from "@/components/admin/cuentas-a/coaches-rates";
import { MonthNav } from "@/components/admin/cuentas-a/month-nav";
import { Button, IconButton } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PersonName } from "@/components/ui/person-name";
import { RowActions } from "@/components/ui/row-actions";
import { Skeleton } from "@/components/ui/skeleton";
import { Stat } from "@/components/ui/stat";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { formatAmountCents } from "@/lib/format";
import { cashQK } from "@/lib/services/cash";
import { closureQK } from "@/lib/services/cash-closure";
import { coachesQK, coachesService, type CoachExtraHours, type CoachMonth } from "@/lib/services/coaches";
import { ledgerQK } from "@/lib/services/ledger";
import { toast } from "@/lib/toast";
import { useClubTimeZone } from "@/lib/use-club-time-zone";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import { minutesText, owedText } from "@/lib/utils/ledger";
import { currentMonth, monthLabel } from "@/lib/utils/school-billing";
import { formatDayKey, zonedDayKey } from "@/lib/utils/time-zone";

const DAY: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" };

export function Coaches({ clubId }: { clubId: string }) {
  const { timeZone, isError, refetch } = useClubTimeZone(clubId);
  if (isError) return <ErrorState onRetry={() => void refetch()} />;
  if (!timeZone) return <Skeleton variant="table" rows={4} />;
  return <CoachesView clubId={clubId} timeZone={timeZone} />;
}

function CoachesView({ clubId, timeZone }: { clubId: string; timeZone: string }) {
  const qc = useQueryClient();
  const today = zonedDayKey(new Date(), timeZone);
  const [month, setMonth] = useState(() => currentMonth(new Date(), timeZone));
  const [paying, setPaying] = useState<CoachMonth | null>(null);
  const [detail, setDetail] = useState<CoachMonth | null>(null);
  const [addingHours, setAddingHours] = useState(false);
  const [deletingHours, setDeletingHours] = useState<CoachExtraHours | null>(null);

  const overview = useQuery({
    queryKey: coachesQK.overview(clubId, month),
    queryFn: () => coachesService.overview(clubId, month),
  });
  const extra = useQuery({
    queryKey: coachesQK.extra(clubId, month),
    queryFn: () => coachesService.extraHours.list(clubId, month),
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: coachesQK.all(clubId) });
    qc.invalidateQueries({ queryKey: ledgerQK.all(clubId) });
    // Un pago en efectivo (o deshacerlo) mueve la caja y lo esperado de su cierre
    qc.invalidateQueries({ queryKey: cashQK.all(clubId) });
    qc.invalidateQueries({ queryKey: closureQK.all(clubId) });
  };
  const removeExtra = useMutation({
    mutationFn: (h: CoachExtraHours) => coachesService.extraHours.remove(clubId, h.id),
    onSuccess: () => { setDeletingHours(null); toast.success("Horas borradas"); refresh(); },
    onError: (err: unknown) => { setDeletingHours(null); toast.error(accountsErrorText(err)); },
  });

  const data = overview.data;
  const monthText = monthLabel(month).toLowerCase();
  return (
    <section aria-label="Entrenadores" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <MonthNav month={month} onChange={setMonth} />
        <Button variant="secondary" iconStart={Plus} onClick={() => setAddingHours(true)} disabled={!data || data.coaches.length === 0}>
          Añadir horas a mano
        </Button>
      </div>

      {overview.isError ? (
        <ErrorState title="No se pudieron cargar los entrenadores" onRetry={() => void overview.refetch()} />
      ) : !data ? (
        <Skeleton variant="table" rows={4} />
      ) : data.coaches.length === 0 ? (
        <EmptyState
          kind="first-use"
          title="No hay entrenadores en el equipo"
          description="Da de alta a alguien con el rol de entrenador en Equipo."
        />
      ) : (
        <>
          <div role="group" aria-label="Total del mes" className="grid gap-3 sm:grid-cols-3">
            <Stat label="Devengado" value={formatAmountCents(data.totals.accruedCents)} />
            <Stat label="Pagado" value={formatAmountCents(data.totals.paidCents)} />
            <Stat label="Debe" value={owedText(data.totals.owedCents, formatAmountCents)} />
          </div>
          <Table label={`Entrenadores de ${monthText}`}>
            <Table.Head>
              <Table.Col primary>Entrenador</Table.Col>
              <Table.Col priority={2}>Horas</Table.Col>
              <Table.Col>Devengado</Table.Col>
              <Table.Col>Pagado</Table.Col>
              <Table.Col numeric>Debe</Table.Col>
              <Table.Col actions>Acciones</Table.Col>
            </Table.Head>
            {data.coaches.map((c) => (
              <Table.Row key={c.coachStaffId}>
                <Table.Cell>
                  {/* Como `Table.Link`, pero abre el detalle: la fila entera se pulsa */}
                  <button
                    type="button"
                    aria-label={`Ver el detalle de ${c.name}`}
                    onClick={() => setDetail(c)}
                    className="text-left after:absolute after:inset-0 after:content-[''] pointer-fine:hover:underline"
                  >
                    <PersonName person={{ name: c.name, inactive: c.leftAt !== null }} />
                  </button>
                  {(c.payDue || c.missingRate) && (
                    <span className="mt-1 flex flex-wrap items-center gap-1.5">
                      {c.payDue && <StatusChip tone="warning">Toca pagar</StatusChip>}
                      {c.missingRate && <StatusChip tone="danger">Falta la tarifa</StatusChip>}
                    </span>
                  )}
                  {/* Las horas, aquí cuando su columna no cabe */}
                  <span className="mt-0.5 block text-xs text-muted-foreground lg:hidden">{hoursText(c)}</span>
                </Table.Cell>
                <Table.Cell>{hoursText(c)}</Table.Cell>
                <Table.Cell>{formatAmountCents(c.accruedCents)}</Table.Cell>
                <Table.Cell>{formatAmountCents(c.paidCents)}</Table.Cell>
                <Table.Cell>
                  {owedText(c.owedCents, formatAmountCents)}
                  {c.previousOwedCents !== 0 && (
                    <span className="block text-xs font-normal text-warning">
                      De meses anteriores: {owedText(c.previousOwedCents, formatAmountCents)}
                    </span>
                  )}
                </Table.Cell>
                <Table.Cell>
                  <RowActions
                    menuLabel={`Más acciones de ${c.name}`}
                    primary={
                      <Button variant="secondary" size="sm" aria-label={`Pagar a ${c.name}`} onClick={() => setPaying(c)}>
                        Pagar
                      </Button>
                    }
                    items={[]}
                  />
                </Table.Cell>
              </Table.Row>
            ))}
          </Table>
        </>
      )}

      {(extra.data ?? []).length > 0 && (
        <Table label={`Horas a mano de ${monthText}`} title="Horas a mano del mes">
          <Table.Head>
            <Table.Col primary>Horas</Table.Col>
            <Table.Col actions>Acciones</Table.Col>
          </Table.Head>
          {(extra.data ?? []).map((h) => (
            <Table.Row key={h.id}>
              <Table.Cell>
                <span className="block text-sm font-semibold">
                  {formatDayKey(h.date, DAY)} · {h.coachName} · {minutesText(h.minutes)}
                </span>
                {h.note && <span className="block text-xs text-muted-foreground">{h.note}</span>}
              </Table.Cell>
              <Table.Cell>
                <IconButton
                  label={`Borrar las horas de ${h.coachName} del ${h.date}`}
                  icon={Trash2}
                  size="sm"
                  onClick={() => setDeletingHours(h)}
                />
              </Table.Cell>
            </Table.Row>
          ))}
        </Table>
      )}

      <CoachRates clubId={clubId} coaches={data?.coaches ?? []} today={today} onChange={refresh} />

      {paying && (
        <CoachPayDialog clubId={clubId} month={month} coach={paying} today={today} onClose={() => setPaying(null)} onDone={refresh} />
      )}
      {detail && (
        <CoachDetailDialog clubId={clubId} month={month} coach={detail} onClose={() => setDetail(null)} onChange={refresh} />
      )}
      {addingHours && data && (
        <CoachHoursDialog
          clubId={clubId}
          coaches={data.coaches}
          month={month}
          today={today}
          timeZone={timeZone}
          onClose={() => setAddingHours(false)}
          onDone={refresh}
        />
      )}
      <ConfirmModal
        open={!!deletingHours}
        title="¿Borrar estas horas?"
        description={
          deletingHours
            ? `Se borran las ${minutesText(deletingHours.minutes)} de ${deletingHours.coachName} del ${formatDayKey(deletingHours.date, DAY)} y baja lo que se le devenga.`
            : ""
        }
        confirmLabel="Borrar horas"
        danger
        loading={removeExtra.isPending}
        onClose={() => { if (!removeExtra.isPending) setDeletingHours(null); }}
        onConfirm={() => { if (deletingHours) removeExtra.mutate(deletingHours); }}
      />
    </section>
  );
}

function hoursText(c: CoachMonth): string {
  return `Grupo ${minutesText(c.groupMinutes)} · Privadas ${minutesText(c.privateMinutes)} · A mano ${minutesText(c.extraMinutes)}`;
}
