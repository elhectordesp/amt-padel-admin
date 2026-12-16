"use client";

import { useId, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { Input, MoneyInput } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { PersonName } from "@/components/ui/person-name";
import { Select } from "@/components/ui/select";
import { formatAmountCents } from "@/lib/format";
import { profitService, type ProfitMonth } from "@/lib/services/profit";
import { invalidateTreasury, type TreasurySummary } from "@/lib/services/treasury";
import { toast } from "@/lib/toast";
import { useLeaveGuard } from "@/lib/use-leave-guard";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import { isDayKey } from "@/lib/utils/ledger";
import { buildShareLines, monthLabel, partnerLabel, suggestedTexts } from "@/lib/utils/profit";
import { formatDayKey } from "@/lib/utils/time-zone";
import { NOTE_MAX } from "@/lib/utils/treasury";

const DAY: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };

type Step = "edit" | "review" | "confirm";

/**
 * «Repartir» el beneficio de un mes acabado (Socios y reparto), en tres pasos:
 * 1) los importes de cada socio (la sugerencia del back, que se puede cambiar),
 * de dónde sale el dinero y la fecha; 2) el resumen; 3) la confirmación. Cada
 * importe no puede pasar de lo pendiente de su socio ni la suma del disponible;
 * el back lo vuelve a comprobar dentro de la escritura. Con importes cambiados
 * o una nota, cerrar pregunta antes de descartar.
 */
