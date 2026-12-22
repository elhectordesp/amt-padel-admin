"use client";

import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { TriangleAlert } from "lucide-react";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { Input, MoneyInput } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { formatAmountCents } from "@/lib/format";
import {
  invalidateTreasury, treasuryQK, treasuryService, type PartnerTreasury, type PlaceInput, type TreasurySummary,
} from "@/lib/services/treasury";
import { toast } from "@/lib/toast";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import { formatDayKey } from "@/lib/utils/time-zone";
import { isDayKey } from "@/lib/utils/ledger";
import { centsToEurosInput, eurosToCents } from "@/lib/utils/payment-methods";
import {
  allowsNegativeCount, applyShortcut, beforeStartBalance, countablePlaces, countDay, countDiffText, defaultSettleSide,
  NOTE_MAX, parsePlaceKey, parseSignedCents, pendingSettlements, placeKey, SHORTCUTS, settleAmountProblem,
  settleCountNote, settleStartCents, settleTransfer, signedCents, TREASURY_MAX_CENTS, transferProblem, writablePlaces,
  type CountUpTo, type SettleItem, type SettleKind, type SettleSide, type ShortcutId,
} from "@/lib/utils/treasury";

const DATE_ERROR = "Elige un día entre el inicio de la tesorería y hoy";
const DAY_LONG: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long" };

/** Cancelar y la acción principal del pie de las tres ventanas (la principal envía el formulario `formId`). */
function Footer({ formId, busy, submit, disabled = false, onCancel }: {
  formId:    string;
  busy:      boolean;
  submit:    string;
  disabled?: boolean;
  onCancel:  () => void;
}) {
  return (
    <ModalFooter
      secondary={<Button variant="secondary" size="md" onClick={onCancel} disabled={busy}>Cancelar</Button>}
      primary={
        <Button type="submit" form={formId} size="md" loading={busy} loadingLabel="Guardando…" disabled={disabled}>
          {submit}
        </Button>
      }
    />
  );
}

// ── Mover dinero ─────────────────────────────────────────────────────────────

/**
 * «Mover dinero» (Tesorería): un traspaso entre dos sitios del club (caja,
 * banco, lo que guarda un socio, la cuenta de un socio con el club). Los atajos
 * rellenan el origen y el destino de lo que se hace de verdad; «Otro» los deja
 * a mano. Los lugares de un socio de baja no se ofrecen (`writablePlaces`): si
 * el back rechaza un traspaso a uno, se dice con su mensaje. Con el importe o la
 * nota escritos, cerrar pregunta antes de descartar.
 */
