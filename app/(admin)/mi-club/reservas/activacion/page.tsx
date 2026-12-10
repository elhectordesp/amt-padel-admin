/**
 * /mi-club/reservas/activacion — lifecycle del módulo + gestión de testers.
 *
 * 3 acciones:
 *  - Request activation (solo si INACTIVE): antes enseña la lista de lo que
 *    falta para que haya huecos reservables, y una vez enviada queda
 *    «pendiente de AMT» (no se puede pedir otra vez)
 *  - Publish to public (solo si TESTER_MODE), tras confirmarlo
 *  - Manage tester users (cualquier estado)
 */

"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  Circle,
  Clock,
  Loader2,
  Plus,
  Search,
  Send,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { toast } from "@/lib/toast";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { ReservasPage } from "@/components/admin/reservas-page";
import { formatInTimeZone, zonedDateTimeToIso } from "@/lib/utils/time-zone";
import { Button } from "@/components/ui/button";
import { bookingsService, bookingsQK } from "@/lib/services/bookings";
import { adminService } from "@/lib/services/admin";
import { useClubAccess } from "@/lib/use-club-access";
import { useClubTimeZone } from "@/lib/use-club-time-zone";
import { useRole, isClub } from "@/lib/use-role";
import type { Player } from "@/types";
import type { ActivationCheck, ActivationCheckCode, ActivationReadiness } from "@/types/bookings";

export default function ActivacionPage() {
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
      <ReservasPage title="Activación">
        <p className="mt-6 text-sm text-muted-foreground">
          Requiere usuario CLUB con club asignado.
        </p>
      </ReservasPage>
    );
  }

  return (
    <ReservasPage title="Activación y pruebas">
      <p className="mt-2 text-sm text-muted-foreground">
        Solicita la activación al equipo AMT cuando hayas terminado de configurar
        horarios, pistas, precios y extras. Una vez aprobado, podrás usar el
        módulo en modo prueba con tus testers, y luego abrir al público.
      </p>

      {/* Las fechas (y la del tester, al mandarla) van en la zona del club:
          sin ella no se pinta ninguna */}
      {clubTimeZone.isError ? (
        <ErrorState
          message="No se pudieron cargar los datos del club."
          onRetry={() => void clubTimeZone.refetch()}
        />
      ) : !clubTimeZone.timeZone ? (
        <Loader2 className="mt-6 h-5 w-5 animate-spin text-muted-foreground" />
      ) : (
        <div className="mt-6 space-y-8">
          <LifecycleSection clubId={clubId} timeZone={clubTimeZone.timeZone} />
          <TestersSection clubId={clubId} timeZone={clubTimeZone.timeZone} />
        </div>
      )}
    </ReservasPage>
  );
}

// ── Lifecycle ──────────────────────────────────────────────────────────────

