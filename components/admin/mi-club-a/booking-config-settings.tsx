"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { BookingRulesCard } from "@/components/admin/booking-rules-card";
import { ErrorState } from "@/components/admin/error-state";
import { ClubOnlyPage, SettingsLoading } from "@/components/admin/mi-club-a/settings-states";
import { SettingsPage } from "@/components/shell/settings-nav";
import { ActionBar } from "@/components/ui/action-bar";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCount } from "@/lib/format";
import { bookingsService, bookingsQK } from "@/lib/services/bookings";
import { useClubAccess } from "@/lib/use-club-access";
import { useLeaveGuard } from "@/lib/use-leave-guard";
import { useRole, isClub } from "@/lib/use-role";
import { rulesError } from "@/lib/utils/booking-rules";
import type { ClubBookingConfig } from "@/types/bookings";

const TITLE = "Reglas de reserva";

/** Lo que esta pantalla edita de la configuración del módulo de reservas (el resto no se toca). */
const KEYS = [
  "cancellationWindowHours",
  "minBookingAheadMinutes",
  "maxBookingAheadDays",
  "strictModeEnabled",
  "strictFrom",
  "strictTo",
  "advanceRuleEnabled",
  "advanceRuleFrom",
  "advanceRuleTo",
  "advanceRuleMinutes",
  "openMatchEnabled",
  "openMatchMinPlayers",
  "openMatchAdminWarnHoursBefore",
  "openMatchAutoCancelHoursBefore",
  "resultEntryWindowDays",
  "resultMaxExtensions",
  "autoAcceptThreshold",
  "allowGuestPlayers",
  "welcomeMessageMarkdown",
  "notifyAdminViaPush",
  "notifyAdminViaEmail",
  "memberDiscountPercent",
] as const satisfies readonly (keyof ClubBookingConfig)[];

type FormState = Pick<ClubBookingConfig, (typeof KEYS)[number]>;

const pick = (config: ClubBookingConfig): FormState =>
  Object.fromEntries(KEYS.map((k) => [k, config[k]])) as FormState;

/** Un mensaje vacío y sin mensaje son lo mismo a efectos de «¿ha cambiado algo?». */
const norm = (v: unknown) => (v === null ? "" : v);
const changedKeys = (a: FormState, b: FormState) => KEYS.filter((k) => norm(a[k]) !== norm(b[k]));

