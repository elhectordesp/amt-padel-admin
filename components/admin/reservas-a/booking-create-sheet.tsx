"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { toast } from "@/lib/toast";
import { Banner } from "@/components/ui/banner";
import { Button, IconButton } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ChoiceCards, focusChoiceCards } from "@/components/ui/choice-cards";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { INPUT_CLASS, Input, MoneyInput, SearchInput } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { SeriesPreviewPanel } from "@/components/admin/booking-series-preview";
import { SeriesRepeatFields } from "@/components/admin/booking-series-repeat-fields";
import { BizumReceiverPicker } from "@/components/admin/payment/bizum-receiver-picker";
import { PersonPicker, type PersonPickerValue } from "@/components/admin/person-picker";
import type { BizumReceiver } from "@/components/admin/bizum-receiver";
import { customerQuickCreate, searchClubCustomers, type CustomerOption } from "@/lib/customer-search";
import { formatAmountCents } from "@/lib/format";
import { adminService } from "@/lib/services/admin";
import { bookingsQK, bookingsService } from "@/lib/services/bookings";
import type { SeriesPreview } from "@/lib/services/booking-series";
import { useClubAccounts } from "@/lib/use-accounts-enabled";
import { useBizumReceivers } from "@/lib/use-bizum-receivers";
import { useBookingCreate, useBookingSeriesCreate } from "@/lib/use-booking-create";
import { cn } from "@/lib/utils";
import {
  MIN_LSPA,
  buildBookingCreatePayload,
  hasStarted,
  lspaRangeError,
  type BookingCreateMode,
} from "@/lib/utils/booking-create-payload";
import {
  buildSeriesPlan,
  createButtonLabel,
  createdCount,
  defaultSeriesEndDate,
  everyWeekdayText,
  isoWeekday,
  seriesEndDateError,
  seriesMaxEndDate,
  seriesRangeLabel,
  seriesSlotLabel,
} from "@/lib/utils/booking-series";
import { PAYMENT_METHOD_OPTIONS, centsToEurosInput, eurosToCents, type CounterPaymentMethod } from "@/lib/utils/payment-methods";
import { zonedDayKey, zonedTime } from "@/lib/utils/time-zone";
import type { Player } from "@/types";

/** Con qué se abre «Nueva reserva»: desde un hueco, la pista, el día y la hora. */
export interface BookingCreateInitial {
  courtId?: string;
  /** `AAAA-MM-DD`. */
  date?: string;
  /** El inicio del hueco elegido, ISO UTC. */
  startsAt?: string;
}

/** «Cobrada ahora»: sin cobrar (por defecto) o el método con el que ya se ha cobrado. */
type PayChoice = "NONE" | CounterPaymentMethod;

const PAY_OPTIONS: { value: PayChoice; label: string }[] = [
  { value: "NONE", label: "Sin cobrar" },
  ...PAYMENT_METHOD_OPTIONS.map((o) => ({ value: o.value, label: o.label })),
];

const MODE_OPTIONS: { value: BookingCreateMode; label: string; hint: string }[] = [
  { value: "PHONE", label: "Por teléfono", hint: "Solo el cliente, sin lista de jugadores" },
  { value: "PLAYERS", label: "Con jugadores", hint: "Jugadores de la app o invitados" },
  { value: "OPEN", label: "Abierta", hint: "Abierta a otros jugadores de la app" },
];

/** Lo que falta o está mal al pulsar «Crear reserva», cada cosa junto a su campo. */
interface Errors {
  slot?: string;
  lspa?: string;
  players?: string;
  amount?: string;
  receiver?: string;
}

/**
 * «Nueva reserva» en A (contrato de R2a, E3-4): lo mismo que el alta de hoy
 * (pista, fecha, duración y hueco libre; por teléfono, con jugadores o abierta;
 * el cliente con `PersonPicker`; fija y competitiva) sobre los mismos
 * hooks (`useBookingCreate`, `useBookingSeriesCreate`) y el mismo cuerpo
 * (`buildBookingCreatePayload`). Panel lateral en el PC y hoja inferior en el
 * móvil (`Modal`), con el pie a la vista también con el teclado abierto.
 *
 * Cambia «Cobrada ahora»: son tarjetas, «Sin cobrar» por defecto, Efectivo,
 * Tarjeta, Bizum, Transferencia y Otro, con el importe debajo al elegir un
 * método. Cobrar al crear es un toque con cualquier método. Con Cuentas, el
 * Bizum pregunta a qué móvil llegó y lo manda (`payNow.bizumPartnerId`).
 *
 * «Crear reserva» siempre está activo: si falta algo, lo dice junto al campo y
 * lleva allí el foco. Al crear no hay «Deshacer»: se cancela desde la ficha.
 *
 * Se monta al abrirse: lo elegido en la rejilla (`initial`) se lee al montar.
 */