export function TransferDialog({ clubId, summary, partnerId: forPartnerId, onClose }: {
  clubId:     string;
  summary:    TreasurySummary;
  /** Desde la ficha de un socio: el socio ya puesto y el atajo de «guardar efectivo». */
  partnerId?: string;
  onClose:    () => void;
}) {
  const qc = useQueryClient();
  const formId = useId();
  const activePartners = summary.partners.filter((p) => p.active);
  const places = writablePlaces(summary.places, new Set(activePartners.map((p) => p.partnerId)));
  const placeOptions = places.map((p) => ({ value: placeKey(p), label: p.label }));

  const startShortcut: ShortcutId = forPartnerId ? "partner_keeps" : "cash_to_bank";
  const [shortcut, setShortcut] = useState<ShortcutId>(startShortcut);
  const [partnerId, setPartnerId] = useState(forPartnerId ?? activePartners[0]?.partnerId ?? "");
  const initial = applyShortcut(startShortcut, forPartnerId ?? "");
  const [fromKey, setFromKey] = useState(initial ? placeKey(initial.from) : "CASH");
  const [toKey, setToKey] = useState(initial ? placeKey(initial.to) : "BANK");
  const [date, setDate] = useState(summary.today);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [touched, setTouched] = useState(false);

  const choose = (id: ShortcutId, partner: string) => {
    setShortcut(id);
    setPartnerId(partner);
    const applied = applyShortcut(id, partner);
    if (!applied) return;
    setFromKey(placeKey(applied.from));
    setToKey(placeKey(applied.to));
  };
  const current = SHORTCUTS.find((s) => s.id === shortcut);

  const from: PlaceInput = parsePlaceKey(fromKey);
  const to: PlaceInput = parsePlaceKey(toKey);
  const cents = eurosToCents(amount);
  const labelOf = (key: string) => places.find((p) => placeKey(p) === key)?.label ?? "—";
  const problem = transferProblem(from, to);
  const errors = {
    date: isDayKey(date) && date >= summary.startDate && date <= summary.today ? undefined : DATE_ERROR,
    amount:
      cents !== null && cents >= 1 && cents <= TREASURY_MAX_CENTS ? undefined : "Escribe un importe válido (por ejemplo 120,00)",
    places: problem ?? undefined,
  };
  const invalid = Object.values(errors).some(Boolean);
  // Lo que guarda el socio, para no pedirle de vuelta más de lo que tiene
  const held = from.place === "PARTNER_HELD" ? summary.places.find((p) => placeKey(p) === fromKey)?.balanceCents ?? null : null;

  const save = useMutation({
    mutationFn: () =>
      treasuryService.transfers.create(clubId, {
        date,
        amountCents: cents as number,
        from,
        to,
        ...(note.trim() ? { note: note.trim() } : {}),
      }),
    onSuccess: () => {
      invalidateTreasury(qc, clubId);
      toast.success("Traspaso apuntado");
      onClose();
    },
    onError: (err: unknown) => toast.error(accountsErrorText(err)),
  });

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Mover dinero"
      size="lg"
      busy={save.isPending}
      dirty={amount !== "" || note !== ""}
      footer={<Footer formId={formId} busy={save.isPending} submit="Apuntar traspaso" onCancel={onClose} />}
    >
      <form
        id={formId}
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          setTouched(true);
          if (!invalid && !save.isPending) save.mutate();
        }}
      >
        <ChoiceCards
          label="¿Qué ha pasado?"
          value={shortcut}
          onValueChange={(id) => choose(id, partnerId || activePartners[0]?.partnerId || "")}
          options={SHORTCUTS.map((s) => ({
            value: s.id,
            label: s.label,
            hint: s.hint,
            disabled: s.needsPartner && activePartners.length === 0,
          }))}
          wrapHints
          hint={
            activePartners.length === 0
              ? "Para mover dinero de un socio, da de alta uno en Socios."
              : undefined
          }
        />
        {current?.needsPartner && activePartners.length > 0 && (
          <Field label="Socio">
            <Select
              value={partnerId}
              onChange={(e) => choose(shortcut, e.target.value)}
              options={activePartners.map((p) => ({ value: p.partnerId, label: p.name }))}
            />
          </Field>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="De dónde sale">
            <Select value={fromKey} onChange={(e) => setFromKey(e.target.value)} options={placeOptions} />
          </Field>
          <Field label="Adónde va">
            <Select value={toKey} onChange={(e) => setToKey(e.target.value)} options={placeOptions} />
          </Field>
        </div>
        {touched && errors.places && <p role="alert" className="text-sm text-danger">{errors.places}</p>}
        {held !== null && (
          <p className="text-sm text-muted-foreground">
            Ese socio guarda ahora {formatAmountCents(held)}: no puede devolver más de lo que guarda.
          </p>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Importe" error={touched ? errors.amount : undefined}>
            <MoneyInput value={amount} onValueChange={setAmount} />
          </Field>
          <DateField label="Fecha" value={date} onChange={setDate} min={summary.startDate} max={summary.today} />
        </div>
        {touched && errors.date && <p role="alert" className="text-sm text-danger">{errors.date}</p>}
        <Field label="Nota" optional>
          <Input value={note} maxLength={NOTE_MAX} onChange={(e) => setNote(e.target.value)} />
        </Field>

        {cents !== null && cents >= 1 && !problem && (
          <p role="status" className="rounded-lg bg-muted px-3 py-2 text-sm">
            Pasan <strong>{formatAmountCents(cents)}</strong> de {labelOf(fromKey)} a {labelOf(toKey)}.
          </p>
        )}
      </form>
    </Modal>
  );
}

// ── Cuadrar ──────────────────────────────────────────────────────────────────

/**
 * «Cuadrar» (Tesorería): se cuenta lo que hay de verdad en un sitio (caja,
 * banco, lo que guarda un socio o la cuenta de un socio) hasta hoy o hasta
 * ayer. Antes de confirmar se enseña lo que el panel tenía calculado y la
 * diferencia: al confirmar, ese día el saldo pasa a ser lo contado y los
 * siguientes parten de ahí. Los lugares de un socio de baja con saldo se pueden
 * cuadrar solo para saldarlos (acercarlos a 0, sin cruzarlo). Un cuadre anterior
 * al último de ese lugar lo rechaza el back, y se dice con su mensaje.
 */
export function CountDialog({ clubId, summary, initialKey = "CASH", onClose }: {
  clubId:      string;
  summary:     TreasurySummary;
  /** El lugar con el que se abre (el de la fila desde la que se pulsó). */
  initialKey?: string;
  onClose:     () => void;
}) {
  const qc = useQueryClient();
  const formId = useId();
  const activePartners = new Set(summary.partners.filter((p) => p.active).map((p) => p.partnerId));
  const places = countablePlaces(summary.places, activePartners);
  const [key, setKey] = useState(places.some((p) => placeKey(p) === initialKey) ? initialKey : "CASH");
  const [upTo, setUpTo] = useState<CountUpTo>("today");
  const [counted, setCounted] = useState("");
  const [note, setNote] = useState("");
  const [touched, setTouched] = useState(false);

  const ref = parsePlaceKey(key);
  const balance = summary.places.find((p) => placeKey(p) === key);
  const inactivePartner = ref.partnerId ? summary.partners.find((p) => p.partnerId === ref.partnerId && !p.active) : undefined;
  const day = countDay(upTo, summary.today);
  // Un día anterior al inicio no tiene extracto: vale 0 salvo que ese día ya se cuadrara
  const beforeStart = day < summary.startDate;

  // Hasta hoy, el saldo ya viene en el resumen; hasta ayer, es el cierre de ese día en el extracto
  const statement = useQuery({
    queryKey: treasuryQK.statement(clubId, { ...ref, from: day, to: day }),
    queryFn: () => treasuryService.statement(clubId, { ...ref, from: day, to: day }),
    enabled: upTo === "yesterday" && !beforeStart,
  });
  const computedCents: number | null =
    upTo === "today" ? balance?.balanceCents ?? null
    : beforeStart ? beforeStartBalance(balance?.lastCount ?? null, day)
    : statement.data?.started ? statement.data.closingCents : null;

  const countedCents = parseSignedCents(counted);
  const negativeOk = allowsNegativeCount(ref.place);
  const countedError =
    countedCents === null ? "Escribe lo que hay de verdad (por ejemplo 350,00)"
    : Math.abs(countedCents) > TREASURY_MAX_CENTS ? "Un cuadre llega como mucho a 100.000 €"
    : countedCents < 0 && !negativeOk ? "Aquí no puede haber menos de 0 €"
    : undefined;
  const diff = computedCents !== null && countedCents !== null && !countedError ? countDiffText(computedCents, countedCents) : null;

  const save = useMutation({
    mutationFn: () =>
      treasuryService.counts.create(clubId, {
        ...ref,
        upTo: day,
        countedCents: countedCents as number,
        ...(note.trim() ? { note: note.trim() } : {}),
      }),
    onSuccess: (done) => {
      invalidateTreasury(qc, clubId);
      toast.success(
        done.diffCents === 0
          ? "Cuadre guardado: no había diferencia"
          : `Cuadre guardado: el saldo se ha ajustado ${signedCents(done.diffCents)}`,
      );
      onClose();
    },
    onError: (err: unknown) => toast.error(accountsErrorText(err)),
  });

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Cuadrar"
      busy={save.isPending}
      dirty={counted !== "" || note !== ""}
      footer={<Footer formId={formId} busy={save.isPending} submit="Confirmar cuadre" disabled={!diff} onCancel={onClose} />}
    >
      <form
        id={formId}
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          setTouched(true);
          if (diff && !countedError && !save.isPending) save.mutate();
        }}
      >
        <Field label="Qué se cuenta">
          <Select
            value={key}
            onChange={(e) => setKey(e.target.value)}
            options={places.map((p) => ({
              value: placeKey(p),
              label: p.partnerId && !activePartners.has(p.partnerId) ? `${p.label} (de baja)` : p.label,
            }))}
          />
        </Field>
        {inactivePartner && balance && (
          <Banner tone="warning">{settleCountNote(inactivePartner.name, balance.balanceCents)}</Banner>
        )}

        <div>
          <span className="mb-1.5 block text-sm font-medium">Hasta cuándo</span>
          <Segmented
            label="Hasta cuándo"
            value={upTo}
            onValueChange={setUpTo}
            items={[{ value: "today", label: "Hasta hoy" }, { value: "yesterday", label: "Hasta ayer" }]}
          />
          <p className="mt-1.5 text-xs text-muted-foreground">
            Cuenta lo de {formatDayKey(day, DAY_LONG)} y los días anteriores. Si cuentas por la mañana, elige «hasta
            ayer» para no mezclar lo de hoy.
          </p>
        </div>

        <Field
          label="Lo que hay de verdad"
          error={(touched || counted !== "") && countedError ? countedError : undefined}
          hint={
            negativeOk
              ? ref.place === "BANK"
                ? "Si el banco está en descubierto, escríbelo en negativo (-120,00)."
                : "En negativo, si el club le debe al socio."
              : undefined
          }
        >
          <MoneyInput value={counted} onValueChange={setCounted} />
        </Field>
        <Field label="Nota" optional>
          <Input value={note} maxLength={NOTE_MAX} onChange={(e) => setNote(e.target.value)} />
        </Field>

        <div role="status" className="rounded-lg bg-muted px-3 py-2 text-sm">
          {computedCents === null ? (
            statement.isError ? (
              <span className="text-danger">No se pudo calcular lo que debería haber. Vuelve a intentarlo.</span>
            ) : (
              <span className="text-muted-foreground">Calculando…</span>
            )
          ) : (
            <dl className="space-y-0.5">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Calculado por el panel</dt>
                <dd className="font-medium tabular-nums">{formatAmountCents(computedCents)}</dd>
              </div>
              {countedCents !== null && !countedError && (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Lo que has contado</dt>
                  <dd className="font-medium tabular-nums">{formatAmountCents(countedCents)}</dd>
                </div>
              )}
              {diff && (
                <div className="flex justify-between gap-3 border-t border-border pt-1">
                  <dt>Diferencia</dt>
                  <dd className="font-semibold tabular-nums">{signedCents(diff.diffCents)}</dd>
                </div>
              )}
            </dl>
          )}
          {diff && (
            <p className="mt-1 text-xs text-muted-foreground">
              {diff.text}
              {diff.diffCents !== 0 && " Al confirmar, el saldo de ese día pasa a ser lo contado y la diferencia queda en el extracto."}
            </p>
          )}
        </div>
      </form>
    </Modal>
  );
}