function LifecycleSection({ clubId, timeZone }: { clubId: string; timeZone: string }) {
  const qc = useQueryClient();
  // Pedir la activación y publicar son de quien escribe la configuración
  const canWrite = useClubAccess().can("settings", "write");
  const query = useQuery({
    queryKey: bookingsQK.activation(clubId),
    queryFn: () => bookingsService.activation.state(clubId),
  });

  const [confirmPublish, setConfirmPublish] = useState(false);

  const requestMut = useMutation({
    mutationFn: () => bookingsService.activation.request(clubId),
    onSuccess: () => toast.success("Solicitud enviada al equipo de AMT"),
    onError: showErr,
    // También con error: el back pudo rechazarla por lo que falta, o ya
    // había una solicitud, y la página tiene que enseñar lo que hay ahora
    onSettled: () => qc.invalidateQueries({ queryKey: bookingsQK.activation(clubId) }),
  });

  const publishMut = useMutation({
    mutationFn: () => bookingsService.activation.publish(clubId),
    onSuccess: () => toast.success("Club publicado"),
    onError: showErr,
    onSettled: () => {
      setConfirmPublish(false);
      qc.invalidateQueries({ queryKey: bookingsQK.activation(clubId) });
    },
  });

  if (query.isLoading) return <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />;

  const state = query.data;
  // Sin lo necesario para tener huecos, el back rechazaría la solicitud
  const notReady = state?.readiness?.ready === false;

  return (
    <section className="rounded-lg border border-border bg-card p-5">
      <h2 className="mb-4 text-sm font-medium">Estado del módulo</h2>

      {state?.status === "INACTIVE" && state.bookingActivationRequestedAt && (
        <div className="flex items-start gap-3 rounded-md bg-blue-500/10 p-3">
          <Clock className="h-5 w-5 shrink-0 text-blue-500" />
          <div className="text-sm">
            <p className="font-medium">Solicitud enviada, pendiente de AMT</p>
            <p className="text-muted-foreground">
              Enviada el{" "}
              {formatInTimeZone(state.bookingActivationRequestedAt, timeZone, {
                day: "numeric",
                month: "numeric",
                year: "numeric",
              })}
              . Cuando AMT la apruebe, el módulo pasará a modo prueba con tus
              testers.
            </p>
          </div>
        </div>
      )}

      {state?.status === "INACTIVE" && !state.bookingActivationRequestedAt && (
        <div className="space-y-3">
          <div className="flex items-start gap-3 rounded-md bg-amber-500/10 p-3">
            <AlertCircle className="h-5 w-5 shrink-0 text-amber-500" />
            <div className="text-sm">
              <p className="font-medium">Módulo INACTIVO</p>
              <p className="text-muted-foreground">
                Configura primero horarios, pistas, precios y extras. Cuando
                esté todo listo, solicita la activación al equipo AMT.
              </p>
            </div>
          </div>
          {state.readiness && <ActivationChecklist readiness={state.readiness} />}
          {canWrite && (
            <>
              <Button onClick={() => requestMut.mutate()} disabled={requestMut.isPending || notReady}>
                {requestMut.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                Solicitar activación
              </Button>
              {notReady && (
                <p className="text-xs text-muted-foreground">
                  Completa los pasos pendientes de la lista para poder solicitarla.
                </p>
              )}
            </>
          )}
        </div>
      )}

      {state?.status === "TESTER_MODE" && (
        <div className="space-y-3">
          <div className="flex items-start gap-3 rounded-md bg-blue-500/10 p-3">
            <Sparkles className="h-5 w-5 shrink-0 text-blue-500" />
            <div className="text-sm">
              <p className="font-medium">Modo TESTER</p>
              <p className="text-muted-foreground">
                Aprobado por AMT. Solo los {state.activeTesterCount} tester(s)
                activos pueden ver y reservar. Cuando estés listo, abre al
                público.
              </p>
            </div>
          </div>
          {canWrite && (
            <>
              <Button onClick={() => setConfirmPublish(true)}>
                <CheckCircle2 className="h-3.5 w-3.5" />
                Publicar al público
              </Button>
              <ConfirmModal
                open={confirmPublish}
                title="¿Publicar el club al público?"
                description="Tu club aparecerá a todos los jugadores de la app; para retirarlo tendrás que pedírselo a AMT."
                confirmLabel="Sí, publicar"
                cancelLabel="No, volver"
                focusCancel
                loading={publishMut.isPending}
                onClose={() => setConfirmPublish(false)}
                onConfirm={() => publishMut.mutate()}
              />
            </>
          )}
        </div>
      )}

      {state?.status === "PUBLIC" && (
        <div className="flex items-start gap-3 rounded-md bg-green-500/10 p-3">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-green-500" />
          <div className="text-sm">
            <p className="font-medium">Visible públicamente</p>
            <p className="text-muted-foreground">
              Cualquier usuario AMT en la zona puede ver tu club y reservar
              pistas. Activo desde{" "}
              {state.bookingPublicAt
                ? formatInTimeZone(state.bookingPublicAt, timeZone, {
                    day: "numeric",
                    month: "numeric",
                    year: "numeric",
                  })
                : "—"}
              .
            </p>
          </div>
        </div>
      )}
    </section>
  );
}

/** Cada comprobación del back: qué dice cuando está hecha, cuando falta y a dónde ir. */
const CHECK_INFO: Record<
  ActivationCheckCode,
  { done: string; todo: (c: ActivationCheck) => string; href: string; link: string }
> = {
  COURTS: {
    done: "El club tiene pistas dadas de alta",
    todo: () => "Da de alta al menos una pista",
    href: "/mi-club",
    link: "Ir a Mi club",
  },
  OPERATING_HOURS: {
    done: "Horario de apertura configurado",
    todo: () => "Indica los días y las horas a las que abre el club",
    href: "/mi-club/reservas/horarios",
    link: "Ir a Horarios",
  },
  COURT_DURATIONS: {
    done: "Todas las pistas tienen sus duraciones",
    todo: (c) => `Faltan las duraciones de: ${c.missing.join(", ")}`,
    href: "/mi-club/reservas/pistas",
    link: "Ir a Pistas",
  },
  COURT_PRICES: {
    done: "Todas las duraciones tienen precio",
    todo: (c) => `Falta el precio de: ${c.missing.join(", ")}`,
    href: "/mi-club/reservas/precios",
    link: "Ir a Precios",
  },
};

/** Lo que falta para que haya huecos que reservar, cada cosa con su enlace. */
function ActivationChecklist({ readiness }: { readiness: ActivationReadiness }) {
  return (
    <div className="rounded-md border border-border bg-background p-3">
      <p className="mb-2 text-xs font-medium text-muted-foreground">
        {readiness.ready
          ? "Todo listo para que los jugadores vean huecos libres"
          : "Lo que falta para que los jugadores vean huecos libres"}
      </p>
      <ul className="space-y-2">
        {readiness.checks.map((c) => {
          const info = CHECK_INFO[c.code];
          return (
            <li key={c.code} className="flex items-start gap-2 text-sm">
              {c.ok ? (
                <CheckCircle2 aria-label="Hecho" className="mt-0.5 h-4 w-4 shrink-0 text-green-500" />
              ) : (
                <Circle aria-label="Pendiente" className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              )}
              <span className={c.ok ? "text-muted-foreground" : "text-foreground"}>
                {c.ok ? info.done : info.todo(c)}
                {!c.ok && (
                  <>
                    {" "}
                    <Link href={info.href} className="text-primary underline">
                      {info.link}
                    </Link>
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ── Testers ────────────────────────────────────────────────────────────────

function TestersSection({ clubId, timeZone }: { clubId: string; timeZone: string }) {
  const qc = useQueryClient();
  const canWrite = useClubAccess().can("settings", "write");
  const [showForm, setShowForm] = useState(false);
  const [selected, setSelected] = useState<Player | null>(null);
  const [validUntil, setValidUntil] = useState("");

  const query = useQuery({
    queryKey: bookingsQK.testers(clubId, false),
    queryFn: () => bookingsService.testers.list(clubId, false),
  });

  const add = useMutation({
    mutationFn: () =>
      bookingsService.testers.add(clubId, {
        userId: selected!.id,
        // Hora del club (su zona, la de sus reservas): sin zona, el back la
        // leía en la del servidor (UTC) y el tester duraba 1-2 h más
        validUntil: zonedDateTimeToIso(validUntil, timeZone),
      }),
    onSuccess: () => {
      toast.success("Tester añadido");
      setSelected(null);
      setValidUntil("");
      setShowForm(false);
      qc.invalidateQueries({ queryKey: ["bookings", "testers", clubId] });
      // El estado del módulo cuenta los testers activos («N tester(s)»)
      qc.invalidateQueries({ queryKey: bookingsQK.activation(clubId) });
    },
    onError: showErr,
  });

  const remove = useMutation({
    mutationFn: (testerId: string) =>
      bookingsService.testers.remove(clubId, testerId),
    onSuccess: () => {
      toast.success("Tester eliminado");
      qc.invalidateQueries({ queryKey: ["bookings", "testers", clubId] });
      qc.invalidateQueries({ queryKey: bookingsQK.activation(clubId) });
    },
    onError: showErr,
  });

  const testers = query.data ?? [];

  return (
    <section className="rounded-lg border border-border bg-card p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-medium">
          <Users className="mr-1 inline-block h-3.5 w-3.5" />
          Testers
        </h2>
        {canWrite && (
          <Button variant="outline" size="sm" onClick={() => setShowForm((s) => !s)}>
            <Plus className="h-3.5 w-3.5" /> Añadir
          </Button>
        )}
      </div>
      <p className="mb-4 text-xs text-muted-foreground">
        Usuarios AMT que pueden ver y reservar mientras el club está en modo
        prueba. Si no especificas fecha, expiran en 7 días.
      </p>

      {canWrite && showForm && (
        <div className="mb-4 rounded-md border border-border bg-background p-3 space-y-3">
          {selected ? (
            <div className="flex items-center justify-between rounded border border-primary/30 bg-primary/5 px-3 py-2">
              <div className="text-sm">
                <div className="font-medium">{selected.name}</div>
                {selected.email && (
                  <div className="text-xs text-muted-foreground">{selected.email}</div>
                )}
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSelected(null)}
                aria-label="Cambiar jugador"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          ) : (
            <PlayerSearch onPick={setSelected} />
          )}

          <div>
            <label className="mb-1 block text-xs text-muted-foreground">
              Válido hasta (opcional, por defecto 7 días)
            </label>
            <input
              type="datetime-local"
              value={validUntil}
              onChange={(e) => setValidUntil(e.target.value)}
              className="w-full rounded border border-border bg-background px-2 py-1.5 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => { setShowForm(false); setSelected(null); }}>
              Cancelar
            </Button>
            <Button
              size="sm"
              onClick={() => add.mutate()}
              disabled={add.isPending || !selected}
            >
              {add.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Añadir"}
            </Button>
          </div>
        </div>
      )}

      {query.isLoading ? (
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      ) : testers.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          Sin testers activos
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {testers.map((t) => (
            <li key={t.id} className="flex items-center justify-between py-2">
              <div>
                <p className="text-sm font-medium">{t.user?.name ?? "—"}</p>
                <p className="text-xs text-muted-foreground">
                  {t.user?.email ? `${t.user.email} · ` : ""}Hasta{" "}
                  {formatInTimeZone(t.validUntil, timeZone, {
                    dateStyle: "short",
                    timeStyle: "short",
                  })}
                </p>
              </div>
              {canWrite && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => remove.mutate(t.id)}
                  title="Eliminar"
                >
                  <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ── Helpers ─────────────────────────────────────────────────────────────────

function showErr(err: unknown) {
  const msg =
    (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
    (err as Error)?.message ??
    "Error";
  toast.error(msg);
}

/** Buscador de jugadores AMT por nombre/email con debounce. */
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

  return (
    <div className="space-y-1">
      <div className="relative">
        <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
        <input
          type="text"
          placeholder="Buscar jugador AMT por nombre o email…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="w-full rounded border border-border bg-background py-1.5 pl-7 pr-2 text-sm"
        />
      </div>
      {debounced.length >= 2 && (
        <div className="max-h-48 overflow-y-auto rounded border border-border bg-background">
          {query.isLoading ? (
            <div className="flex items-center justify-center p-3">
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
            </div>
          ) : (query.data ?? []).length === 0 ? (
            <p className="p-3 text-xs text-muted-foreground">Sin resultados.</p>
          ) : (
            <ul>
              {(query.data ?? []).slice(0, 8).map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => { onPick(p); setQ(""); setDebounced(""); }}
                    className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-sm hover:bg-muted"
                  >
                    <span>
                      <span className="font-medium">{p.name}</span>
                      {p.email && (
                        <span className="ml-2 text-xs text-muted-foreground">{p.email}</span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