export function BookingCreateSheet({
  clubId,
  timeZone,
  initial,
  onClose,
}: {
  clubId: string;
  /** La zona del club: en ella van el día y las horas. */
  timeZone: string;
  initial?: BookingCreateInitial;
  onClose: () => void;
}) {
  const [pickedCourtId, setCourtId] = useState(initial?.courtId ?? "");
  const [date, setDate] = useState(() => initial?.date ?? zonedDayKey(new Date(), timeZone));
  const [wantedDuration, setDuration] = useState(90);
  // La hora pedida (ISO UTC): la del hueco o la elegida aquí. Se conserva al
  // cambiar de pista o de duración; vale si sigue siendo un hueco libre
  const [wantedStartsAt, setWantedStartsAt] = useState(initial?.startsAt ?? "");
  const [mode, setMode] = useState<BookingCreateMode>("PHONE");
  const [isCompetitive, setIsCompetitive] = useState(false);
  const [notes, setNotes] = useState("");
  const [minLspa, setMinLspa] = useState("");
  const [maxLspa, setMaxLspa] = useState("");
  const [players, setPlayers] = useState<Player[]>([]);
  const [guests, setGuests] = useState<{ guestName: string }[]>([]);
  const [guestDraft, setGuestDraft] = useState("");
  const [person, setPerson] = useState<PersonPickerValue<CustomerOption>>(null);
  // Una reserva es de un cliente del club: este selector no admite nombres sin ficha
  const customer = person?.kind === "customer" ? person.customer : null;
  const [skipPlayerNotices, setSkipPlayerNotices] = useState(false);
  const [payChoice, setPayChoice] = useState<PayChoice>("NONE");
  // El importe cobrado, en euros; sin tocar, el precio del hueco
  const [payAmount, setPayAmount] = useState<string | null>(null);
  const [receiver, setReceiver] = useState<BizumReceiver>(undefined);
  const [repeat, setRepeat] = useState(false);
  const [until, setUntil] = useState<string | null>(null);
  const [preview, setPreview] = useState<SeriesPreview | null>(null);
  const [seriesError, setSeriesError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Errors>({});

  const accounts = useClubAccounts(clubId);
  const receivers = useBizumReceivers(clubId);

  const courtsQuery = useQuery({
    queryKey: ["admin-courts", clubId],
    queryFn: () => adminService.courts.list(clubId),
  });
  const courts = useMemo(() => (courtsQuery.data ?? []).filter((c) => c.active), [courtsQuery.data]);
  // Sin pista elegida, la primera
  const courtId = pickedCourtId || courts[0]?.id || "";
  const court = courts.find((c) => c.id === courtId);

  const durationsQuery = useQuery({
    queryKey: bookingsQK.courtDurations(clubId, courtId),
    queryFn: () => bookingsService.courtDurations.list(clubId, courtId),
    enabled: !!courtId,
  });
  const durations = useMemo(() => {
    const list = (durationsQuery.data ?? []).map((d) => d.minutes).sort((a, b) => a - b);
    return list.length > 0 ? list : [60, 90];
  }, [durationsQuery.data]);
  // Si la pista no admite la duración elegida, la primera que admite
  const duration = durations.includes(wantedDuration) ? wantedDuration : durations[0];

  // Huecos libres de la pista, el día y la duración, con el precio del cliente (si es socio)
  const availabilityKey = bookingsQK.availability(clubId, courtId, date, duration, customer?.id);
  const availabilityQuery = useQuery({
    queryKey: availabilityKey,
    // Al elegir o quitar el cliente solo cambia el precio: los huecos de antes siguen a la vista
    placeholderData: (previous, previousQuery) =>
      previousQuery && previousQuery.queryKey.slice(0, -1).join("|") === availabilityKey.slice(0, -1).join("|")
        ? previous
        : undefined,
    queryFn: () =>
      bookingsService.availability({ clubId, date, duration, ...(customer ? { clubCustomerId: customer.id } : {}) }),
    enabled: !!courtId && !!date,
  });
  const slots = useMemo(() => (availabilityQuery.data ?? []).filter((s) => s.courtId === courtId), [availabilityQuery.data, courtId]);
  const startsAt = slots.some((s) => s.startsAt === wantedStartsAt) ? wantedStartsAt : "";
  const pickedSlot = slots.find((s) => s.startsAt === startsAt);
  const started = hasStarted(startsAt);
  const slotsSettled = availabilityQuery.isSuccess && !availabilityQuery.isFetching && durations.includes(duration);
  const unavailableNotice =
    wantedStartsAt && !startsAt && slotsSettled
      ? `A las ${zonedTime(wantedStartsAt, timeZone)} no hay hueco de ${duration} min en ${court?.name ?? "esta pista"}.`
      : null;

  // Una fija: solo por teléfono, con cliente y con una hora que aún no ha empezado
  const canRepeat = mode === "PHONE" && !!customer;
  const repeatBlocked = started ? "Esa hora ya ha empezado: no se puede repetir." : null;
  const repeatOn = repeat && canRepeat && !repeatBlocked;
  const startDay = startsAt ? zonedDayKey(startsAt, timeZone) : date;
  const untilValue = until ?? defaultSeriesEndDate(startDay);
  const untilError = repeatOn ? seriesEndDateError(startDay, untilValue) : null;
  const startTime = startsAt ? zonedTime(startsAt, timeZone) : "";

  // Cobrada ahora: solo con importe y sin fija (una fija se cobra cada fecha a su tiempo)
  const canPayNow = !repeatOn && !!pickedSlot && pickedSlot.priceCents > 0;
  const payMethod = canPayNow && payChoice !== "NONE" ? payChoice : null;
  const payAmountText = payAmount ?? centsToEurosInput(pickedSlot?.priceCents ?? 0);
  // Con Cuentas, el Bizum pregunta a qué móvil llegó: hasta tener los socios, no se ofrece
  const asksReceiver = accounts.on && receivers !== undefined;
  const payOptions = PAY_OPTIONS.filter((o) => o.value !== "BIZUM" || !accounts.on || receivers !== undefined);

  const maxPlayers = court?.type === "SINGLES" ? 2 : 4;
  const companions = players.length + guests.length;

  const create = useBookingCreate({ onCreated: onClose });
  const series = useBookingSeriesCreate(clubId, {
    onPreview: (result) => {
      setSeriesError(null);
      setPreview(result);
    },
    onError: setSeriesError,
    onCreated: onClose,
  });
  const busy = create.isPending || series.preview.isPending || series.create.isPending;
  const dirty =
    !!customer || notes.trim() !== "" || players.length > 0 || guests.length > 0 || payChoice !== "NONE" || repeat || mode !== "PHONE";

  const seriesPlan = repeatOn
    ? buildSeriesPlan({ courtId, clubCustomerId: customer?.id, startDate: startDay, endDate: untilValue, startTime, durationMinutes: duration })
    : null;

  const ids = { slot: "nueva-reserva-hora", lspa: "nueva-reserva-lspa", amount: "nueva-reserva-importe", receiver: "nueva-reserva-bizum", players: "nueva-reserva-jugadores" };

  /** «Crear reserva» (o «Ver fechas» de una fija): si falta algo, el error junto al campo y el foco ahí. */
  const submit = () => {
    if (busy) return;
    const next: Errors = {};
    if (!startsAt) next.slot = "Elige una hora libre";
    else if (mode === "OPEN" && started) next.slot = "Esa hora ya ha empezado: no se puede abrir a otros jugadores. Elige otro modo.";
    const lspa = mode === "OPEN" ? lspaRangeError(minLspa, maxLspa) : null;
    if (lspa) next.lspa = lspa;
    if (mode === "PLAYERS" && companions > maxPlayers) next.players = `En esta pista caben ${maxPlayers} jugadores: quita alguno`;
    if (payMethod && eurosToCents(payAmountText) === null) next.amount = "Escribe un importe válido (por ejemplo 12,50)";
    if (payMethod === "BIZUM" && asksReceiver && receiver === undefined) next.receiver = "Elige a qué móvil llegó";
    setErrors(next);

    if (next.slot) return document.getElementById(ids.slot)?.focus();
    if (next.lspa) return document.getElementById(ids.lspa)?.focus();
    if (next.players) return document.getElementById(ids.players)?.focus();
    if (next.amount) return document.getElementById(ids.amount)?.focus();
    if (next.receiver) return focusChoiceCards(ids.receiver);
    if (untilError) return;

    if (seriesPlan) {
      series.preview.mutate(seriesPlan);
      return;
    }
    create.mutate(
      buildBookingCreatePayload({
        courtId,
        startsAt,
        durationMinutes: duration,
        mode,
        isCompetitive,
        started,
        notes,
        clubCustomerId: customer?.id ?? null,
        skipPlayerNotices,
        repeat: repeatOn,
        payNow: payMethod
          ? {
              method: payMethod,
              amountCents: eurosToCents(payAmountText),
              ...(payMethod === "BIZUM" && asksReceiver && receiver !== undefined ? { bizumPartnerId: receiver } : {}),
            }
          : null,
        slotPriceCents: pickedSlot?.priceCents ?? 0,
        minLspa,
        maxLspa,
        players,
        guests,
      }),
    );
  };

  const addPlayer = (p: Player) => {
    if (companions >= maxPlayers) {
      toast.info(`Máximo ${maxPlayers} jugadores en esta pista`);
      return;
    }
    if (!players.some((x) => x.id === p.id)) setPlayers((prev) => [...prev, p]);
  };
  const addGuest = () => {
    const name = guestDraft.trim();
    if (!name) return;
    if (companions >= maxPlayers) {
      toast.info(`Máximo ${maxPlayers} jugadores en esta pista`);
      return;
    }
    setGuests((prev) => [...prev, { guestName: name }]);
    setGuestDraft("");
  };

  // Segundo paso de una fija: cada fecha con su estado y el total
  if (preview && seriesPlan) {
    const n = createdCount(preview.totals);
    return (
      <Modal
        open
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        title="Reserva fija"
        description="Revisa las fechas antes de crearlas"
        variant="panel"
        busy={busy}
        footer={
          <ModalFooter
            secondary={
              <Button
                variant="secondary"
                size="md"
                disabled={busy}
                onClick={() => {
                  setPreview(null);
                  setSeriesError(null);
                }}
              >
                Atrás
              </Button>
            }
            primary={
              <Button
                size="md"
                loading={series.create.isPending}
                disabled={n === 0}
                onClick={() => series.create.mutate({ ...seriesPlan, ...(notes.trim() ? { notes: notes.trim() } : {}) })}
              >
                {createButtonLabel(n)}
              </Button>
            }
          />
        }
      >
        <div className="text-sm">
          <p className="font-semibold">{customer?.name ?? "Cliente"}</p>
          <p className="text-muted-foreground">
            {seriesSlotLabel({ weekday: preview.weekday, startTime, durationMinutes: duration })}
            {court ? ` · ${court.name}` : ""}
          </p>
          <p className="text-muted-foreground">{seriesRangeLabel({ startDate: startDay, endDate: untilValue })}</p>
        </div>
        <SeriesPreviewPanel
          preview={preview}
          emptyHint="Ninguna de las fechas está libre. Vuelve atrás y prueba con otra hora, otra pista o más semanas."
        />
        {seriesError && <Banner tone="danger">{seriesError}</Banner>}
      </Modal>
    );
  }

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Nueva reserva"
      description="Por teléfono, en el mostrador o abierta a otros jugadores"
      variant="panel"
      busy={busy}
      dirty={dirty}
      footer={
        <ModalFooter
          secondary={
            <Button variant="secondary" size="md" onClick={onClose} disabled={busy}>
              Cancelar
            </Button>
          }
          primary={
            <Button size="md" loading={busy} loadingLabel={repeatOn ? "Buscando fechas…" : "Creando…"} onClick={submit}>
              {repeatOn ? "Ver fechas" : "Crear reserva"}
            </Button>
          }
        />
      }
    >
      <form
        noValidate
        aria-busy={busy || undefined}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="space-y-5"
      >
        <Field label="Pista">
          <Select
            value={courtId}
            onChange={(e) => setCourtId(e.target.value)}
            options={courts.map((c) => ({ value: c.id, label: c.name }))}
            placeholder={courts.length === 0 ? "Sin pistas activas" : undefined}
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <DateField
            label="Fecha"
            value={date}
            onChange={(day) => {
              // Borrar la fecha no lleva a ningún día: se queda la que había
              if (!day) return;
              setDate(day);
              setWantedStartsAt("");
            }}
          />
          <Field label="Duración">
            <Select
              value={String(duration)}
              onChange={(e) => setDuration(Number(e.target.value))}
              options={durations.map((m) => ({ value: String(m), label: `${m} min` }))}
            />
          </Field>
        </div>

        <Field
          label="Hora de inicio"
          id={ids.slot}
          error={errors.slot}
          hint={pickedSlot ? slotHint(pickedSlot.priceCents, pickedSlot.priceBreakdown.extras.map((x) => x.name)) : undefined}
        >
          {availabilityQuery.isLoading ? (
            <p className="text-sm text-muted-foreground">Buscando huecos…</p>
          ) : availabilityQuery.isError ? (
            // El motivo real (un club sin activar, sin reservas…), no un «sin huecos» que engaña
            <Banner tone="danger">
              {availabilityQuery.error instanceof Error && availabilityQuery.error.message
                ? availabilityQuery.error.message
                : "No se pudieron cargar los huecos."}
            </Banner>
          ) : slots.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sin huecos libres para esta pista, fecha y duración.</p>
          ) : (
            <Select
              value={startsAt}
              onChange={(e) => {
                setWantedStartsAt(e.target.value);
                setErrors((prev) => ({ ...prev, slot: undefined }));
              }}
              placeholder="Elige una hora…"
              options={slots.map((s) => ({ value: s.startsAt, label: s.startsAtLocal }))}
            />
          )}
        </Field>
        {unavailableNotice && <Banner tone="warning">{unavailableNotice}</Banner>}

        <ChoiceCards<BookingCreateMode>
          label="Cómo se reserva"
          value={mode}
          onValueChange={(m) => {
            setMode(m);
            setErrors((prev) => ({ ...prev, slot: undefined, lspa: undefined, players: undefined }));
          }}
          options={MODE_OPTIONS.map((o) =>
            o.value === "OPEN" && started ? { ...o, hint: "No se puede: el partido ya ha empezado", disabled: true } : o,
          )}
          columns={3}
        />

        {mode === "OPEN" && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Nivel mínimo" optional id={ids.lspa} error={errors.lspa}>
              <Input type="number" inputMode="numeric" step={1} min={MIN_LSPA} value={minLspa} onChange={(e) => setMinLspa(e.target.value)} />
            </Field>
            <Field label="Nivel máximo" optional>
              <Input type="number" inputMode="numeric" step={1} min={MIN_LSPA} value={maxLspa} onChange={(e) => setMaxLspa(e.target.value)} />
            </Field>
          </div>
        )}

        {mode === "PLAYERS" && (
          <section aria-label="Jugadores" className="space-y-3 rounded-lg border border-border p-3">
            <p id={ids.players} tabIndex={-1} className={cn("text-sm outline-none", errors.players ? "text-danger" : "text-muted-foreground")}>
              Jugadores: {companions}/{maxPlayers}
              {errors.players && ` · ${errors.players}`}
            </p>
            {(players.length > 0 || guests.length > 0) && (
              <ul className="space-y-1">
                {players.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 text-sm">
                    <span className="min-w-0 truncate font-semibold">{p.name}</span>
                    <IconButton
                      label={`Quitar a ${p.name}`}
                      icon={X}
                      size="sm"
                      onClick={() => setPlayers((prev) => prev.filter((x) => x.id !== p.id))}
                    />
                  </li>
                ))}
                {guests.map((g, i) => (
                  <li key={`invitado-${i}`} className="flex items-center justify-between gap-2 text-sm">
                    <span className="min-w-0 truncate">
                      {g.guestName} <span className="text-muted-foreground">(invitado)</span>
                    </span>
                    <IconButton
                      label={`Quitar a ${g.guestName}`}
                      icon={X}
                      size="sm"
                      onClick={() => setGuests((prev) => prev.filter((_, j) => j !== i))}
                    />
                  </li>
                ))}
              </ul>
            )}
            {companions < maxPlayers && (
              <>
                <PlayerSearch onPick={addPlayer} />
                <div className="flex items-end gap-2">
                  <Field label="Invitado por nombre" className="flex-1">
                    <Input
                      value={guestDraft}
                      onChange={(e) => setGuestDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addGuest();
                        }
                      }}
                    />
                  </Field>
                  <IconButton label="Añadir invitado" icon={Plus} variant="secondary" onClick={addGuest} disabled={!guestDraft.trim()} />
                </div>
              </>
            )}
          </section>
        )}

        <PersonPicker<CustomerOption>
          label="Cliente"
          value={person}
          onChange={setPerson}
          search={(q) => searchClubCustomers(clubId, q)}
          quickCreate={customerQuickCreate(clubId)}
        />

        {canRepeat && (
          <SeriesRepeatFields
            checked={repeatOn}
            onCheckedChange={(on) => {
              setRepeat(on);
              setSeriesError(null);
            }}
            blockedReason={repeatBlocked}
            until={untilValue}
            onUntilChange={(day) => {
              setUntil(day);
              setSeriesError(null);
            }}
            min={startDay}
            max={seriesMaxEndDate(startDay)}
            whenText={`${everyWeekdayText(isoWeekday(startDay))} a las ${startTime || "la hora elegida"}`}
            error={untilError ?? seriesError}
          />
        )}

        {canPayNow && (
          <div className="space-y-3">
            <ChoiceCards<PayChoice>
              label="Cobrada ahora"
              value={payChoice}
              onValueChange={(v) => {
                setPayChoice(v);
                setErrors((prev) => ({ ...prev, amount: undefined, receiver: undefined }));
              }}
              options={payOptions}
              columns={3}
            />
            {payMethod && (
              <Field label="Importe cobrado" id={ids.amount} error={errors.amount}>
                <MoneyInput
                  value={payAmountText}
                  onValueChange={(text) => {
                    setPayAmount(text);
                    setErrors((prev) => ({ ...prev, amount: undefined }));
                  }}
                />
              </Field>
            )}
            {payMethod === "BIZUM" && asksReceiver && receivers && (
              <BizumReceiverPicker
                id={ids.receiver}
                partners={receivers}
                value={receiver}
                onValueChange={(r) => {
                  setReceiver(r);
                  setErrors((prev) => ({ ...prev, receiver: undefined }));
                }}
                error={errors.receiver}
              />
            )}
          </div>
        )}

        {!repeatOn && (
          <div className="space-y-1">
            <Checkbox
              label="Partido competitivo (puntúa en el ranking)"
              checked={isCompetitive && !started}
              onCheckedChange={setIsCompetitive}
              disabled={started}
            />
            {started && (
              <p className="text-xs text-muted-foreground">
                Esa hora ya ha empezado: se apunta como registro de la pista y su resultado no puntúa.
              </p>
            )}
          </div>
        )}
        {!repeatOn && <Checkbox label="No avisar al jugador" checked={skipPlayerNotices} onCheckedChange={setSkipPlayerNotices} />}

        <Field label="Notas" optional>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={repeatOn ? 500 : undefined}
            rows={2}
            className={cn(INPUT_CLASS, "h-auto py-2")}
          />
        </Field>
      </form>
    </Modal>
  );
}