// ── Saldar a un socio de baja ────────────────────────────────────────────────

/**
 * «Saldar a …»: el único sitio donde se salda a un socio dado de baja que aún
 * guarda dinero del club, tiene dinero suyo o al que el club le debe. Lo abren
 * «Saldar ahora» de Tesorería y el de Socios (decisión 5 del contrato). Se
 * salda de una cosa cada vez y con un traspaso: el efectivo que guarda vuelve a
 * la caja o al banco, lo que tiene del club pasa al banco o a la caja y, si el
 * club le debe, se le paga desde la caja o el banco. El back solo deja acercar
 * el saldo a 0, sin pasarse: aquí se avisa antes de mandarlo.
 */
export function SettleDialog({ clubId, summary, partnerId, onClose }: {
  clubId:    string;
  summary:   TreasurySummary;
  partnerId: string;
  onClose:   () => void;
}) {
  const partner = summary.partners.find((p) => p.partnerId === partnerId);
  const items = partner ? pendingSettlements(partner) : [];
  if (!partner || items.length === 0) {
    // Se saldó mientras estaba abierto (o desde otra pantalla): no hay nada que apuntar
    return (
      <Modal
        open
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        title={partner ? `Saldar a ${partner.name}` : "Saldar"}
        footer={<ModalFooter primary={<Button size="md" onClick={onClose}>Cerrar</Button>} />}
      >
        <p className="text-sm text-muted-foreground">No queda nada pendiente de saldar.</p>
      </Modal>
    );
  }
  return <SettleForm clubId={clubId} summary={summary} partner={partner} items={items} onClose={onClose} />;
}

