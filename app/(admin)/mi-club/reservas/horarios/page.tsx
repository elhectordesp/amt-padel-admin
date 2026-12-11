/**
 * /mi-club/reservas/horarios — editor de horarios + excepciones.
 *
 * Sección 1: horario semanal (lunes-domingo) con horas open/close por día.
 * Sección 2: excepciones por fecha (festivos, cierres, horarios reducidos).
 */

"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarOff,
  Loader2,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { toast } from "@/lib/toast";
import { ErrorState } from "@/components/admin/error-state";
import { ReservasPage } from "@/components/admin/reservas-page";
import { Button } from "@/components/ui/button";
import { bookingsService, bookingsQK } from "@/lib/services/bookings";
import { useClubAccess } from "@/lib/use-club-access";
import { useClubTimeZone } from "@/lib/use-club-time-zone";
import { useRole, isClub } from "@/lib/use-role";
import { sessionLabel } from "@/lib/utils/school";
import { dateOnlyKey, formatDayKey, zonedDayKey } from "@/lib/utils/time-zone";
import type {
  AffectedSchoolClass,
  ClubOperatingHours,
  ClubScheduleException,
  OperatingHourInput,
} from "@/types/bookings";

const DAY_NAMES = ["", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
// Cierre a medianoche: el back lo guarda como «24:00» (solo vale de cierre)
const MIDNIGHT = "24:00";
const DEFAULT_CLOSE = "23:00";

type DayRow = {
  dayOfWeek: number;
  active: boolean;
  openTime: string;
  closeTime: string;
};

const DEFAULT_DAY_ROWS: DayRow[] = [1, 2, 3, 4, 5, 6, 7].map((d) => ({
  dayOfWeek: d,
  active: false,
  openTime: "09:00",
  closeTime: "23:00",
}));

export default function HorariosPage() {
  const { role, clubId } = useRole();
  const clubTimeZone = useClubTimeZone(clubId, isClub(role));

  if (role === null) {
    return (
      <div className="flex h-full items-center justify-center p-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (!isClub(role) || !clubId) {
    return (
      <ReservasPage title="Horarios">
        <p className="mt-6 text-sm text-muted-foreground">
          Esta página requiere un usuario con rol CLUB y club asignado.
        </p>
      </ReservasPage>
    );
  }

  return (
    <ReservasPage title="Horarios">
      <p className="mt-2 text-sm text-muted-foreground">
        Define el horario de apertura semanal del club. Las excepciones por
        fecha (festivos, cierres puntuales) sobreescriben el horario regular.
      </p>

      <div className="mt-8 space-y-10">
        <WeeklyHoursSection clubId={clubId} />
        {/* Las próximas excepciones, desde hoy en el club: sin su zona no hay «hoy» */}
        {clubTimeZone.isError ? (
          <ErrorState
            message="No se pudieron cargar los datos del club."
            onRetry={() => void clubTimeZone.refetch()}
          />
        ) : !clubTimeZone.timeZone ? (
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        ) : (
          <ExceptionsSection clubId={clubId} timeZone={clubTimeZone.timeZone} />
        )}
      </div>
    </ReservasPage>
  );
}

// ── Horario semanal ─────────────────────────────────────────────────────────

function WeeklyHoursSection({ clubId }: { clubId: string }) {
  const qc = useQueryClient();
  // Quien solo lee la configuración ve el horario, sin «Guardar» y con los campos fijos
  const canWrite = useClubAccess().can("settings", "write");
  const [rows, setRows] = useState<DayRow[]>(DEFAULT_DAY_ROWS);
  const [hydrated, setHydrated] = useState(false);

  const query = useQuery({
    queryKey: bookingsQK.operatingHours(clubId),
    queryFn: () => bookingsService.operatingHours.list(clubId),
  });

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!query.data || hydrated) return;
    const map = new Map<number, ClubOperatingHours>(
      query.data.map((h) => [h.dayOfWeek, h]),
    );
    // Un club sin horario guardado empieza con todos los días abiertos (se
    // desmarca el que cierra); con horario, lo que falta es un día cerrado
    const firstTime = map.size === 0;
    setRows(
      DEFAULT_DAY_ROWS.map((d) => {
        const found = map.get(d.dayOfWeek);
        if (firstTime) return { ...d, active: true };
        return found
          ? {
              dayOfWeek: d.dayOfWeek,
              active: found.active,
              openTime: found.openTime,
              closeTime: found.closeTime,
            }
          : { ...d };
      }),
    );
    setHydrated(true);
  }, [query.data, hydrated]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const save = useMutation({
    mutationFn: (hours: OperatingHourInput[]) =>
      bookingsService.operatingHours.replace(clubId, { hours }),
    onSuccess: () => {
      toast.success("Horarios guardados");
      qc.invalidateQueries({ queryKey: bookingsQK.operatingHours(clubId) });
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        (err as Error)?.message ??
        "Error guardando horarios";
      toast.error(msg);
    },
  });

  const updateRow = (idx: number, patch: Partial<DayRow>) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const handleSave = () => {
    const activeRows = rows.filter((r) => r.active);
    // Validación cliente: open < close
    for (const r of activeRows) {
      if (r.openTime >= r.closeTime) {
        toast.error(`${DAY_NAMES[r.dayOfWeek]}: la apertura debe ser anterior al cierre`);
        return;
      }
    }
    save.mutate(
      activeRows.map((r) => ({
        dayOfWeek: r.dayOfWeek,
        openTime: r.openTime,
        closeTime: r.closeTime,
        active: true,
      })),
    );
  };

  const applyToAll = () => {
    // Copia la config del primer día activo a todos los demás (UX típica)
    const source = rows.find((r) => r.active);
    if (!source) {
      toast.info("Activa al menos un día primero");
      return;
    }
    setRows((prev) =>
      prev.map((r) => ({
        ...r,
        active: true,
        openTime: source.openTime,
        closeTime: source.closeTime,
      })),
    );
  };

  if (query.isLoading) {
    return (
      <section>
        <SectionTitle>Horario semanal</SectionTitle>
        <Loader2 className="mt-4 h-5 w-5 animate-spin text-muted-foreground" />
      </section>
    );
  }

  return (
    <section>
      <div className="flex items-center justify-between gap-3">
        <SectionTitle>Horario semanal</SectionTitle>
        {canWrite && (
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={applyToAll}>
              Aplicar a todos
            </Button>
            <Button onClick={handleSave} disabled={save.isPending} size="sm">
              {save.isPending ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Guardando…
                </>
              ) : (
                <>
                  <Save className="h-3.5 w-3.5" /> Guardar
                </>
              )}
            </Button>
          </div>
        )}
      </div>

      <div className="mt-4 overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-4 py-2.5 text-left font-medium">Día</th>
              <th className="px-4 py-2.5 text-left font-medium">Abierto</th>
              <th className="px-4 py-2.5 text-left font-medium">Apertura</th>
              <th className="px-4 py-2.5 text-left font-medium">Cierre</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.dayOfWeek} className="border-t border-border">
                <td className="px-4 py-3 font-medium">{DAY_NAMES[r.dayOfWeek]}</td>
                <td className="px-4 py-3">
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-border accent-primary"
                      checked={r.active}
                      onChange={(e) => updateRow(i, { active: e.target.checked })}
                      disabled={!canWrite}
                    />
                  </label>
                </td>
                <td className="px-4 py-3">
                  <input
                    type="time"
                    className="rounded border border-border bg-background px-2 py-1 text-sm disabled:opacity-40"
                    value={r.openTime}
                    onChange={(e) => updateRow(i, { openTime: e.target.value })}
                    disabled={!r.active || !canWrite}
                  />
                </td>
                <td className="px-4 py-3">
                  <CloseTimeInput
                    value={r.closeTime}
                    onChange={(closeTime) => updateRow(i, { closeTime })}
                    disabled={!r.active || !canWrite}
                    label={DAY_NAMES[r.dayOfWeek]}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ── Excepciones por fecha ───────────────────────────────────────────────────

