"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Ban, ChevronLeft, ChevronRight, History, Pencil, RefreshCw, Undo2, UserRound, WandSparkles,
} from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { FeePaymentDialog } from "@/components/admin/escuela-a/fee-payment-dialog";
import { FeePaymentsDialog } from "@/components/admin/escuela-a/fee-payments-dialog";
import { FeeSettings } from "@/components/admin/escuela-a/fee-settings";
import { FeeEditDialog } from "@/components/admin/escuela-a/fees-edit-dialog";
import {
  FEE_FILTER_LABEL, FEE_TONE, feeChipText, feeCounts, feeMatchesFilter, feeToCollect, feeUndoPayments, feeWho,
  undoConsequences, type FeeFilter,
} from "@/components/admin/escuela-a/fees-model";
import { FeesPayAll } from "@/components/admin/escuela-a/fees-pay-all";
import { StudentFeesDialog } from "@/components/admin/escuela-a/student-fees-dialog";
import { Banner } from "@/components/ui/banner";
import { Button, IconButton } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { MenuItem } from "@/components/ui/menu";
import { PersonName } from "@/components/ui/person-name";
import { RowActions } from "@/components/ui/row-actions";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Stat } from "@/components/ui/stat";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { formatAmountCents, formatCount } from "@/lib/format";
import { schoolQK, schoolService } from "@/lib/services/school";
import { schoolBillingQK, schoolBillingService } from "@/lib/services/school-billing";
import { toast } from "@/lib/toast";
import { useClubAccess } from "@/lib/use-club-access";
import { useClubTimeZone } from "@/lib/use-club-time-zone";
import { useSchoolPayment } from "@/lib/use-school-payment";
import {
  FEE_ARCHIVED_HINT, FEE_CANCEL_REASON_LABEL, currentMonth, feeBreakdownText, feeTotals, feesWithPending, generateFeesText,
  monthLabel, shiftMonth,
} from "@/lib/utils/school-billing";
import { feeHasPayment, isFeeClosed, isPreviousMonthFee, schoolFeeActions } from "@/lib/utils/school-fee-actions";
import type { SchoolFee } from "@/types/school-billing";

/** Los 4 cortes de la tabla, en el orden en que se leen. */
const FILTERS: readonly FeeFilter[] = ["all", "due", "paid", "closed"];

/**
 * Las cuotas de la escuela en A (R4, E2): las del mes de cada grupo con cuota
 * mensual, por alumno, con lo cobrado y lo que falta («Por cobrar», no «Sin
 * cobrar»). Se generan sin duplicar (prorrateadas si el alumno entró a mitad de
 * mes, con su descuento y sin cuota para quien paga con bono o está de baja), se
 * cobran en el mostrador enteras o por partes, se miran y deshacen sus pagos, y
 * se recalculan, editan y anulan. Lo cobrado sale en la Caja y lo que falta, en
 * «Por cobrar».
 *
 * Qué ofrece cada fila lo decide `schoolFeeActions` (los dorados `school-fee-*`
 * lo fijan por rol y estado): una anulada o archivada no ofrece nada, ni al
 * propietario. `canWrite` es el permiso de escribir la escuela de quien mira:
 * sin él, la tabla se lee y no hay botones.
 *
 * Es el contenido de la pestaña «Cuotas» de la Escuela: lo monta R4 E1 con
 * `<FeesSection clubId={clubId} canWrite={can("school", "write")} />`.
 */
export function FeesSection({ clubId, canWrite }: { clubId: string; canWrite: boolean }) {
  const { timeZone, isError, refetch } = useClubTimeZone(clubId);
  if (isError) return <ErrorState onRetry={() => void refetch()} />;
  if (!timeZone) return <Skeleton variant="table" rows={5} />;
  return <FeesList clubId={clubId} timeZone={timeZone} canWrite={canWrite} />;
}

/** Quien no escribe la escuela: ninguna oferta (`schoolFeeActions` lo resuelve sin tocar el rol). */
const CANNOT = () => false;

