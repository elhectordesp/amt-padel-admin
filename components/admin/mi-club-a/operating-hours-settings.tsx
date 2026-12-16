"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { ClubOnlyPage, SettingsLoading } from "@/components/admin/mi-club-a/settings-states";
import { ErrorState } from "@/components/admin/error-state";
import { SettingsPage } from "@/components/shell/settings-nav";
import { ActionBar } from "@/components/ui/action-bar";
import { Banner } from "@/components/ui/banner";
import { Button, IconButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { formatCount } from "@/lib/format";
import { bookingsService, bookingsQK } from "@/lib/services/bookings";
import { useClubAccess } from "@/lib/use-club-access";
import { useClubTimeZone } from "@/lib/use-club-time-zone";
import { useLeaveGuard } from "@/lib/use-leave-guard";
import { useRole, isClub } from "@/lib/use-role";
import { sessionLabel } from "@/lib/utils/school";
import { dateOnlyKey, formatDayKey, zonedDayKey } from "@/lib/utils/time-zone";
import type {
  AffectedSchoolClass,
  ClubOperatingHours,
  ClubScheduleException,
  OperatingHourInput,
} from "@/types/bookings";

const TITLE = "Horarios";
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

/**
 * Lo guardado como las siete filas de la semana. Un club sin horario guardado empieza con todos
 * los días abiertos (se desmarca el que cierra); con horario, lo que falta es un día cerrado.
 */
function rowsOf(hours: readonly ClubOperatingHours[]): DayRow[] {
  const byDay = new Map(hours.map((h) => [h.dayOfWeek, h]));
  const firstTime = byDay.size === 0;
  return DEFAULT_DAY_ROWS.map((d) => {
    if (firstTime) return { ...d, active: true };
    const found = byDay.get(d.dayOfWeek);
    return found
      ? { dayOfWeek: d.dayOfWeek, active: found.active, openTime: found.openTime, closeTime: found.closeTime }
      : { ...d };
  });
}

const sameRow = (a: DayRow, b: DayRow) =>
  a.active === b.active && a.openTime === b.openTime && a.closeTime === b.closeTime;

function errorMessage(err: unknown, fallback: string): string {
  return (
    (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
    (err as Error)?.message ??
    fallback
  );
}

/**
 * /mi-club/reservas/horarios en el diseño nuevo (R5 E1, T4): el horario semanal y las excepciones
 * por fecha. El semanal se edita como borrador con un solo «Guardar» en el pie fijo y aviso al
 * salir con cambios; las excepciones son altas y bajas sueltas, cada una con su propia acción.
 * Las mismas peticiones que antes (`operatingHours.replace`, `exceptions.create/remove`).
 */
export function OperatingHoursSettings() {
  const qc = useQueryClient();
  const { role, clubId } = useRole();
  // Quien solo lee la configuración ve el horario, sin «Guardar» y con los campos fijos
  const canWrite = useClubAccess().can("settings", "write");
  const enabled = !!clubId && isClub(role);
  const clubTimeZone = useClubTimeZone(clubId, isClub(role));

  const query = useQuery({
    queryKey: bookingsQK.operatingHours(clubId ?? ""),
    queryFn: () => bookingsService.operatingHours.list(clubId!),
    enabled,
  });
  const noneSaved = !!query.data && query.data.length === 0;
  const savedRows = query.data ? rowsOf(query.data) : null;

  // Lo escrito encima de lo guardado (sin borrador: nada tocado)
  const [draft, setDraft] = useState<DayRow[] | null>(null);
  const rows = draft ?? savedRows ?? DEFAULT_DAY_ROWS;
  const changes = draft && savedRows ? draft.filter((r, i) => !sameRow(r, savedRows[i])).length : 0;
  const dirty = canWrite && changes > 0;
  const leaveGuard = useLeaveGuard(dirty);

  const save = useMutation({
    mutationFn: (hours: OperatingHourInput[]) => bookingsService.operatingHours.replace(clubId!, { hours }),
    onSuccess: async () => {
      toast.success("Horarios guardados");
      // Se espera a lo guardado antes de soltar el borrador: no hay un parpadeo con lo viejo
      await qc.invalidateQueries({ queryKey: bookingsQK.operatingHours(clubId!) });
      setDraft(null);
    },
    onError: (err: unknown) => toast.error(errorMessage(err, "Error guardando horarios")),
  });

  const updateRow = (idx: number, patch: Partial<DayRow>) =>
    setDraft(rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)));

  const handleSave = () => {
    const active = rows.filter((r) => r.active);
    // Validación cliente: open < close
    for (const r of active) {
      if (r.openTime >= r.closeTime) {
        toast.error(`${DAY_NAMES[r.dayOfWeek]}: la apertura debe ser anterior al cierre`);
        return;
      }
    }
    save.mutate(
      active.map((r) => ({ dayOfWeek: r.dayOfWeek, openTime: r.openTime, closeTime: r.closeTime, active: true })),
    );
  };

  const applyToAll = () => {
    // Copia la config del primer día activo a todos los demás (UX típica)
    const source = rows.find((r) => r.active);
    if (!source) {
      toast.info("Activa al menos un día primero");
      return;
    }
    setDraft(rows.map((r) => ({ ...r, active: true, openTime: source.openTime, closeTime: source.closeTime })));
  };

  if (role === null) return <SettingsLoading title={TITLE} />;
  if (!enabled) return <ClubOnlyPage title={TITLE} />;

  return (
    <SettingsPage
      title={TITLE}
      subtitle="Define el horario de apertura semanal del club. Las excepciones por fecha (festivos, cierres puntuales) sobrescriben el horario regular."
    >
      <div className="space-y-6">
        {!canWrite && (
          <Banner tone="info">Puedes ver el horario y las excepciones, pero tu rol no permite cambiarlos.</Banner>
        )}

        {query.isLoading ? (
          <Skeleton variant="table" rows={7} />
        ) : query.isError ? (
          // Sin lo guardado no se enseña un horario que parezca el del club (y se guardaría encima)
          <ErrorState message="No se pudo cargar el horario del club." onRetry={() => void query.refetch()} />
        ) : (
          <div className="space-y-3">
            {noneSaved && (
              <Banner
                tone="warning"
                action={
                  canWrite && !dirty ? (
                    <Button variant="secondary" size="sm" loading={save.isPending} loadingLabel="Guardando…" onClick={handleSave}>
                      Guardar ahora
                    </Button>
                  ) : undefined
                }
              >
                Este club aún no tiene horario guardado: el de abajo es una propuesta con todos los días abiertos.
                {canWrite && " No vale hasta que lo guardes."}
              </Banner>
            )}
            <Table
              label="Horario semanal"
              title="Horario semanal"
              actions={
                canWrite ? (
                  <Button variant="secondary" size="sm" onClick={applyToAll}>
                    Aplicar a todos
                  </Button>
                ) : undefined
              }
            >
              <Table.Head>
                <Table.Col primary>Día</Table.Col>
                <Table.Col status>Abierto</Table.Col>
                <Table.Col>Apertura</Table.Col>
                <Table.Col>Cierre</Table.Col>
              </Table.Head>
              {rows.map((r, i) => {
                const day = DAY_NAMES[r.dayOfWeek];
                return (
                  <Table.Row key={r.dayOfWeek}>
                    <Table.Cell>
                      <span className="font-medium">{day}</span>
                    </Table.Cell>
                    <Table.Cell>
                      <Checkbox
                        label={
                          <>
                            {/* El espacio, fuera del span: dentro, el nombre accesible lo pierde */}
                            Abierto <span className="sr-only">({day})</span>
                          </>
                        }
                        checked={r.active}
                        disabled={!canWrite}
                        onCheckedChange={(active) => updateRow(i, { active })}
                      />
                    </Table.Cell>
                    <Table.Cell>
                      <Input
                        type="time"
                        className="w-32"
                        aria-label={`Apertura de ${day}`}
                        value={r.openTime}
                        onChange={(e) => updateRow(i, { openTime: e.target.value })}
                        disabled={!r.active || !canWrite}
                      />
                    </Table.Cell>
                    <Table.Cell>
                      <CloseTimeInput
                        value={r.closeTime}
                        onChange={(closeTime) => updateRow(i, { closeTime })}
                        disabled={!r.active || !canWrite}
                        label={day}
                      />
                    </Table.Cell>
                  </Table.Row>
                );
              })}
            </Table>
          </div>
        )}

        {/* Las próximas excepciones, desde hoy en el club: sin su zona no hay «hoy» */}
        {clubTimeZone.isError ? (
          <ErrorState message="No se pudieron cargar los datos del club." onRetry={() => void clubTimeZone.refetch()} />
        ) : !clubTimeZone.timeZone ? (
          <Skeleton variant="table" rows={2} />
        ) : (
          <ExceptionsSection clubId={clubId!} timeZone={clubTimeZone.timeZone} canWrite={canWrite} />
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
            <Button size="lg" loading={save.isPending} loadingLabel="Guardando…" onClick={handleSave}>
              Guardar
            </Button>
          }
        />
      </div>
      {leaveGuard}
    </SettingsPage>
  );
}

// ── Excepciones por fecha ───────────────────────────────────────────────────

function ExceptionsSection({ clubId, timeZone, canWrite }: { clubId: string; timeZone: string; canWrite: boolean }) {
  const qc = useQueryClient();
  // Hoy en el club (con el día UTC, de 00:00 a 02:00 en Madrid salía el de ayer)
  const today = zonedDayKey(new Date(), timeZone);

  const query = useQuery({
    queryKey: bookingsQK.exceptions(clubId, today),
    queryFn: () => bookingsService.exceptions.list(clubId, { fromDate: today }),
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
        priceAsDayOfWeek: form.isClosed || !form.priceAsDayOfWeek ? undefined : Number(form.priceAsDayOfWeek),
      }),
    onSuccess: (saved) => {
      toast.success("Excepción añadida");
      setAffected(saved.affectedSchoolClasses ?? []);
      setShowForm(false);
      qc.invalidateQueries({ queryKey: ["bookings", "exceptions", clubId] });
    },
    onError: (err: unknown) => toast.error(errorMessage(err, "Error")),
  });

  const remove = useMutation({
    mutationFn: (id: string) => bookingsService.exceptions.remove(clubId, id),
    onSuccess: () => {
      toast.success("Excepción eliminada");
      qc.invalidateQueries({ queryKey: ["bookings", "exceptions", clubId] });
    },
    onError: (err: unknown) => toast.error(errorMessage(err, "No se pudo eliminar la excepción")),
  });

  const upcoming = query.data ?? [];

  return (
    <section className="space-y-3" aria-labelledby="excepciones-titulo">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="excepciones-titulo" className="text-base font-semibold">
            Excepciones por fecha
          </h2>
          <p className="text-sm text-muted-foreground">
            Festivos, cierres puntuales, horarios reducidos. Tienen prioridad sobre el horario semanal regular.
          </p>
        </div>
        {canWrite && !showForm && (
          <Button variant="secondary" size="sm" iconStart={Plus} onClick={() => setShowForm(true)}>
            Añadir excepción
          </Button>
        )}
      </div>

      {affected.length > 0 && (
        <Banner
          tone="warning"
          blocking
          title={
            affected.length === 1
              ? "1 clase de la escuela queda fuera del horario"
              : `${affected.length} clases de la escuela quedan fuera del horario`
          }
          action={
            <Button variant="secondary" size="sm" onClick={() => setAffected([])}>
              Entendido
            </Button>
          }
        >
          <p>
            No se han cancelado ni movido: decide qué hacer con cada una desde{" "}
            <Link href="/mi-club/escuela" className="underline underline-offset-2">
              la escuela
            </Link>
            .
          </p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {affected.map((c) => (
              <li key={`${c.kind}-${c.id}`}>
                {c.name} · {sessionLabel(c, timeZone)}
              </li>
            ))}
          </ul>
        </Banner>
      )}

      {canWrite && showForm && (
        <Card title="Nueva excepción">
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate();
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <DateField label="Fecha" value={form.date} onChange={(date) => setForm({ ...form, date })} />
              <Field label="Motivo" optional>
                <Input
                  type="text"
                  value={form.reason}
                  onChange={(e) => setForm({ ...form, reason: e.target.value })}
                  placeholder="Festivo, mantenimiento…"
                />
              </Field>
            </div>
            <Checkbox
              label="Club cerrado todo el día"
              checked={form.isClosed}
              onCheckedChange={(isClosed) => setForm({ ...form, isClosed })}
            />
            {!form.isClosed && (
              <>
                <Field
                  label="Se cobra como"
                  optional
                  hint="Un festivo puede cobrarse con las tarifas de un domingo, por ejemplo."
                >
                  <Select
                    value={form.priceAsDayOfWeek}
                    onChange={(e) => setForm({ ...form, priceAsDayOfWeek: e.target.value })}
                    options={[
                      { value: "", label: "El día que es" },
                      ...DAY_NAMES.slice(1).map((name, i) => ({ value: String(i + 1), label: name })),
                    ]}
                  />
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Apertura">
                    <Input
                      type="time"
                      value={form.customOpen}
                      onChange={(e) => setForm({ ...form, customOpen: e.target.value })}
                    />
                  </Field>
                  <div>
                    <span className="mb-1.5 block text-sm font-medium">Cierre</span>
                    <CloseTimeInput
                      value={form.customClose}
                      onChange={(customClose) => setForm({ ...form, customClose })}
                      label="excepción"
                    />
                  </div>
                </div>
              </>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="secondary" disabled={create.isPending} onClick={() => setShowForm(false)}>
                Cancelar
              </Button>
              <Button type="submit" loading={create.isPending} loadingLabel="Guardando…">
                Guardar
              </Button>
            </div>
          </form>
        </Card>
      )}

      {query.isLoading ? (
        <Skeleton variant="table" rows={2} />
      ) : query.isError ? (
        <ErrorState message="No se pudieron cargar las excepciones." onRetry={() => void query.refetch()} />
      ) : upcoming.length === 0 ? (
        <Card>
          <EmptyState
            kind="first-use"
            title="No hay excepciones próximas"
            description="El horario semanal aplica todos los días."
          />
        </Card>
      ) : (
        <Table label="Próximas excepciones">
          <Table.Head>
            <Table.Col primary>Fecha</Table.Col>
            <Table.Col>Estado</Table.Col>
            <Table.Col>Motivo</Table.Col>
            {canWrite && <Table.Col actions>Acciones</Table.Col>}
          </Table.Head>
          {upcoming.map((exc) => (
            <ExceptionRow
              key={exc.id}
              exc={exc}
              onRemove={canWrite ? () => remove.mutate(exc.id) : undefined}
              removing={remove.isPending && remove.variables === exc.id}
            />
          ))}
        </Table>
      )}
    </section>
  );
}

function ExceptionRow({
  exc,
  onRemove,
  removing,
}: {
  exc: ClubScheduleException;
  /** Sin él (quien solo lee la configuración) no hay botón ni columna de borrar. */
  onRemove?: () => void;
  removing: boolean;
}) {
  // Una fecha de calendario, sin zona: en la del navegador, al oeste de UTC salía el día anterior
  const dateStr = formatDayKey(dateOnlyKey(exc.date), {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return (
    <Table.Row>
      <Table.Cell>
        <span className="font-medium">{dateStr}</span>
      </Table.Cell>
      <Table.Cell>
        {exc.isClosed ? (
          <StatusChip tone="danger">Cerrado</StatusChip>
        ) : exc.customOpen && exc.customClose ? (
          <span className="tabular-nums">
            {exc.customOpen} – {exc.customClose}
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
        {exc.priceAsDayOfWeek && !exc.isClosed && (
          <span className="mt-1 block text-sm text-muted-foreground">
            Se cobra como {DAY_NAMES[exc.priceAsDayOfWeek].toLowerCase()}
          </span>
        )}
      </Table.Cell>
      <Table.Cell>
        <span className="text-muted-foreground">{exc.reason ?? "—"}</span>
      </Table.Cell>
      {onRemove && (
        <Table.Cell>
          <IconButton label="Eliminar excepción" icon={Trash2} size="sm" loading={removing} onClick={onRemove} />
        </Table.Cell>
      )}
    </Table.Row>
  );
}

// ── Hora de cierre ──────────────────────────────────────────────────────────

/**
 * Hora de cierre, con «Medianoche» para el club que cierra a las 24:00: un campo de hora no puede
 * escribir «24:00» y con 23:59 la última franja (p. ej. 22:30-24:00) no se ofrecía. El back lo
 * admite solo como cierre.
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
  /** A qué cierre pertenece («Lunes», «excepción»), para los lectores de pantalla. */
  label: string;
}) {
  const midnight = value === MIDNIGHT;
  return (
    <div className="flex flex-wrap items-center gap-x-3">
      {!midnight && (
        <Input
          type="time"
          className="w-32"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          aria-label={`Cierre de ${label}`}
        />
      )}
      <Checkbox
        label={
          <>
            {/* El espacio, fuera del span: dentro, el nombre accesible lo pierde */}
            Medianoche <span className="sr-only">({label})</span>
          </>
        }
        checked={midnight}
        disabled={disabled}
        onCheckedChange={(checked) => onChange(checked ? MIDNIGHT : DEFAULT_CLOSE)}
      />
    </div>
  );
}
