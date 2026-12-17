"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleCheck, Lock, LockOpen } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { MoneyInput, Textarea } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import { isOwnerOrManager } from "@/lib/club-permissions";
import { formatAmountCents } from "@/lib/format";
import { cashClosureService, closureQK, type CashClosure, type CashClosureState } from "@/lib/services/cash-closure";
import { toast } from "@/lib/toast";
import { useClubAccounts } from "@/lib/use-accounts-enabled";
import { useClubAccess } from "@/lib/use-club-access";
import { useSingleFlight } from "@/lib/use-single-flight";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import { CASH_CLOSURE_NOTE_MIN, DIFF_TEXT_CLASS, diffResult, methodsByAmount } from "@/lib/utils/cash-closure";
import { centsToEurosInput, eurosToCents, methodLabel } from "@/lib/utils/payment-methods";
import { formatInTimeZone, zonedDayKey } from "@/lib/utils/time-zone";

/** Resultado en vivo (o ya cerrado) de efectivo o tarjeta: «Cuadra», «Faltan 1,50 €», «Sobran 2,00 €» o «Sin comparar». */
function Result({ label, diffCents }: { label: string; diffCents: number | null }) {
  if (diffCents === null) {
    return (
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className="text-muted-foreground">Sin comparar</span>
      </div>
    );
  }
  const { kind, label: text } = diffResult(diffCents);
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className={`font-semibold ${DIFF_TEXT_CLASS[kind]}`} data-testid={`diff-${kind}`}>{text}</span>
    </div>
  );
}

/**
 * «Cerrar el día» (o «Volver a cerrar el día»): el efectivo contado, el total
 * del datáfono (opcional) y la nota. El resultado se ve en vivo. Con
 * descuadre, la nota es obligatoria (3 caracteres como mínimo, como el back) y
 * cerrar pide confirmar el descuadre antes de guardarse. Si el cierre falla, se
 * dice y se vuelve a pedir lo esperado: el back lo calcula al cerrar y puede
 * haber cambiado desde que se abrió la ventana.
 *
 * **Montarla es abrirla.**
 */