function FeesList({ clubId, timeZone, canWrite }: { clubId: string; timeZone: string; canWrite: boolean }) {
  const { can } = useClubAccess();
  const payment = useSchoolPayment(clubId);
  // El importe y los cobros de otros días son de quien lleva las cuentas (propietario y gestor), no de recepción
  const canAdjust = can("accounts", "write");
  const now = new Date();
  const clock = { timeZone, now };

  const [month, setMonth] = useState(() => currentMonth(new Date(), timeZone));
  const [filter, setFilter] = useState<FeeFilter>("all");
  const [groupId, setGroupId] = useState("");
  const [confirmGenerate, setConfirmGenerate] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [collecting, setCollecting] = useState<SchoolFee | null>(null);
  const [studentOf, setStudentOf] = useState<SchoolFee | null>(null);
  // Las cuotas pendientes al pulsar «Cobrar todo»: la ventana cobra esas, aunque la lista se recargue con ella abierta
  const [payingAll, setPayingAll] = useState<SchoolFee[] | null>(null);
  const [viewing, setViewing] = useState<SchoolFee | null>(null);
  const [editing, setEditing] = useState<SchoolFee | null>(null);
  const [toRecalc, setToRecalc] = useState<SchoolFee | null>(null);
  const [toCancel, setToCancel] = useState<SchoolFee | null>(null);
  const [toUnpay, setToUnpay] = useState<SchoolFee | null>(null);
  const [note, setNote] = useState("");

  const filters = { month, ...(groupId ? { groupId } : {}) };
  const fees = useQuery({
    queryKey: schoolBillingQK.fees(clubId, filters),
    queryFn: () => schoolBillingService.fees.list(clubId, filters),
  });
  // Para elegir grupo: los mismos que el listado de Grupos (misma consulta)
  const groups = useQuery({
    queryKey: schoolQK.groups(clubId, false),
    queryFn: () => schoolService.groups.list(clubId, false),
  });

  const generate = useMutation({
    mutationFn: () => schoolBillingService.fees.generate(clubId, month, groupId || undefined),
    onSuccess: (result) => {
      payment.refresh();
      setWarnings(result.warnings ?? []);
      const text = generateFeesText(result);
      if (result.created === 0) toast.info(text);
      else toast.success(text);
      setConfirmGenerate(false);
    },
    onError: (err: unknown) => {
      payment.onError(err);
      setConfirmGenerate(false);
    },
  });
  const recalc = useMutation({
    mutationFn: (fee: SchoolFee) => schoolBillingService.fees.recalculate(clubId, fee.id),
    onSuccess: (fee) => {
      payment.refresh();
      toast.success(fee.status === "CANCELLED" ? "Ya no toca cuota: se ha anulado" : "Cuota recalculada");
      setToRecalc(null);
    },
    onError: (err: unknown) => {
      payment.onError(err);
      setToRecalc(null);
    },
  });
  const cancel = useMutation({
    mutationFn: (fee: SchoolFee) => schoolBillingService.fees.cancel(clubId, fee.id, note.trim() || undefined),
    onSuccess: () => {
      payment.refresh();
      toast.success("Cuota anulada");
      setToCancel(null);
      setNote("");
    },
    onError: (err: unknown) => {
      payment.onError(err);
      setToCancel(null);
    },
  });
  // Con la cuota tal como se veía al abrir la confirmación (`toUnpay`): el cobro que se quita es ése
  const unpay = useMutation({
    mutationFn: (fee: SchoolFee) => payment.unpayFee(fee),
    onSuccess: () => {
      toast.success("Cobro quitado: la cuota vuelve a estar por cobrar");
      setToUnpay(null);
    },
    onError: (err: unknown) => {
      payment.onError(err);
      setToUnpay(null);
    },
  });

  const list = fees.data ?? [];
  const visible = list.filter((f) => feeMatchesFilter(f, filter));
  const counts = feeCounts(list);
  const totals = feeTotals(list);
  const withFee = (groups.data ?? []).filter((g) => g.monthlyFeeCents !== null);
  const groupName = groupId ? (groups.data ?? []).find((g) => g.id === groupId)?.name : undefined;
  const scopeText = groupId ? "del grupo elegido" : "de los grupos con cuota mensual";
  const monthText = monthLabel(month);
  const filtered = filter !== "all" || groupId !== "";

  const actionsOf = (f: SchoolFee) => schoolFeeActions(f, canWrite ? can : CANNOT, clock);

  const rowItems = (f: SchoolFee): MenuItem[] => {
    const actions = actionsOf(f);
    const items: MenuItem[] = [];
    if (actions.collect) {
      items.push({ label: "Cobrar todo lo que debe el alumno", icon: UserRound, onSelect: () => setStudentOf(f) });
    }
    if (!actions.none && feeHasPayment(f)) {
      items.push({ label: "Ver pagos", icon: History, onSelect: () => setViewing(f) });
    }
    if (actions.undo) items.push({ label: "Quitar cobro", icon: Undo2, onSelect: () => setToUnpay(f) });
    if (actions.recalculate) items.push({ label: "Recalcular", icon: RefreshCw, onSelect: () => setToRecalc(f) });
    if (actions.edit) items.push({ label: "Editar", icon: Pencil, onSelect: () => setEditing(f) });
    if (actions.cancel) items.push({ label: "Anular", icon: Ban, danger: true, onSelect: () => setToCancel(f) });
    return items;
  };

  const clearFilters = () => {
    setFilter("all");
    setGroupId("");
  };

  return (
    <section aria-label="Cuotas" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <div role="group" aria-label="Mes" className="flex items-center gap-1">
            <IconButton label="Mes anterior" icon={ChevronLeft} variant="secondary" onClick={() => setMonth(shiftMonth(month, -1))} />
            <span aria-live="polite" className="min-w-40 text-center text-sm font-semibold">{monthText}</span>
            <IconButton label="Mes siguiente" icon={ChevronRight} variant="secondary" onClick={() => setMonth(shiftMonth(month, 1))} />
          </div>
          <Field label="Grupo" className="w-52">
            <Select
              value={groupId}
              onChange={(e) => setGroupId(e.target.value)}
              options={[{ value: "", label: "Todos los grupos" }, ...(groups.data ?? []).map((g) => ({ value: g.id, label: g.name }))]}
            />
          </Field>
        </div>
        {canWrite && (
          <div className="flex flex-wrap gap-2">
            {totals.pendingCount > 0 && (
              <Button variant="secondary" onClick={() => setPayingAll(feesWithPending(list))}>
                Cobrar todo lo pendiente ({totals.pendingCount})
              </Button>
            )}
            <Button iconStart={WandSparkles} onClick={() => setConfirmGenerate(true)} disabled={generate.isPending}>
              Generar cuotas de {monthText.toLowerCase()}
            </Button>
          </div>
        )}
      </div>

      {warnings.length > 0 && (
        <Banner tone="warning" onDismiss={() => setWarnings([])}>
          <ul className="list-disc space-y-0.5 pl-4">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </Banner>
      )}

      {groups.isSuccess && withFee.length === 0 && (
        <Banner tone="info">Ningún grupo tiene cuota mensual. Ponla al crear o editar el grupo.</Banner>
      )}

      {fees.isLoading ? (
        <Skeleton variant="table" rows={5} />
      ) : fees.isError ? (
        <ErrorState onRetry={() => void fees.refetch()} />
      ) : list.length === 0 ? (
        groupId ? (
          <EmptyState
            kind="no-results"
            title="No hay cuotas de ese grupo este mes"
            action={<Button variant="secondary" onClick={clearFilters}>Quitar filtros</Button>}
          />
        ) : (
          <EmptyState
            kind="first-use"
            title={`No hay cuotas de ${monthText.toLowerCase()}`}
            description={canWrite ? "Genéralas para que aparezcan aquí, con lo que debe cada alumno." : undefined}
            action={
              canWrite ? (
                <Button iconStart={WandSparkles} onClick={() => setConfirmGenerate(true)}>
                  Generar cuotas de {monthText.toLowerCase()}
                </Button>
              ) : undefined
            }
          />
        )
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Stat
              label="Por cobrar"
              value={formatAmountCents(totals.pendingCents)}
              hint={formatCount(totals.pendingCount, "cuota", "cuotas")}
            />
            <Stat
              label="Cobrado"
              value={formatAmountCents(totals.paidCents)}
              hint={`${formatCount(totals.paidCount, "cuota cobrada entera", "cuotas cobradas enteras")}`}
            />
          </div>

          <Segmented
            label="Filtrar cuotas"
            value={filter}
            onValueChange={setFilter}
            items={FILTERS.map((value) => ({ value, label: FEE_FILTER_LABEL[value], count: counts[value] }))}
          />

          {visible.length === 0 ? (
            <EmptyState
              kind="no-results"
              title="Ninguna cuota con ese filtro"
              action={filtered ? <Button variant="secondary" onClick={clearFilters}>Quitar filtros</Button> : undefined}
            />
          ) : (
            <Table label={`Cuotas de ${monthText.toLowerCase()}`}>
              <Table.Head>
                <Table.Col>Alumno</Table.Col>
                <Table.Col>Grupo</Table.Col>
                <Table.Col numeric priority={2}>Cuota</Table.Col>
                <Table.Col numeric priority={2}>Cobrado</Table.Col>
                <Table.Col numeric>Por cobrar</Table.Col>
                <Table.Col status>Estado</Table.Col>
                {canWrite && <Table.Col actions>Acciones</Table.Col>}
              </Table.Head>
              {visible.map((f) => {
                const actions = actionsOf(f);
                const archived = f.status === "ARCHIVED";
                const open = !isFeeClosed(f);
                const breakdown = feeBreakdownText(f);
                const items = rowItems(f);
                const who = feeWho(f);
                return (
                  <Table.Row key={f.id}>
                    <Table.Cell>
                      <PersonName person={{ name: f.customerName ?? "Sin nombre" }} />
                      <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
                        {f.createdByName === null && <StatusChip tone="neutral" icon={null}>Automática</StatusChip>}
                        {open && isPreviousMonthFee(f, clock) && <StatusChip tone="neutral" icon={null}>Mes anterior</StatusChip>}
                        {f.cancelReason && <span className="text-xs text-muted-foreground">{FEE_CANCEL_REASON_LABEL[f.cancelReason]}</span>}
                        {f.note && <span className="text-xs text-muted-foreground">{f.note}</span>}
                      </span>
                    </Table.Cell>
                    <Table.Cell>{f.groupName}</Table.Cell>
                    <Table.Cell>
                      {formatAmountCents(f.amountCents)}
                      {breakdown && <span className="block text-xs font-normal text-muted-foreground">{breakdown}</span>}
                    </Table.Cell>
                    <Table.Cell>{archived ? "—" : formatAmountCents(f.paidCents)}</Table.Cell>
                    <Table.Cell>
                      <span className="block text-xs font-normal text-muted-foreground sm:hidden">Por cobrar</span>
                      {open ? formatAmountCents(f.pendingCents) : "—"}
                    </Table.Cell>
                    <Table.Cell>
                      <span className="flex flex-col items-start gap-1">
                        <StatusChip tone={FEE_TONE[f.status]}>{feeChipText(f)}</StatusChip>
                        {archived && <span className="text-xs text-muted-foreground">{FEE_ARCHIVED_HINT}</span>}
                        {open && f.status !== "PAID" && (
                          <span className="text-xs text-muted-foreground">Hasta el {Number(f.dueDate.slice(8))}</span>
                        )}
                        {actions.undoLocked && (
                          <span className="text-xs text-muted-foreground">Cobro de otro día: lo quita el propietario o el gestor</span>
                        )}
                      </span>
                    </Table.Cell>
                    {canWrite && (
                      <Table.Cell>
                        {(actions.collect || items.length > 0) && (
                          <RowActions
                            menuLabel={`Más acciones de ${who}`}
                            primary={
                              actions.collect ? (
                                <Button variant="secondary" size="sm" onClick={() => setCollecting(f)} aria-label={`Cobrar la cuota de ${who}`}>
                                  Cobrar
                                </Button>
                              ) : undefined
                            }
                            items={items}
                          />
                        )}
                      </Table.Cell>
                    )}
                  </Table.Row>
                );
              })}
            </Table>
          )}
        </>
      )}

      <FeeSettings clubId={clubId} canWrite={canWrite} />

      {collecting && (
        <FeePaymentDialog clubId={clubId} fee={feeToCollect(collecting)} onClose={() => setCollecting(null)} />
      )}
      {studentOf && (
        <StudentFeesDialog
          clubId={clubId}
          clubCustomerId={studentOf.clubCustomerId}
          studentName={studentOf.customerName ?? "Alumno"}
          onClose={() => setStudentOf(null)}
        />
      )}
      {payingAll && (
        <FeesPayAll
          clubId={clubId}
          month={month}
          groupId={groupId || undefined}
          groupName={groupName}
          fees={payingAll}
          onClose={() => setPayingAll(null)}
        />
      )}
      {viewing && <FeePaymentsDialog clubId={clubId} fee={viewing} timeZone={timeZone} onClose={() => setViewing(null)} />}
      {editing && (
        <FeeEditDialog clubId={clubId} fee={editing} canAdjust={canAdjust} onClose={() => setEditing(null)} />
      )}

      <ConfirmModal
        open={confirmGenerate}
        title={`Generar las cuotas de ${monthText.toLowerCase()}`}
        description={`Se crea una cuota por alumno ${scopeText}: entera, o prorrateada por las clases que quedan si entró a mitad de mes o vuelve de una baja, y con su descuento. No se genera cuota a quien paga con bono ni a quien está de baja todo el mes. Las que ya existen (también las anuladas) no se tocan.`}
        confirmLabel="Generar cuotas"
        focusCancel
        loading={generate.isPending}
        onClose={() => {
          if (!generate.isPending) setConfirmGenerate(false);
        }}
        onConfirm={() => generate.mutate()}
      />
      <ConfirmModal
        open={toRecalc !== null}
        title="Recalcular la cuota"
        description={`La cuota de ${toRecalc ? feeWho(toRecalc) : "este alumno"} se vuelve a calcular con los datos de hoy (descuento, baja temporal y clases que quedan). Si ya no toca cuota, se anula.`}
        confirmLabel="Recalcular"
        focusCancel
        loading={recalc.isPending}
        onClose={() => {
          if (!recalc.isPending) setToRecalc(null);
        }}
        onConfirm={() => toRecalc && recalc.mutate(toRecalc)}
      />
      <ConfirmModal
        open={toCancel !== null}
        danger
        title="Anular la cuota"
        description={`La cuota de ${toCancel ? feeWho(toCancel) : "este alumno"} ya no se cobra y no se vuelve a generar este mes.`}
        confirmLabel="Anular cuota"
        cancelLabel="Volver"
        loading={cancel.isPending}
        onClose={() => {
          if (!cancel.isPending) {
            setToCancel(null);
            setNote("");
          }
        }}
        onConfirm={() => toCancel && cancel.mutate(toCancel)}
      >
        <Field label="Motivo" optional>
          <Input type="text" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} disabled={cancel.isPending} />
        </Field>
      </ConfirmModal>
      <ConfirmModal
        open={toUnpay !== null}
        title="¿Quitar el cobro de la cuota?"
        description={`La cuota de ${toUnpay ? feeWho(toUnpay) : "este alumno"} vuelve a estar por cobrar. Úsalo solo si la cobraste por error.`}
        consequences={toUnpay ? undoConsequences(feeUndoPayments(toUnpay), timeZone, now) : undefined}
        confirmLabel="Quitar el cobro"
        focusCancel
        loading={unpay.isPending}
        onClose={() => {
          if (!unpay.isPending) setToUnpay(null);
        }}
        onConfirm={() => toUnpay && unpay.mutate(toUnpay)}
      />
    </section>
  );
}