function ExceptionsSection({ clubId, timeZone }: { clubId: string; timeZone: string }) {
  const qc = useQueryClient();
  const canWrite = useClubAccess().can("settings", "write");
  // Hoy en el club (con el día UTC, de 00:00 a 02:00 en Madrid salía el de ayer)
  const today = zonedDayKey(new Date(), timeZone);

  const query = useQuery({
    queryKey: bookingsQK.exceptions(clubId, today),
    queryFn: () =>
      bookingsService.exceptions.list(clubId, { fromDate: today }),
  });

  const [showForm, setShowForm] = useState(false);
  // Clases de la escuela que la última excepción deja fuera de horario: no se cancelan solas
  const [affected, setAffected] = useState<AffectedSchoolClass[]>([]);
  const [form, setForm] = useState({
    date: today,
    isClosed: false,
    customOpen: "10:00",
    customClose: "20:00",
    reason: "",
    // "" = se cobra como el día que es; 1-7 = como ese día de la semana
    priceAsDayOfWeek: "",
  });

  const create = useMutation({
    mutationFn: () =>
      bookingsService.exceptions.create(clubId, {
        date: form.date,
        isClosed: form.isClosed,
        customOpen: form.isClosed ? undefined : form.customOpen,
        customClose: form.isClosed ? undefined : form.customClose,
        reason: form.reason || undefined,
        priceAsDayOfWeek:
          form.isClosed || !form.priceAsDayOfWeek ? undefined : Number(form.priceAsDayOfWeek),
      }),
    onSuccess: (saved) => {
      toast.success("Excepción añadida");
      setAffected(saved.affectedSchoolClasses ?? []);
      setShowForm(false);
      qc.invalidateQueries({ queryKey: ["bookings", "exceptions", clubId] });
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        (err as Error)?.message ??
        "Error";
      toast.error(msg);
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => bookingsService.exceptions.remove(clubId, id),
    onSuccess: () => {
      toast.success("Excepción eliminada");
      qc.invalidateQueries({ queryKey: ["bookings", "exceptions", clubId] });
    },
  });

  const upcoming = query.data ?? [];

  return (
    <section>
      <div className="flex items-center justify-between">
        <SectionTitle>Excepciones por fecha</SectionTitle>
        {canWrite && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowForm((s) => !s)}
          >
            <Plus className="h-3.5 w-3.5" /> Añadir
          </Button>
        )}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Festivos, cierres puntuales, horarios reducidos. Tienen prioridad
        sobre el horario semanal regular.
      </p>

      {affected.length > 0 && (
        <div
          role="alert"
          className="mt-4 space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm"
        >
          <p className="font-medium">
            {affected.length === 1
              ? "1 clase de la escuela queda fuera del horario"
              : `${affected.length} clases de la escuela quedan fuera del horario`}
          </p>
          <p className="text-xs text-muted-foreground">
            No se han cancelado ni movido: decide qué hacer con cada una desde{" "}
            <Link href="/mi-club/escuela" className="underline">
              la escuela
            </Link>
            .
          </p>
          <ul className="list-disc space-y-0.5 pl-5">
            {affected.map((c) => (
              <li key={`${c.kind}-${c.id}`}>
                {c.name} · {sessionLabel(c, timeZone)}
              </li>
            ))}
          </ul>
          <Button variant="outline" size="sm" onClick={() => setAffected([])}>
            Entendido
          </Button>
        </div>
      )}

      {canWrite && showForm && (
        <div className="mt-4 rounded-lg border border-border bg-card p-4 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Fecha">
              <input
                type="date"
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                className="w-full rounded border border-border bg-background px-2 py-1 text-sm"
              />
            </Field>
            <Field label="Motivo (opcional)">
              <input
                type="text"
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
                placeholder="Festivo, mantenimiento…"
                className="w-full rounded border border-border bg-background px-2 py-1 text-sm"
              />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.isClosed}
              onChange={(e) => setForm({ ...form, isClosed: e.target.checked })}
              className="h-4 w-4 accent-primary"
            />
            Club cerrado todo el día
          </label>
          {!form.isClosed && (
            <Field label="Se cobra como (opcional)">
              <select
                value={form.priceAsDayOfWeek}
                onChange={(e) => setForm({ ...form, priceAsDayOfWeek: e.target.value })}
                className="w-full rounded border border-border bg-background px-2 py-1 text-sm"
              >
                <option value="">El día que es</option>
                {DAY_NAMES.slice(1).map((name, i) => (
                  <option key={name} value={i + 1}>
                    {name}
                  </option>
                ))}
              </select>
              <span className="mt-1 block text-xs text-muted-foreground">
                Un festivo puede cobrarse con las tarifas de un domingo, por ejemplo.
              </span>
            </Field>
          )}
          {!form.isClosed && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Apertura">
                <input
                  type="time"
                  value={form.customOpen}
                  onChange={(e) => setForm({ ...form, customOpen: e.target.value })}
                  className="rounded border border-border bg-background px-2 py-1 text-sm"
                />
              </Field>
              <div>
                <span className="mb-1 block text-xs text-muted-foreground">Cierre</span>
                <CloseTimeInput
                  value={form.customClose}
                  onChange={(customClose) => setForm({ ...form, customClose })}
                  label="la excepción"
                />
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowForm(false)}
            >
              Cancelar
            </Button>
            <Button onClick={() => create.mutate()} disabled={create.isPending} size="sm">
              {create.isPending ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Guardando…
                </>
              ) : (
                "Guardar"
              )}
            </Button>
          </div>
        </div>
      )}

      <div className="mt-4 overflow-hidden rounded-lg border border-border">
        {query.isLoading ? (
          <div className="p-6">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : upcoming.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-8 text-center text-sm text-muted-foreground">
            <CalendarOff className="h-8 w-8 opacity-50" />
            No hay excepciones próximas. El horario semanal aplica todos los días.
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">Fecha</th>
                <th className="px-4 py-2.5 text-left font-medium">Estado</th>
                <th className="px-4 py-2.5 text-left font-medium">Motivo</th>
                {canWrite && <th className="px-4 py-2.5"></th>}
              </tr>
            </thead>
            <tbody>
              {upcoming.map((exc) => (
                <ExceptionRow
                  key={exc.id}
                  exc={exc}
                  onRemove={canWrite ? () => remove.mutate(exc.id) : undefined}
                />
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}

function ExceptionRow({
  exc,
  onRemove,
}: {
  exc: ClubScheduleException;
  /** Sin él (quien solo lee la configuración) no hay botón ni columna de borrar. */
  onRemove?: () => void;
}) {
  // Una fecha de calendario, sin zona: en la del navegador, al oeste de UTC
  // salía el día anterior
  const dateStr = useMemo(
    () =>
      formatDayKey(dateOnlyKey(exc.date), {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      }),
    [exc.date],
  );
  return (
    <tr className="border-t border-border">
      <td className="px-4 py-3">{dateStr}</td>
      <td className="px-4 py-3">
        {exc.isClosed ? (
          <span className="rounded bg-destructive/15 px-2 py-0.5 text-xs text-destructive">
            Cerrado
          </span>
        ) : exc.customOpen && exc.customClose ? (
          <span className="text-xs">
            {exc.customOpen} – {exc.customClose}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        )}
        {exc.priceAsDayOfWeek && !exc.isClosed && (
          <span className="mt-1 block text-xs text-muted-foreground">
            Se cobra como {DAY_NAMES[exc.priceAsDayOfWeek].toLowerCase()}
          </span>
        )}
      </td>
      <td className="px-4 py-3 text-muted-foreground">{exc.reason ?? "—"}</td>
      {onRemove && (
        <td className="px-4 py-3 text-right">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onRemove}
            aria-label="Eliminar excepción"
          >
            <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
          </Button>
        </td>
      )}
    </tr>
  );
}

// ── Helpers UI ──────────────────────────────────────────────────────────────

/**
 * Hora de cierre, con «Medianoche» para el club que cierra a las 24:00: un
 * campo de hora no puede escribir «24:00» y con 23:59 la última franja
 * (p. ej. 22:30-24:00) no se ofrecía. El back lo admite solo como cierre.
 */
function CloseTimeInput({
  value,
  onChange,
  disabled,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  label: string;
}) {
  const midnight = value === MIDNIGHT;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {!midnight && (
        <input
          type="time"
          className="rounded border border-border bg-background px-2 py-1 text-sm disabled:opacity-40"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          aria-label={`Cierre de ${label}`}
        />
      )}
      <label className={`inline-flex items-center gap-1.5 text-xs ${disabled ? "opacity-40" : ""}`}>
        <input
          type="checkbox"
          className="h-3.5 w-3.5 accent-primary"
          checked={midnight}
          onChange={(e) => onChange(e.target.checked ? MIDNIGHT : DEFAULT_CLOSE)}
          disabled={disabled}
          aria-label={`Cierra a medianoche (${label})`}
        />
        Medianoche
      </label>
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="text-base font-medium">{children}</h2>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
