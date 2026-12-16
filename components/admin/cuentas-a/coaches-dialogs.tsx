"use client";

import { useId, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { InlineError, PartnerField, PaymentChoice } from "@/components/admin/cuentas-a/ledger-form-parts";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { Input, MoneyInput } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { personLabel } from "@/components/ui/person-name";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { formatAmountCents } from "@/lib/format";
import { coachesQK, coachesService, type CoachMonth } from "@/lib/services/coaches";
import { ledgerService, type LedgerPayment } from "@/lib/services/ledger";
import { toast } from "@/lib/toast";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import { PAYMENT_LABEL, isDayKey, minutesText, owedText } from "@/lib/utils/ledger";
import { centsToEurosInput, eurosToCents } from "@/lib/utils/payment-methods";
import { monthLabel } from "@/lib/utils/school-billing";
import { addDaysToKey, formatDayKey, zonedDayKey } from "@/lib/utils/time-zone";
import { ErrorState } from "@/components/admin/error-state";

const DAY: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" };
const PAY_PAYMENTS: readonly Exclude<LedgerPayment, "PENDING">[] = ["CASH", "BANK", "CARD", "PARTNER", "UNKNOWN"];

/** «Pagar a Marta · noviembre»: apunta el pago como gasto; lleva ya puesto lo que se le debe. */
export function CoachPayDialog({
  clubId, month, coach, today, onClose, onDone,
}: { clubId: string; month: string; coach: CoachMonth; today: string; onClose: () => void; onDone: () => void }) {
  const baseId = useId();
  const [amount, setAmount] = useState(coach.owedCents > 0 ? centsToEurosInput(coach.owedCents) : "");
  const [payment, setPayment] = useState<LedgerPayment>("BANK");
  const [partnerId, setPartnerId] = useState("");
  const [date, setDate] = useState(today);
  const [touched, setTouched] = useState(false);
  const cents = eurosToCents(amount);
  const errors = {
    amount: cents !== null && cents >= 1 ? undefined : "Escribe un importe válido (por ejemplo 12,50)",
    partner: payment === "PARTNER" && !partnerId ? "Elige el socio" : undefined,
    date: isDayKey(date) ? undefined : "Elige un día válido",
  };
  const over = cents !== null && cents > Math.max(0, coach.owedCents);
  const pay = useMutation({
    mutationFn: () =>
      coachesService.pay(clubId, coach.coachStaffId, {
        month, amountCents: cents as number, payment: payment as Exclude<LedgerPayment, "PENDING">,
        partnerId: payment === "PARTNER" ? partnerId : null, date,
      }),
    onSuccess: () => {
      toast.success(`Pago a ${coach.name} apuntado`);
      onDone();
      onClose();
    },
    onError: (err: unknown) => toast.error(accountsErrorText(err)),
  });

  const submit = () => {
    if (pay.isPending) return;
    setTouched(true);
    const first = (["amount", "partner", "date"] as const).find((k) => errors[k]);
    if (first) {
      document.getElementById(`${baseId}-${first}`)?.focus();
      return;
    }
    pay.mutate();
  };
  const shown = touched ? errors : ({} as Partial<typeof errors>);

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={`Pagar a ${coach.name} · ${monthLabel(month)}`}
      description={`Se le debe ${owedText(coach.owedCents, formatAmountCents)} de este mes.`}
      busy={pay.isPending}
      footer={
        <ModalFooter
          secondary={
            <Button variant="secondary" size="md" onClick={onClose} disabled={pay.isPending}>
              Cancelar
            </Button>
          }
          primary={
            <Button size="md" loading={pay.isPending} loadingLabel="Guardando…" onClick={submit}>
              Apuntar el pago
            </Button>
          }
        />
      }
    >
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Field label="Importe" id={`${baseId}-amount`} error={shown.amount}>
          <MoneyInput value={amount} onValueChange={setAmount} />
        </Field>
        {over && (
          <Banner tone="warning">Es más de lo que se le debe este mes. Se puede pagar igualmente: quedará a su favor.</Banner>
        )}
        <PaymentChoice label="Cómo se paga" value={payment} onChange={setPayment} payments={PAY_PAYMENTS} />
        {payment === "PARTNER" && (
          <PartnerField
            id={`${baseId}-partner`}
            clubId={clubId}
            label="¿Qué socio lo pagó?"
            value={partnerId}
            onChange={setPartnerId}
            error={shown.partner}
          />
        )}
        <div>
          <DateField
            id={`${baseId}-date`}
            label="Día del pago"
            value={date}
            onChange={setDate}
            aria-describedby={shown.date ? `${baseId}-date-error` : undefined}
          />
          {shown.date && <InlineError id={`${baseId}-date-error`}>{shown.date}</InlineError>}
        </div>
      </form>
    </Modal>
  );
}