function SettleForm({ clubId, summary, partner, items, onClose }: {
  clubId:  string;
  summary: TreasurySummary;
  partner: PartnerTreasury;
  items:   SettleItem[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const formId = useId();
  const [kind, setKind] = useState<SettleKind>(items[0].kind);
  const item = items.find((i) => i.kind === kind) ?? items[0];
  const [side, setSide] = useState<SettleSide>(defaultSettleSide(item.kind));
  const [amount, setAmount] = useState(centsToEurosInput(settleStartCents(item.cents)));
  const [date, setDate] = useState(summary.today);
  const [note, setNote] = useState("");

  // Otra cosa pendiente: su importe y su lado de siempre
  const choose = (next: SettleItem) => {
    setKind(next.kind);
    setSide(defaultSettleSide(next.kind));
    setAmount(centsToEurosInput(settleStartCents(next.cents)));
  };

  const cents = eurosToCents(amount);
  const { from, to } = settleTransfer(item, partner.partnerId, side);
  const labelOf = (ref: PlaceInput) => summary.places.find((p) => placeKey(p) === placeKey(ref))?.label ?? "—";
  const errors = {
    amount: settleAmountProblem(cents, item.cents) ?? undefined,
    date: isDayKey(date) && date >= summary.startDate && date <= summary.today ? undefined : DATE_ERROR,
  };
  const invalid = Object.values(errors).some(Boolean);
  const rest = cents !== null && !errors.amount ? item.cents - cents : null;
  const sideTitle = item.kind === "owed" ? "De dónde sale" : "Adónde va";

  const save = useMutation({
    mutationFn: () =>
      treasuryService.transfers.create(clubId, {
        date,
        amountCents: cents as number,
        from,
        to,
        ...(note.trim() ? { note: note.trim() } : {}),
      }),
    onSuccess: () => {
      invalidateTreasury(qc, clubId);
      toast.success("Traspaso apuntado");
      onClose();
    },
    onError: (err: unknown) => toast.error(accountsErrorText(err)),
  });

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={`Saldar a ${partner.name}`}
      description={`${partner.name} está de baja. Para dejarlo a cero, apunta lo que queda pendiente.`}
      busy={save.isPending}
      footer={<Footer formId={formId} busy={save.isPending} submit="Confirmar saldo" disabled={invalid} onCancel={onClose} />}
    >
      <form
        id={formId}
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!invalid && !save.isPending) save.mutate();
        }}
      >
        {items.length > 1 ? (
          <ChoiceCards
            label="¿Qué se salda?"
            hint="Se salda de una en una: apunta un traspaso por cada cosa pendiente."
            value={item.kind}
            onValueChange={(next) => {
              const picked = items.find((i) => i.kind === next);
              if (picked) choose(picked);
            }}
            options={items.map((i) => ({ value: i.kind, label: i.text }))}
            disabled={save.isPending}
          />
        ) : (
          <p className="rounded-lg bg-muted px-3 py-2 text-sm font-semibold">{item.text}</p>
        )}
        <p className="text-xs text-muted-foreground">{item.hint}</p>

        <div>
          <span className="mb-1.5 block text-sm font-medium">{sideTitle}</span>
          <Segmented
            label={sideTitle}
            value={side}
            onValueChange={setSide}
            items={[{ value: "CASH", label: "Caja" }, { value: "BANK", label: "Banco" }]}
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Importe" error={errors.amount}>
            <MoneyInput value={amount} onValueChange={setAmount} />
          </Field>
          <DateField label="Fecha" value={date} onChange={setDate} min={summary.startDate} max={summary.today} />
        </div>
        {errors.date && <p role="alert" className="text-sm text-danger">{errors.date}</p>}
        <Field label="Nota" optional>
          <Input value={note} maxLength={NOTE_MAX} onChange={(e) => setNote(e.target.value)} />
        </Field>

        {cents !== null && rest !== null && (
          <p role="status" className="rounded-lg bg-muted px-3 py-2 text-sm">
            Pasan <strong>{formatAmountCents(cents)}</strong> de {labelOf(from)} a {labelOf(to)}.{" "}
            {rest === 0 ? `Con esto, ${partner.name} queda saldado.` : `Quedarán ${formatAmountCents(rest)} por saldar.`}
          </p>
        )}
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <TriangleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          <span>Si no se va a saldar con dinero, cuadra ese lugar a 0 con «Cuadrar» y deja una nota que lo explique.</span>
        </p>
      </form>
    </Modal>
  );
}