function errorMessage(err: unknown): string {
  return (
    (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
    (err as Error)?.message ??
    "Error"
  );
}

/**
 * /mi-club/reservas/configuracion en el diseño nuevo (R5 E1, T4): cancelación y antelación, reglas
 * de reserva, partidos abiertos, resultados, social, socios, mensaje de bienvenida y avisos al
 * equipo. Un borrador de todo con un solo «Guardar» en el pie fijo y aviso al salir con cambios.
 * La misma petición que antes (`config.update` con los campos de arriba, validando antes las
 * reglas con `rulesError`).
 */
export function BookingConfigSettings() {
  const qc = useQueryClient();
  const { role, clubId } = useRole();
  // Quien solo lee la configuración la ve, sin «Guardar» y con los campos fijos
  const canWrite = useClubAccess().can("settings", "write");
  const enabled = !!clubId && isClub(role);

  const query = useQuery({
    queryKey: bookingsQK.config(clubId ?? ""),
    queryFn: () => bookingsService.config.get(clubId!),
    enabled,
  });
  const saved = query.data ? pick(query.data) : null;

  // Lo escrito encima de lo guardado (sin borrador: nada tocado)
  const [draft, setDraft] = useState<FormState | null>(null);
  const form = draft ?? saved;
  const changes = draft && saved ? changedKeys(draft, saved).length : 0;
  const dirty = canWrite && changes > 0;
  const leaveGuard = useLeaveGuard(dirty);

  const save = useMutation({
    mutationFn: () => {
      const problem = rulesError(draft!);
      if (problem) throw new Error(problem);
      return bookingsService.config.update(clubId!, draft!);
    },
    onSuccess: async () => {
      toast.success("Configuración guardada");
      // Se espera a lo guardado antes de soltar el borrador: no hay un parpadeo con lo viejo
      await qc.invalidateQueries({ queryKey: bookingsQK.config(clubId!) });
      setDraft(null);
    },
    onError: (err: unknown) => toast.error(errorMessage(err)),
  });

  if (role === null) return <SettingsLoading title={TITLE} />;
  if (!enabled) return <ClubOnlyPage title={TITLE} />;

  const set = <K extends keyof FormState>(key: K, val: FormState[K]) => {
    if (form) setDraft({ ...form, [key]: val });
  };

  return (
    <SettingsPage
      title={TITLE}
      subtitle="Cancelación, antelación, partidos abiertos, resultados y avisos de las reservas del club."
    >
      <div className="space-y-4">
        {!canWrite && (
          <Banner tone="info">Puedes ver la configuración, pero tu rol no permite cambiarla.</Banner>
        )}

        {query.isLoading ? (
          <Skeleton variant="block" />
        ) : query.isError || !form ? (
          <ErrorState message="No se pudo cargar la configuración de reservas." onRetry={() => void query.refetch()} />
        ) : (
          <fieldset disabled={!canWrite} className="min-w-0 space-y-4">
            <Card title="Cancelación y antelación">
              <div className="space-y-5">
                <NumberSetting
                  label="Horas para cancelar sin coste"
                  value={form.cancellationWindowHours}
                  onChange={(v) => set("cancellationWindowHours", v)}
                  min={1}
                  max={48}
                  hint="Si el jugador cancela con menos antelación, el club puede cobrarle la pista (el cobro se hace fuera de la app)."
                />
                <NumberSetting
                  label="Antelación mínima para reservar (minutos)"
                  value={form.minBookingAheadMinutes}
                  onChange={(v) => set("minBookingAheadMinutes", v)}
                  min={0}
                  max={240}
                  hint="Margen para que el club prepare la pista. Ej.: con 60, no se puede reservar una pista que empiece en menos de 1 hora."
                />
                <NumberSetting
                  label="Antelación máxima para reservar (días)"
                  value={form.maxBookingAheadDays}
                  onChange={(v) => set("maxBookingAheadDays", v)}
                  min={1}
                  max={60}
                />
              </div>
            </Card>

            <BookingRulesCard
              value={form}
              disabled={!canWrite}
              onChange={(patch) => setDraft({ ...form, ...patch })}
            />

            <Card title="Partidos abiertos">
              <div className="space-y-5">
                <BoolSetting
                  label="Permitir partidos abiertos en el club"
                  value={form.openMatchEnabled}
                  disabled={!canWrite}
                  onChange={(v) => set("openMatchEnabled", v)}
                  hint="Si desactivas, los partidos abiertos no se podrán crear ni unirse en ninguna franja de tu club."
                />
                <NumberSetting
                  label="Mínimo de jugadores para que el partido salga adelante"
                  value={form.openMatchMinPlayers}
                  onChange={(v) => set("openMatchMinPlayers", v)}
                  min={2}
                  max={4}
                />
                <NumberSetting
                  label="Horas antes del partido para avisar al club si no se llena"
                  value={form.openMatchAdminWarnHoursBefore}
                  onChange={(v) => set("openMatchAdminWarnHoursBefore", v)}
                  min={1}
                  max={72}
                />
                <NumberSetting
                  label="Horas antes del partido para cancelarlo solo si no se llena (0 = no cancelar)"
                  value={form.openMatchAutoCancelHoursBefore}
                  onChange={(v) => set("openMatchAutoCancelHoursBefore", v)}
                  min={0}
                  max={48}
                />
              </div>
            </Card>

            <Card title="Resultados">
              <div className="space-y-5">
                <NumberSetting
                  label="Días para introducir el resultado"
                  value={form.resultEntryWindowDays}
                  onChange={(v) => set("resultEntryWindowDays", v)}
                  min={1}
                  max={7}
                />
                <NumberSetting
                  label="Máximo de extensiones permitidas"
                  value={form.resultMaxExtensions}
                  onChange={(v) => set("resultMaxExtensions", v)}
                  min={0}
                  max={5}
                  hint="Si alguien cambia el resultado cerca del último día permitido, el plazo se alarga 1 día (hasta este máximo)."
                />
              </div>
            </Card>

            <Card title="Social">
              <div className="space-y-5">
                <NumberSetting
                  label="Partidos jugados juntos para aceptar invitaciones automáticamente"
                  value={form.autoAcceptThreshold}
                  onChange={(v) => set("autoAcceptThreshold", v)}
                  min={0}
                  max={20}
                  hint="Si dos jugadores ya han jugado N partidos juntos, sus invitaciones futuras se aceptan solas."
                />
                <BoolSetting
                  label="Permitir invitados sin cuenta AMT"
                  value={form.allowGuestPlayers}
                  disabled={!canWrite}
                  onChange={(v) => set("allowGuestPlayers", v)}
                  hint="Útil cuando vienen amigos de fuera. Los invitados no cuentan para las estadísticas del ranking."
                />
              </div>
            </Card>

            <Card title="Socios">
              <NumberSetting
                label="Descuento para socios (%)"
                value={form.memberDiscountPercent}
                onChange={(v) => set("memberDiscountPercent", v)}
                min={0}
                max={100}
                hint="Los clientes marcados como socios pagan este porcentaje menos al reservar. No se suma a las ofertas: se aplica el mayor de los dos. 0 = sin descuento."
              />
            </Card>

            <Card title="Mensaje de bienvenida">
              <Field label="Mensaje" optional hint="Lo verá el jugador la primera vez que reserve en tu club.">
                <Textarea
                  rows={4}
                  value={form.welcomeMessageMarkdown ?? ""}
                  onChange={(e) => set("welcomeMessageMarkdown", e.target.value)}
                />
              </Field>
            </Card>

            <Card title="Avisos al equipo">
              <div className="space-y-5">
                <BoolSetting
                  label="Avisos push al equipo"
                  value={form.notifyAdminViaPush}
                  disabled={!canWrite}
                  onChange={(v) => set("notifyAdminViaPush", v)}
                  hint="Avisa al móvil de propietario, gestor y recepción (reservas) y de propietario, gestor y torneos (inscripciones). La campana del panel siempre avisa."
                />
                <BoolSetting
                  label="Email al equipo (solo anulaciones)"
                  value={form.notifyAdminViaEmail}
                  disabled={!canWrite}
                  onChange={(v) => set("notifyAdminViaEmail", v)}
                  hint="Cuando un jugador anula una reserva, a las cuentas del equipo con el email verificado."
                />
              </div>
            </Card>
          </fieldset>
        )}

        <ActionBar
          visible={dirty}
          status={formatCount(changes, "cambio sin guardar", "cambios sin guardar")}
          secondary={
            <Button variant="secondary" size="md" disabled={save.isPending} onClick={() => setDraft(null)}>
              Descartar
            </Button>
          }
          primary={
            <Button size="lg" loading={save.isPending} loadingLabel="Guardando…" onClick={() => save.mutate()}>
              Guardar
            </Button>
          }
        />
      </div>
      {leaveGuard}
    </SettingsPage>
  );
}

function NumberSetting({
  label,
  value,
  onChange,
  min,
  max,
  hint,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  hint?: string;
}) {
  return (
    <Field label={label} hint={hint}>
      <Input
        type="number"
        inputMode="numeric"
        className="w-28"
        value={value}
        min={min}
        max={max}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </Field>
  );
}

function BoolSetting({
  label,
  value,
  onChange,
  hint,
  disabled,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
  hint?: string;
  disabled: boolean;
}) {
  return (
    <div>
      <Checkbox label={label} checked={value} disabled={disabled} onCheckedChange={onChange} />
      {hint && <p className="ml-[30px] text-sm text-muted-foreground">{hint}</p>}
    </div>
  );
}