/** «20,00 € · incluye Luz»: el precio del hueco elegido y lo que incluye. */
function slotHint(priceCents: number, extras: string[]): string {
  return extras.length > 0 ? `${formatAmountCents(priceCents)} · incluye ${extras.join(", ")}` : formatAmountCents(priceCents);
}

/** Buscar jugadores de la app por nombre o email (como el alta de hoy, con un respiro de 250 ms). */
function PlayerSearch({ onPick }: { onPick: (p: Player) => void }) {
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setDebounced(q.trim()), 250);
    return () => clearTimeout(id);
  }, [q]);
  const query = useQuery({
    queryKey: ["players-search", debounced],
    queryFn: () => adminService.players.search(debounced),
    enabled: debounced.length >= 2,
    staleTime: 30_000,
  });
  const results = (query.data ?? []).slice(0, 8);

  return (
    <div className="space-y-2">
      <SearchInput label="Buscar jugador de la app" placeholder="Nombre o email…" value={q} onValueChange={setQ} />
      {debounced.length >= 2 &&
        (query.isLoading ? (
          <p className="text-sm text-muted-foreground">Buscando…</p>
        ) : results.length === 0 ? (
          <p className="text-sm text-muted-foreground">Sin resultados</p>
        ) : (
          <ul aria-label="Jugadores encontrados" className="divide-y divide-border rounded-lg border border-border">
            {results.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => {
                    onPick(p);
                    setQ("");
                    setDebounced("");
                  }}
                  className="flex min-h-(--row-h) w-full items-center gap-2 px-3 text-left text-sm pointer-fine:hover:bg-surface-muted"
                >
                  <span className="font-semibold">{p.name}</span>
                  {p.email && <span className="truncate text-muted-foreground">{p.email}</span>}
                </button>
              </li>
            ))}
          </ul>
        ))}
    </div>
  );
}
