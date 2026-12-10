/**
 * /mi-club/reservas/configuracion — config global del módulo reservas.
 *
 * Cancelación, antelación, open matches, resultados, social, notificaciones.
 * Patch parcial al guardar.
 */

"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Save } from "lucide-react";
import { toast } from "@/lib/toast";
import { ReservasPage } from "@/components/admin/reservas-page";
import { BookingRulesCard } from "@/components/admin/booking-rules-card";
import { Button } from "@/components/ui/button";
import { bookingsService, bookingsQK } from "@/lib/services/bookings";
import { useClubAccess } from "@/lib/use-club-access";
import { useRole, isClub } from "@/lib/use-role";
import { rulesError } from "@/lib/utils/booking-rules";
import type { ClubBookingConfig } from "@/types/bookings";

type FormState = Pick<
  ClubBookingConfig,
  | "cancellationWindowHours"
  | "minBookingAheadMinutes"
  | "maxBookingAheadDays"
  | "strictModeEnabled"
  | "strictFrom"
  | "strictTo"
  | "advanceRuleEnabled"
  | "advanceRuleFrom"
  | "advanceRuleTo"
  | "advanceRuleMinutes"
  | "openMatchEnabled"
  | "openMatchMinPlayers"
  | "openMatchAdminWarnHoursBefore"
  | "openMatchAutoCancelHoursBefore"
  | "resultEntryWindowDays"
  | "resultMaxExtensions"
  | "autoAcceptThreshold"
  | "allowGuestPlayers"
  | "welcomeMessageMarkdown"
  | "notifyAdminViaPush"
  | "notifyAdminViaEmail"
  | "memberDiscountPercent"
>;