const KIND_LABEL = { GROUP: "Grupo", PRIVATE: "Privada", EXTRA: "A mano" } as const;

/** Las clases y horas de un entrenador en el mes, con su tarifa, y sus pagos (con «Deshacer pago»). */
export function CoachDetailDialog({
  clubId, month, coach, onClose, onChange,
}: { clubId: string; month: string; coach: CoachMonth; onClose: () => void; onChange: () => void }) {
  const [undoing, setUndoing] = useState<string | null>(null);
  const detail = useQuery({
    queryKey: coachesQK.detail(clubId, coach.coachStaffId, month),
    queryFn: () => coachesService.detail(clubId, coach.coachStaffId, month),
  });
  const undo = useMutation({
    mutationFn: (entryId: string) => ledgerService.entries.remove(clubId, entryId),
    onSuccess: () => { setUndoing(null); toast.success("Pago deshecho"); onChange(); },
    onError: (err: unknown) => { setUndoing(null); toast.error(accountsErrorText(err)); },
  });

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={`${coach.name} · ${monthLabel(month)}`}
      size="lg"
    >
      {detail.isPending ? (
        <Skeleton variant="table" rows={3} />
      ) : detail.isError ? (
        <ErrorState title="No se pudo cargar el detalle" onRetry={() => void detail.refetch()} />
      ) : (
        <div className="space-y-5">
          {detail.data.items.length === 0 ? (
            <section aria-label="Clases y horas">
              <h3 className="mb-1 text-sm font-semibold">Clases y horas</h3>
              <p className="text-sm text-muted-foreground">Ninguna clase dada este mes.</p>
            </section>
          ) : (
            <Table label={`Clases y horas de ${coach.name}`} title="Clases y horas">
              <Table.Head>
                <Table.Col primary>Clase</Table.Col>
                <Table.Col numeric>Importe</Table.Col>
              </Table.Head>
              {detail.data.items.map((i, n) => (
                <Table.Row key={`${i.date}-${n}`}>
                  <Table.Cell>
                    <span className="block text-sm font-semibold">
                      {formatDayKey(i.date, DAY)} · {KIND_LABEL[i.kind]} · {i.label}
                    </span>
                    <span className="block text-xs text-muted-foreground">{minutesText(i.minutes)}</span>
                  </Table.Cell>
                  <Table.Cell>
                    {i.missingRate ? (
                      <StatusChip tone="danger">Falta la tarifa</StatusChip>
                    ) : (
                      <>
                        {formatAmountCents(i.cents)}
                        <span className="block text-xs font-normal text-muted-foreground">{formatAmountCents(i.hourlyCents)}/h</span>
                      </>
                    )}
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table>
          )}
          {detail.data.payments.length === 0 ? (
            <section aria-label="Pagos">
              <h3 className="mb-1 text-sm font-semibold">Pagos</h3>
              <p className="text-sm text-muted-foreground">Sin pagos de este mes.</p>
            </section>
          ) : (
            <Table label={`Pagos a ${coach.name}`} title="Pagos">
              <Table.Head>
                <Table.Col primary>Pago</Table.Col>
                <Table.Col numeric>Importe</Table.Col>
                <Table.Col actions>Acciones</Table.Col>
              </Table.Head>
              {detail.data.payments.map((p) => (
                <Table.Row key={p.id}>
                  <Table.Cell>
                    <span className="block text-sm font-semibold">{formatDayKey(p.date, DAY)}</span>
                    <span className="block text-xs text-muted-foreground">{PAYMENT_LABEL[p.payment]}</span>
                  </Table.Cell>
                  <Table.Cell>{formatAmountCents(p.amountCents)}</Table.Cell>
                  <Table.Cell>
                    <Button variant="secondary" size="sm" onClick={() => setUndoing(p.id)}>
                      Deshacer pago
                    </Button>
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table>
          )}
        </div>
      )}
      <ConfirmModal
        open={!!undoing}
        title="¿Deshacer este pago?"
        description="Se borra el apunte y vuelve a deberse esa cantidad. Si fue en efectivo, vuelve a la caja de ese día."
        confirmLabel="Deshacer pago"
        danger
        loading={undo.isPending}
        onClose={() => { if (!undo.isPending) setUndoing(null); }}
        onConfirm={() => { if (undoing) undo.mutate(undoing); }}
      />
    </Modal>
  );
}

/**
 * «Añadir horas a mano» (una sustitución, un evento). Quien está de baja solo
 * admite horas de días anteriores a su baja: el tope es el día antes, en la zona
 * del club (el back lo rechaza igual: `club-coaches.service.ts`).
 */
export function CoachHoursDialog({
  clubId, coaches, month, today, timeZone, onClose, onDone,
}: { clubId: string; coaches: CoachMonth[]; month: string; today: string; timeZone: string; onClose: () => void; onDone: () => void }) {
  const baseId = useId();
  const lastDayOf = (id: string) => {
    const leftAt = coaches.find((c) => c.coachStaffId === id)?.leftAt;
    return leftAt ? addDaysToKey(zonedDayKey(leftAt, timeZone), -1) : undefined;
  };
  const initialDate = today.startsWith(month) ? today : `${month}-01`;
  const [coachId, setCoachId] = useState(coaches[0]?.coachStaffId ?? "");
  const [date, setDate] = useState(() => {
    const last = lastDayOf(coaches[0]?.coachStaffId ?? "");
    return last && initialDate > last ? last : initialDate;
  });
  const maxDate = lastDayOf(coachId);
  const pickCoach = (id: string) => {
    setCoachId(id);
    const last = lastDayOf(id);
    if (last && date > last) setDate(last);
  };
  const [hours, setHours] = useState("1");
  const [note, setNote] = useState("");
  const [touched, setTouched] = useState(false);
  const minutes = Math.round(Number(hours.replace(",", ".")) * 60);
  const errors = {
    date: !isDayKey(date)
      ? "Elige un día válido"
      : maxDate && date > maxDate
        ? `Está de baja: solo se pueden apuntar horas hasta el ${formatDayKey(maxDate, { day: "numeric", month: "long" })}.`
        : undefined,
    hours: Number.isFinite(minutes) && minutes >= 1 && minutes <= 1440 ? undefined : "Escribe las horas, de 1 minuto a 24 horas (por ejemplo 1,5)",
  };
  const save = useMutation({
    mutationFn: () => coachesService.extraHours.create(clubId, { coachStaffId: coachId, date, minutes, note: note.trim() || null }),
    onSuccess: () => {
      toast.success("Horas apuntadas");
      onDone();
      onClose();
    },
    onError: (err: unknown) => toast.error(accountsErrorText(err)),
  });

  const submit = () => {
    if (save.isPending) return;
    setTouched(true);
    const first = (["date", "hours"] as const).find((k) => errors[k]);
    if (first) {
      document.getElementById(`${baseId}-${first}`)?.focus();
      return;
    }
    save.mutate();
  };
  const shown = touched ? errors : ({} as Partial<typeof errors>);
  const dirty = note !== "" || hours !== "1" || coachId !== (coaches[0]?.coachStaffId ?? "");

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Añadir horas a mano"
      busy={save.isPending}
      dirty={dirty}
      footer={
        <ModalFooter
          secondary={
            <Button variant="secondary" size="md" onClick={onClose} disabled={save.isPending}>
              Cancelar
            </Button>
          }
          primary={
            <Button type="submit" form={`${baseId}-form`} size="md" loading={save.isPending} loadingLabel="Guardando…">
              Guardar
            </Button>
          }
        />
      }
    >
      <form
        id={`${baseId}-form`}
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Field label="Entrenador">
          <Select
            value={coachId}
            onChange={(e) => pickCoach(e.target.value)}
            options={coaches.map((c) => ({ value: c.coachStaffId, label: personLabel({ name: c.name, inactive: c.leftAt !== null }) }))}
          />
        </Field>
        {maxDate && (
          <Banner tone="info">
            Está de baja: solo se pueden apuntar horas hasta el {formatDayKey(maxDate, { day: "numeric", month: "long" })}.
          </Banner>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <DateField
              id={`${baseId}-date`}
              label="Día"
              max={maxDate}
              value={date}
              onChange={setDate}
              aria-describedby={shown.date ? `${baseId}-date-error` : undefined}
            />
            {shown.date && <InlineError id={`${baseId}-date-error`}>{shown.date}</InlineError>}
          </div>
          <Field label="Horas" id={`${baseId}-hours`} error={shown.hours}>
            <Input inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value)} />
          </Field>
        </div>
        <Field label="Nota (sustitución, evento...)" optional>
          <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} autoComplete="off" />
        </Field>
      </form>
    </Modal>
  );
}