export function ProfitShareDialog({ clubId, summary, month, availableCents, onClose }: {
  clubId:         string;
  summary:        TreasurySummary;
  month:          ProfitMonth;
  availableCents: number;
  onClose:        () => void;
}) {
  const qc = useQueryClient();
  const formId = useId();
  const [step, setStep] = useState<Step>("edit");
  const [suggested] = useState(() => suggestedTexts(month.parts));
  const [texts, setTexts] = useState<Record<string, string>>(suggested);
  const [fromPlace, setFromPlace] = useState<"CASH" | "BANK">("CASH");
  const [date, setDate] = useState(summary.today);
  const [note, setNote] = useState("");
  const [touched, setTouched] = useState(false);

  const built = buildShareLines(month.parts, texts, availableCents);
  const dateError = isDayKey(date) && date >= summary.startDate && date <= summary.today
    ? undefined : "Elige un día entre el inicio de la tesorería y hoy";
  const invalid = Object.keys(built.errors).length > 0 || built.problem !== null || dateError !== undefined;
  const origin = summary.places.find((p) => p.place === fromPlace);
  const label = monthLabel(month.period);
  const nameOf = (id: string) => {
    const part = month.parts.find((p) => p.partnerId === id);
    return part ? partnerLabel(part) : "—";
  };
  const dirty = note !== "" || month.parts.some((p) => (texts[p.partnerId] ?? "") !== (suggested[p.partnerId] ?? ""));
  const leaveGuard = useLeaveGuard(dirty, "Si sales ahora, el reparto que estás preparando no se apunta.");
  const balanceOf = (place: "CASH" | "BANK") => summary.places.find((p) => p.place === place)?.balanceCents ?? 0;

  const save = useMutation({
    mutationFn: () =>
      profitService.shares.create(clubId, {
        period: month.period,
        date,
        fromPlace,
        lines: built.lines,
        ...(note.trim() ? { note: note.trim() } : {}),
      }),
    onSuccess: () => {
      invalidateTreasury(qc, clubId);
      toast.success("Reparto apuntado");
      onClose();
    },
    onError: (err: unknown) => {
      setStep("review");
      toast.error(accountsErrorText(err));
    },
  });

  return (
    <>
      {leaveGuard}
      <Modal
        open={step !== "confirm"}
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        title={`Repartir ${label}`}
        size="lg"
        busy={save.isPending}
        dirty={dirty}
        footer={
          step === "edit" ? (
            <ModalFooter
              secondary={<Button variant="secondary" size="md" onClick={onClose}>Cancelar</Button>}
              primary={<Button type="submit" form={formId} size="md">Revisar</Button>}
            />
          ) : (
            <ModalFooter
              secondary={<Button variant="secondary" size="md" onClick={() => setStep("edit")} disabled={save.isPending}>Volver</Button>}
              primary={<Button size="md" onClick={() => setStep("confirm")} disabled={save.isPending}>Apuntar reparto</Button>}
            />
          )
        }
      >
        {step === "edit" ? (
          <form
            id={formId}
            noValidate
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              setTouched(true);
              if (!invalid) setStep("review");
            }}
          >
            <p className="text-sm text-muted-foreground">
              Resultado del mes: <strong className="tabular-nums text-foreground">{formatAmountCents(month.resultCents)}</strong>.
              Los importes salen sugeridos según lo pendiente y el dinero disponible; cámbialos si quieres repartir menos.
            </p>

            <ul className="divide-y divide-border rounded-lg border border-border">
              {month.parts.map((p) => (
                <li key={p.partnerId} className="grid grid-cols-1 gap-2 px-3 py-3 sm:grid-cols-[1fr_12rem] sm:items-start">
                  <div className="space-y-1">
                    <PersonName person={{ name: p.name, inactive: !p.active }} show={["inactive"]} />
                    <p className="text-xs text-muted-foreground">
                      Le toca {formatAmountCents(p.partCents)} · repartido {formatAmountCents(p.sharedCents)} · pendiente {formatAmountCents(p.pendingCents)}
                    </p>
                    {p.overSharedCents > 0 && (
                      <p className="text-xs text-warning">Repartido de más en {label}: {formatAmountCents(p.overSharedCents)}</p>
                    )}
                  </div>
                  {p.pendingCents > 0 ? (
                    <Field label={`Importe de ${p.name}`} error={touched ? built.errors[p.partnerId] : undefined}>
                      <MoneyInput
                        value={texts[p.partnerId] ?? ""}
                        onValueChange={(v) => setTexts((t) => ({ ...t, [p.partnerId]: v }))}
                      />
                    </Field>
                  ) : (
                    <p className="text-sm text-muted-foreground">Ya cobrado entero</p>
                  )}
                </li>
              ))}
            </ul>
            {touched && built.problem && <p role="alert" className="text-sm text-danger">{built.problem}</p>}
            <p className="text-xs text-muted-foreground">
              Disponible para repartir: <span className="tabular-nums">{formatAmountCents(availableCents)}</span>. Ya descuenta lo que se
              debe a entrenadores, los gastos sin pagar, el fondo y el colchón.
            </p>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="De dónde sale">
                <Select
                  value={fromPlace}
                  onChange={(e) => setFromPlace(e.target.value === "BANK" ? "BANK" : "CASH")}
                  options={[
                    { value: "CASH", label: `Caja (${formatAmountCents(balanceOf("CASH"))})` },
                    { value: "BANK", label: `Banco (${formatAmountCents(balanceOf("BANK"))})` },
                  ]}
                />
              </Field>
              <DateField label="Fecha" value={date} onChange={setDate} min={summary.startDate} max={summary.today} />
            </div>
            {touched && dateError && <p role="alert" className="text-sm text-danger">{dateError}</p>}
            <Field label="Nota" optional>
              <Input value={note} maxLength={NOTE_MAX} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </form>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">Revisa el reparto antes de apuntarlo.</p>
            <ul aria-label="Resumen del reparto" className="divide-y divide-border rounded-lg border border-border">
              {built.lines.map((l) => (
                <li key={l.partnerId} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <span>{nameOf(l.partnerId)}</span>
                  <span className="font-semibold tabular-nums">{formatAmountCents(l.amountCents)}</span>
                </li>
              ))}
              <li className="flex items-center justify-between gap-3 bg-muted px-3 py-2 text-sm font-semibold">
                <span>Total</span>
                <span className="tabular-nums">{formatAmountCents(built.totalCents)}</span>
              </li>
            </ul>
            <p role="status" className="rounded-lg bg-muted px-3 py-2 text-sm">
              Salen <strong>{formatAmountCents(built.totalCents)}</strong> de {origin?.label ?? "—"} el {formatDayKey(date, DAY)}, como reparto de {label}.
              Después quedarán {formatAmountCents(availableCents - built.totalCents)} disponibles.
            </p>
            {origin && built.totalCents > origin.balanceCents && (
              <p className="text-sm text-warning">
                Ojo: {origin.label} tiene ahora {formatAmountCents(origin.balanceCents)} según la tesorería. Si el dinero está en otro sitio, cambia el origen.
              </p>
            )}
          </div>
        )}
      </Modal>
      <ConfirmModal
        open={step === "confirm"}
        title="¿Apuntar el reparto?"
        description={`Se apuntan ${formatAmountCents(built.totalCents)} repartidos entre ${built.lines.length === 1 ? "1 socio" : `${built.lines.length} socios`} por ${label}, y salen de ${origin?.label ?? "—"}. Si te equivocas, podrás borrarlo desde la lista de repartos.`}
        confirmLabel="Sí, apuntar"
        focusCancel
        loading={save.isPending}
        onClose={() => setStep("review")}
        onConfirm={() => save.mutate()}
      />
    </>
  );
}