export default function ConfiguracionPage() {
  const { role, clubId } = useRole();
  // Quien solo lee la configuración la ve, sin «Guardar» y con los campos fijos
  const canWrite = useClubAccess().can("settings", "write");

  const query = useQuery({
    queryKey: bookingsQK.config(clubId ?? ""),
    queryFn: () => bookingsService.config.get(clubId!),
    enabled: !!clubId && isClub(role),
  });

  const [form, setForm] = useState<FormState | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const qc = useQueryClient();

  useEffect(() => {
    if (query.data && !hydrated) {
      const {
        cancellationWindowHours,
        minBookingAheadMinutes,
        maxBookingAheadDays,
        strictModeEnabled,
        strictFrom,
        strictTo,
        advanceRuleEnabled,
        advanceRuleFrom,
        advanceRuleTo,
        advanceRuleMinutes,
        openMatchEnabled,
        openMatchMinPlayers,
        openMatchAdminWarnHoursBefore,
        openMatchAutoCancelHoursBefore,
        resultEntryWindowDays,
        resultMaxExtensions,
        autoAcceptThreshold,
        allowGuestPlayers,
        welcomeMessageMarkdown,
        notifyAdminViaPush,
        notifyAdminViaEmail,
        memberDiscountPercent,
      } = query.data;
      setForm({
        cancellationWindowHours,
        minBookingAheadMinutes,
        maxBookingAheadDays,
        strictModeEnabled,
        strictFrom,
        strictTo,
        advanceRuleEnabled,
        advanceRuleFrom,
        advanceRuleTo,
        advanceRuleMinutes,
        openMatchEnabled,
        openMatchMinPlayers,
        openMatchAdminWarnHoursBefore,
        openMatchAutoCancelHoursBefore,
        resultEntryWindowDays,
        resultMaxExtensions,
        autoAcceptThreshold,
        allowGuestPlayers,
        welcomeMessageMarkdown,
        notifyAdminViaPush,
        notifyAdminViaEmail,
        memberDiscountPercent,
      });
      setHydrated(true);
    }
  }, [query.data, hydrated]);

  const save = useMutation({
    mutationFn: () => {
      const problem = rulesError(form!);
      if (problem) throw new Error(problem);
      return bookingsService.config.update(clubId!, form!);
    },
    onSuccess: () => {
      toast.success("Configuración guardada");
      qc.invalidateQueries({ queryKey: bookingsQK.config(clubId!) });
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        (err as Error)?.message ??
        "Error";
      toast.error(msg);
    },
  });

  if (role === null || (isClub(role) && !form)) {
    return (
      <div className="flex h-full items-center justify-center p-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (!isClub(role) || !clubId) {
    return (
      <ReservasPage title="Configuración">
        <p className="mt-6 text-sm text-muted-foreground">
          Requiere usuario CLUB con club asignado.
        </p>
      </ReservasPage>
    );
  }

  const set = <K extends keyof FormState>(key: K, val: FormState[K]) =>
    setForm((prev) => (prev ? { ...prev, [key]: val } : prev));

  return (
    <ReservasPage title="Configuración">
      {/* Guardar, en el contenido: la cabecera del panel va sola y a todo el ancho */}
      {canWrite && (
        <div className="mt-2 flex justify-end">
          <Button onClick={() => save.mutate()} disabled={save.isPending} size="sm">
            {save.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            Guardar
          </Button>
        </div>
      )}

      <fieldset disabled={!canWrite} className="mt-6 min-w-0 space-y-8">
        {/* Cancelación + antelación */}
        <Section title="Cancelación y antelación">
          <NumberField
            label="Horas para cancelar sin coste"
            value={form!.cancellationWindowHours}
            onChange={(v) => set("cancellationWindowHours", v)}
            min={1} max={48}
            help="Si el jugador cancela con menos antelación, el club puede cobrarle la pista (el cobro se hace fuera de la app)."
          />
          <NumberField
            label="Antelación mínima para reservar (minutos)"
            value={form!.minBookingAheadMinutes}
            onChange={(v) => set("minBookingAheadMinutes", v)}
            min={0} max={240}
            help="Margen para que el club prepare la pista. Ej.: con 60, no se puede reservar una pista que empiece en menos de 1 hora."
          />
          <NumberField
            label="Antelación máxima para reservar (días)"
            value={form!.maxBookingAheadDays}
            onChange={(v) => set("maxBookingAheadDays", v)}
            min={1} max={60}
          />
        </Section>

        <BookingRulesCard
          value={form!}
          onChange={(patch) => setForm((prev) => (prev ? { ...prev, ...patch } : prev))}
        />

        {/* Open matches */}
        <Section title="Partidos abiertos">
          <BoolField
            label="Permitir partidos abiertos en el club"
            value={form!.openMatchEnabled}
            onChange={(v) => set("openMatchEnabled", v)}
            help="Si desactivas, los partidos abiertos no se podrán crear ni unirse en ninguna franja de tu club."
          />
          <NumberField
            label="Mínimo de jugadores para que el partido salga adelante"
            value={form!.openMatchMinPlayers}
            onChange={(v) => set("openMatchMinPlayers", v)}
            min={2} max={4}
          />
          <NumberField
            label="Horas antes del partido para avisar al club si no se llena"
            value={form!.openMatchAdminWarnHoursBefore}
            onChange={(v) => set("openMatchAdminWarnHoursBefore", v)}
            min={1} max={72}
          />
          <NumberField
            label="Horas antes del partido para cancelarlo solo si no se llena (0 = no cancelar)"
            value={form!.openMatchAutoCancelHoursBefore}
            onChange={(v) => set("openMatchAutoCancelHoursBefore", v)}
            min={0} max={48}
          />
        </Section>

        {/* Resultados */}
        <Section title="Resultados">
          <NumberField
            label="Días para introducir el resultado"
            value={form!.resultEntryWindowDays}
            onChange={(v) => set("resultEntryWindowDays", v)}
            min={1} max={7}
          />
          <NumberField
            label="Máximo de extensiones permitidas"
            value={form!.resultMaxExtensions}
            onChange={(v) => set("resultMaxExtensions", v)}
            min={0} max={5}
            help="Si alguien cambia el resultado cerca del último día permitido, el plazo se alarga 1 día (hasta este máximo)."
          />
        </Section>

        {/* Social */}
        <Section title="Social">
          <NumberField
            label="Partidos jugados juntos para aceptar invitaciones automáticamente"
            value={form!.autoAcceptThreshold}
            onChange={(v) => set("autoAcceptThreshold", v)}
            min={0} max={20}
            help="Si dos jugadores ya han jugado N partidos juntos, sus invitaciones futuras se aceptan solas."
          />
          <BoolField
            label="Permitir invitados sin cuenta AMT"
            value={form!.allowGuestPlayers}
            onChange={(v) => set("allowGuestPlayers", v)}
            help="Útil cuando vienen amigos de fuera. Los invitados no cuentan para las estadísticas del ranking."
          />
        </Section>

        {/* Socios */}
        <Section title="Socios">
          <NumberField
            label="Descuento para socios (%)"
            value={form!.memberDiscountPercent}
            onChange={(v) => set("memberDiscountPercent", v)}
            min={0} max={100}
            help="Los clientes marcados como socios pagan este porcentaje menos al reservar. No se suma a las ofertas: se aplica el mayor de los dos. 0 = sin descuento."
          />
        </Section>

        {/* Mensaje de bienvenida */}
        <Section title="Mensaje de bienvenida (opcional)">
          <textarea
            value={form!.welcomeMessageMarkdown ?? ""}
            onChange={(e) => set("welcomeMessageMarkdown", e.target.value)}
            rows={4}
            placeholder="Mensaje que verá el jugador la primera vez que reserve en tu club."
            className="w-full rounded border border-border bg-background px-3 py-2 text-sm"
          />
        </Section>

        {/* Notificaciones admin */}
        <Section title="Avisos al equipo">
          <BoolField
            label="Avisos push al equipo"
            value={form!.notifyAdminViaPush}
            onChange={(v) => set("notifyAdminViaPush", v)}
            help="Avisa al móvil de propietario, gestor y recepción (reservas) y de propietario, gestor y torneos (inscripciones). La campana del panel siempre avisa."
          />
          <BoolField
            label="Email al equipo (solo anulaciones)"
            value={form!.notifyAdminViaEmail}
            onChange={(v) => set("notifyAdminViaEmail", v)}
            help="Cuando un jugador anula una reserva, a las cuentas del equipo con el email verificado."
          />
        </Section>
      </fieldset>
    </ReservasPage>
  );
}

// ── Helpers ─────────────────────────────────────────────────────────────────

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-border bg-card p-5">
      <h2 className="mb-4 text-sm font-medium">{title}</h2>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

function NumberField({
  label, value, onChange, min, max, help,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  help?: string;
}) {
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
      <div>
        <label className="text-sm">{label}</label>
        {help && <p className="mt-0.5 text-xs text-muted-foreground">{help}</p>}
      </div>
      <input
        type="number"
        value={value}
        min={min} max={max}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-24 rounded border border-border bg-background px-2 py-1.5 text-sm"
      />
    </div>
  );
}

function BoolField({
  label, value, onChange, help,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
  help?: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <input
        type="checkbox"
        checked={value}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 accent-primary"
      />
      <div>
        <label className="text-sm">{label}</label>
        {help && <p className="mt-0.5 text-xs text-muted-foreground">{help}</p>}
      </div>
    </div>
  );
}