function CloseDialog({
  clubId, date, state, onClose,
}: { clubId: string; date: string; state: CashClosureState; onClose: () => void }) {
  const qc = useQueryClient();
  const once = useSingleFlight();
  const previous = state.closure;
  const [counted, setCounted] = useState(previous ? centsToEurosInput(previous.countedCashCents) : "");
  const [terminal, setTerminal] = useState(
    previous?.cardTerminalCents != null ? centsToEurosInput(previous.cardTerminalCents) : "",
  );
  const [notes, setNotes] = useState(previous?.notes ?? "");
  // Con diferencia, el cierre pide confirmación antes de guardarse
  const [confirmingDiff, setConfirmingDiff] = useState(false);

  const countedCents = eurosToCents(counted);
  const terminalCents = terminal.trim() === "" ? null : eurosToCents(terminal);
  const terminalInvalid = terminal.trim() !== "" && terminalCents === null;
  const { expectedByMethod, expectedCashCents, expectedCardCents } = state.current;

  const save = useMutation({
    // Un doble toque es una sola petición y un solo aviso: lo que sigue a la petición va dentro
    mutationFn: () =>
      once("close", async () => {
        try {
          await cashClosureService.close(clubId, {
            date,
            countedCashCents: countedCents as number,
            cardTerminalCents: terminalCents,
            notes: notes.trim() || undefined,
          });
        } catch (err) {
          // El servidor calcula lo esperado al cerrar: si cambió desde que se abrió
          // la ventana, el descuadre que ve puede no ser el que se ve aquí. Se vuelve
          // a pedir lo esperado para que la ventana enseñe lo mismo que el servidor.
          toast.error(accountsErrorText(err));
          void qc.invalidateQueries({ queryKey: closureQK.all(clubId) });
          throw err;
        }
        toast.success(previous ? "Día cerrado de nuevo" : "Día cerrado");
        void qc.invalidateQueries({ queryKey: closureQK.all(clubId) });
        onClose();
      }),
  });

  const diffs = [
    countedCents === null ? null : { what: "efectivo", cents: countedCents - expectedCashCents },
    terminalCents === null ? null : { what: "tarjeta", cents: terminalCents - expectedCardCents },
  ].filter((d): d is { what: string; cents: number } => d !== null && d.cents !== 0);
  // Con descuadre, el cierre lleva el motivo anotado
  const needsNote = diffs.length > 0 && notes.trim().length < CASH_CLOSURE_NOTE_MIN;
  const canSave = countedCents !== null && !terminalInvalid && !needsNote && !save.isPending;
  const diffQuestion = `${diffs
    .map((d, i) => {
      const text = diffResult(d.cents).label;
      return `${i === 0 ? text : text.toLowerCase()} en ${d.what}`;
    })
    .join(" y ")}. ¿Cerrar igualmente?`;
  const confirmDiff = confirmingDiff && diffs.length > 0;
  const expectedMethods = methodsByAmount(expectedByMethod);

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={previous ? "Volver a cerrar el día" : "Cerrar el día"}
      size="md"
      busy={save.isPending}
      footer={
        <ModalFooter
          secondary={
            <Button variant="secondary" size="md" onClick={confirmDiff ? () => setConfirmingDiff(false) : onClose} disabled={save.isPending}>
              {confirmDiff ? "Volver a contar" : "Cancelar"}
            </Button>
          }
          primary={
            <Button
              size="md"
              iconStart={Lock}
              loading={save.isPending}
              loadingLabel="Guardando…"
              disabled={!canSave}
              onClick={() => (diffs.length > 0 && !confirmingDiff ? setConfirmingDiff(true) : save.mutate())}
            >
              {confirmDiff ? "Cerrar igualmente" : "Confirmar cierre"}
            </Button>
          }
        />
      }
    >
      <div>
        <p className="mb-1.5 text-sm font-medium">Lo esperado según la caja</p>
        {expectedMethods.length === 0 ? (
          <p className="text-sm text-muted-foreground">No se ha cobrado nada este día.</p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {expectedMethods.map((m) => (
              <li key={m} className="flex items-center justify-between px-3 py-1.5 text-sm">
                <span className="text-muted-foreground">{methodLabel(m)}</span>
                <span className="font-semibold tabular-nums">{formatAmountCents(expectedByMethod[m])}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Field label="Efectivo contado" hint={`Esperado en efectivo: ${formatAmountCents(expectedCashCents)}`}>
        <MoneyInput
          autoFocus
          placeholder="0,00"
          value={counted}
          onValueChange={(text) => {
            setCounted(text);
            setConfirmingDiff(false);
          }}
        />
      </Field>

      <Field
        label="Total del datáfono"
        optional
        hint={terminalInvalid ? undefined : `Cobrado con tarjeta: ${formatAmountCents(expectedCardCents)}`}
        error={terminalInvalid ? "Escribe un importe válido (por ejemplo 12,50)" : undefined}
      >
        <MoneyInput
          placeholder="0,00"
          value={terminal}
          onValueChange={(text) => {
            setTerminal(text);
            setConfirmingDiff(false);
          }}
        />
      </Field>

      <div className="space-y-1.5 rounded-lg border border-border bg-surface-muted p-3" aria-live="polite">
        <Result label="Efectivo" diffCents={countedCents === null ? null : countedCents - expectedCashCents} />
        <Result label="Tarjeta" diffCents={terminalCents === null ? null : terminalCents - expectedCardCents} />
      </div>

      <Field
        label="Nota del cierre"
        optional={diffs.length === 0}
        hint={
          needsNote
            ? `Con descuadre, anota el motivo (${CASH_CLOSURE_NOTE_MIN} caracteres como mínimo) para poder cerrar`
            : diffs.length > 0
              ? "Obligatoria con descuadre"
              : undefined
        }
      >
        <Textarea
          rows={2}
          maxLength={500}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          aria-required={diffs.length > 0}
          placeholder={diffs.length > 0 ? "Anota el motivo de la diferencia (por ejemplo, un cambio mal dado)" : undefined}
        />
      </Field>

      {confirmDiff && (
        <Banner tone="warning" blocking>
          {diffQuestion}
        </Banner>
      )}
    </Modal>
  );
}

/** Un día ya cerrado: quién lo cerró y cuándo, y lo esperado frente a lo contado, en efectivo y en tarjeta. */
function ClosureSummary({ closure, timeZone }: { closure: CashClosure; timeZone: string }) {
  const when = formatInTimeZone(closure.closedAt, timeZone, {
    day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
  });
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <CircleCheck aria-hidden className="size-5 shrink-0 text-success" />
        Día cerrado por {closure.closedByName} · {when}
      </div>
      <div className="space-y-1.5 rounded-lg border border-border bg-surface-muted p-3">
        <p className="text-xs text-muted-foreground">
          Esperado {formatAmountCents(closure.expectedCashCents)} · contado {formatAmountCents(closure.countedCashCents)}
        </p>
        <Result label="Efectivo" diffCents={closure.cashDiffCents} />
        <p className="text-xs text-muted-foreground">
          Esperado {formatAmountCents(closure.expectedCardCents)}
          {closure.cardTerminalCents !== null && <> · datáfono {formatAmountCents(closure.cardTerminalCents)}</>}
        </p>
        <Result label="Tarjeta" diffCents={closure.cardDiffCents} />
      </div>
      {closure.notes && <p className="text-sm text-muted-foreground">Nota: {closure.notes}</p>}
    </div>
  );
}

/**
 * Cierre de la caja del día (módulo «Cuentas»): cerrar con el efectivo contado
 * y el total del datáfono, ver el cierre hecho, volver a cerrar si cambió lo
 * cobrado y, para propietario y gestor, reabrir el día. Volver a cerrar un día
 * anterior a hoy ya cerrado es del área «accounts» (propietario y gestor): sin
 * ella, no se ofrece y se dice de quién es. Sin el módulo, o en un día futuro,
 * nada. Cerrar y reabrir van con una sola petición aunque se toque dos veces.
 */
export function CajaClosure({ clubId, date, timeZone }: { clubId: string; date: string; timeZone: string }) {
  const qc = useQueryClient();
  const once = useSingleFlight();
  const { on: accountsEnabled } = useClubAccounts(clubId);
  const { roles, can } = useClubAccess();
  const canReopen = isOwnerOrManager(roles);
  const canAccounts = can("accounts", "write");
  const [closing, setClosing] = useState(false);
  const [confirmReopen, setConfirmReopen] = useState(false);
  const today = zonedDayKey(new Date(), timeZone);
  const isFuture = date > today;
  // Un día anterior ya cerrado lo vuelve a cerrar quien lleva las cuentas (el back lo exige igual)
  const recloseLocked = date < today && !canAccounts;

  const query = useQuery({
    queryKey: closureQK.day(clubId, date),
    queryFn: () => cashClosureService.get(clubId, date),
    enabled: accountsEnabled && !isFuture,
  });

  const reopen = useMutation({
    // Un doble toque es una sola petición y un solo aviso: lo que sigue a la petición va dentro
    mutationFn: () =>
      once("reopen", async () => {
        try {
          await cashClosureService.reopen(clubId, date);
        } catch (err) {
          toast.error(accountsErrorText(err));
          throw err;
        }
        toast.success("Día reabierto");
        setConfirmReopen(false);
        void qc.invalidateQueries({ queryKey: closureQK.all(clubId) });
      }),
  });

  if (!accountsEnabled || isFuture) return null;
  const state = query.data;

  return (
    <section aria-label="Cierre de caja">
      <Card>
        {query.isError && !state ? (
          <Banner
            tone="danger"
            action={
              <Button variant="secondary" size="sm" onClick={() => void query.refetch()}>
                Reintentar
              </Button>
            }
          >
            No se pudo cargar el cierre de la caja
          </Banner>
        ) : !state ? (
          <Skeleton variant="line" />
        ) : !state.closure ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">Este día aún no está cerrado.</p>
            <Button size="md" iconStart={Lock} onClick={() => setClosing(true)}>
              Cerrar el día
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <ClosureSummary closure={state.closure} timeZone={timeZone} />
            {state.changedSinceClose && (
              <Banner tone="warning" title="Ha cambiado después del cierre">
                <ul className="text-xs text-muted-foreground">
                  {state.changes.map((c) => (
                    <li key={c.method}>
                      {methodLabel(c.method)}: al cerrar {formatAmountCents(c.closedCents)}, ahora {formatAmountCents(c.nowCents)}
                    </li>
                  ))}
                </ul>
              </Banner>
            )}
            {state.changedSinceClose && recloseLocked && (
              <p className="text-sm text-muted-foreground">
                Este día ya está cerrado: volver a cerrarlo es del propietario o el gestor.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {state.changedSinceClose && !recloseLocked && (
                <Button size="md" onClick={() => setClosing(true)}>
                  Volver a cerrar
                </Button>
              )}
              {canReopen && (
                <Button variant="secondary" size="md" iconStart={LockOpen} onClick={() => setConfirmReopen(true)}>
                  Reabrir el día
                </Button>
              )}
            </div>
          </div>
        )}
      </Card>

      {closing && state && <CloseDialog clubId={clubId} date={date} state={state} onClose={() => setClosing(false)} />}
      <ConfirmModal
        open={confirmReopen}
        title="Reabrir el día"
        description="El día volverá a estar sin cerrar y se perderá el cierre hecho (queda anotado en el historial). Tendrás que cerrarlo de nuevo."
        confirmLabel="Reabrir"
        danger
        loading={reopen.isPending}
        onClose={() => {
          if (!reopen.isPending) setConfirmReopen(false);
        }}
        onConfirm={() => reopen.mutate()}
      />
    </section>
  );
}
