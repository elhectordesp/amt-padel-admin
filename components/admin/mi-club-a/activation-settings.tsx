"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { Circle, CircleCheck, Globe, Plus, Send, Trash2, Users } from "lucide-react";
import { toast } from "@/lib/toast";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { ClubOnlyPage, SettingsLoading } from "@/components/admin/mi-club-a/settings-states";
import { PersonPicker } from "@/components/admin/person-picker";
import { SettingsPage } from "@/components/shell/settings-nav";
import { Banner } from "@/components/ui/banner";
import { Button, IconButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import { Table } from "@/components/ui/table";
import { formatCount } from "@/lib/format";
import type { PersonOption } from "@/lib/person";
import { adminService } from "@/lib/services/admin";
import { bookingsService, bookingsQK } from "@/lib/services/bookings";
import { useClubAccess } from "@/lib/use-club-access";
import { useClubTimeZone } from "@/lib/use-club-time-zone";
import { useRole, isClub } from "@/lib/use-role";
import { formatInTimeZone, zonedDateTimeToIso } from "@/lib/utils/time-zone";
import type { Player } from "@/types";
import type { ActivationCheck, ActivationCheckCode, ActivationReadiness } from "@/types/bookings";

const TITLE = "Reservas en la app";

function errorMessage(err: unknown): string {
  return (
    (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
    (err as Error)?.message ??
    "Error"
  );
}

/**
 * /mi-club/reservas/activacion en el diseño nuevo (R5 E1, T4): «Reservas en la app», el ciclo del
 * módulo (pedir la activación a AMT, probarlo con jugadores de prueba y abrirlo al público) y la
 * gestión de esos jugadores de prueba. Aquí son acciones inmediatas (pedir, publicar, añadir,
 * quitar), no un borrador: no hay «Guardar» en el pie. Las fechas van en la zona del club; sin
 * saberla no se pinta ninguna. Es también lo que enseñaba la portada `/mi-club/reservas` (el
 * estado de la activación), que ahora redirige a la primera sección.
 */
export function ActivationSettings() {
  const { role, clubId } = useRole();
  const enabled = !!clubId && isClub(role);
  // Pedir la activación, publicar o gestionar jugadores de prueba es de quien escribe la configuración
  const canWrite = useClubAccess().can("settings", "write");
  const clubTimeZone = useClubTimeZone(clubId ?? null, enabled);

  if (role === null) return <SettingsLoading title={TITLE} />;
  if (!enabled) return <ClubOnlyPage title={TITLE} />;

  return (
    <SettingsPage
      title={TITLE}
      subtitle="Pide la activación a AMT cuando hayas terminado de configurar horarios, pistas, precios y extras. Una vez aprobada, podrás usar las reservas en modo de prueba con tus jugadores de prueba y, después, abrirlas al público."
    >
      <div className="space-y-6">
        {!canWrite && (
          <Banner tone="info">
            Puedes ver el estado y los jugadores de prueba, pero tu rol no permite pedir la activación ni gestionarlos.
          </Banner>
        )}

        {/* Las fechas (y la del jugador de prueba, al mandarla) van en la zona del club: sin ella no se pinta ninguna */}
        {clubTimeZone.isError ? (
          <ErrorState message="No se pudieron cargar los datos del club." onRetry={() => void clubTimeZone.refetch()} />
        ) : !clubTimeZone.timeZone ? (
          <Skeleton variant="block" />
        ) : (
          <>
            <LifecycleSection clubId={clubId!} timeZone={clubTimeZone.timeZone} canWrite={canWrite} />
            <TestersSection clubId={clubId!} timeZone={clubTimeZone.timeZone} canWrite={canWrite} />
          </>
        )}
      </div>
    </SettingsPage>
  );
}

// ── Ciclo del módulo ───────────────────────────────────────────────────────

const DATE_ONLY = { day: "numeric", month: "numeric", year: "numeric" } as const;

/** Cuántos jugadores de prueba pueden ver y reservar mientras el club está en modo de prueba. */
function activeTestersText(count: number): string {
  if (count === 0) return "Todavía no hay ningún jugador de prueba activo, así que nadie puede ver ni reservar.";
  return `Solo ${formatCount(count, "jugador de prueba activo puede", "jugadores de prueba activos pueden")} ver y reservar.`;
}

function LifecycleSection({ clubId, timeZone, canWrite }: { clubId: string; timeZone: string; canWrite: boolean }) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: bookingsQK.activation(clubId),
    queryFn: () => bookingsService.activation.state(clubId),
  });
  const [confirmPublish, setConfirmPublish] = useState(false);

  const requestMut = useMutation({
    mutationFn: () => bookingsService.activation.request(clubId),
    onSuccess: () => toast.success("Solicitud enviada al equipo de AMT"),
    onError: (err: unknown) => toast.error(errorMessage(err)),
    // También con error: el back pudo rechazarla por lo que falta, o ya había una solicitud,
    // y la página tiene que enseñar lo que hay ahora
    onSettled: () => qc.invalidateQueries({ queryKey: bookingsQK.activation(clubId) }),
  });

  const publishMut = useMutation({
    mutationFn: () => bookingsService.activation.publish(clubId),
    onSuccess: () => toast.success("Club publicado"),
    onError: (err: unknown) => toast.error(errorMessage(err)),
    onSettled: () => {
      setConfirmPublish(false);
      qc.invalidateQueries({ queryKey: bookingsQK.activation(clubId) });
    },
  });

  if (query.isLoading) return <Skeleton variant="block" />;
  const state = query.data;
  if (!state) {
    return <ErrorState message="No se pudo cargar el estado de las reservas en la app." onRetry={() => void query.refetch()} />;
  }

  // Sin lo necesario para tener huecos, el back rechazaría la solicitud
  const notReady = state.readiness?.ready === false;

  if (state.status === "INACTIVE" && state.bookingActivationRequestedAt) {
    return (
      <Banner tone="info" title="Solicitud enviada, pendiente de AMT">
        Enviada el {formatInTimeZone(state.bookingActivationRequestedAt, timeZone, DATE_ONLY)}. Cuando AMT la apruebe,
        las reservas pasarán a modo de prueba con tus jugadores de prueba.
      </Banner>
    );
  }

  if (state.status === "INACTIVE") {
    return (
      <div className="space-y-4">
        <Banner tone="warning" title="Las reservas en la app no están activadas">
          Configura primero horarios, pistas, precios y extras. Cuando esté todo listo, solicita la activación al equipo
          de AMT.
        </Banner>
        {state.readiness && <ActivationChecklist readiness={state.readiness} />}
        {canWrite && (
          <div className="flex flex-wrap items-center gap-3">
            <Button
              iconStart={Send}
              loading={requestMut.isPending}
              loadingLabel="Enviando…"
              disabled={notReady}
              onClick={() => requestMut.mutate()}
            >
              Solicitar activación
            </Button>
            {notReady && (
              <p className="text-sm text-muted-foreground">
                Completa los pasos pendientes de la lista para poder solicitarla.
              </p>
            )}
          </div>
        )}
      </div>
    );
  }

  if (state.status === "TESTER_MODE") {
    return (
      <div className="space-y-4">
        <Banner tone="info" title="Modo de prueba">
          Aprobado por AMT. {activeTestersText(state.activeTesterCount)} Cuando estés listo, abre las reservas al
          público.
        </Banner>
        {canWrite && (
          <>
            <div>
              <Button iconStart={Globe} onClick={() => setConfirmPublish(true)}>
                Publicar al público
              </Button>
            </div>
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
    );
  }

  // PUBLIC
  return (
    <Banner tone="success" title="Visible públicamente">
      Cualquier usuario AMT en la zona puede ver tu club y reservar pistas.
      {state.bookingPublicAt ? ` Activo desde ${formatInTimeZone(state.bookingPublicAt, timeZone, DATE_ONLY)}.` : ""}
    </Banner>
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
    <Card
      title={
        readiness.ready
          ? "Todo listo para que los jugadores vean huecos libres"
          : "Lo que falta para que los jugadores vean huecos libres"
      }
    >
      <ul className="space-y-2">
        {readiness.checks.map((c) => {
          const info = CHECK_INFO[c.code];
          return (
            <li key={c.code} className="flex items-start gap-2 text-sm">
              {c.ok ? (
                <CircleCheck role="img" aria-label="Hecho" className="mt-0.5 size-4 shrink-0 text-success" />
              ) : (
                <Circle role="img" aria-label="Pendiente" className="mt-0.5 size-4 shrink-0 text-warning" />
              )}
              <span className={c.ok ? "text-muted-foreground" : "text-foreground"}>
                {c.ok ? info.done : info.todo(c)}
                {!c.ok && (
                  <>
                    {" "}
                    <Link href={info.href} className="font-medium underline underline-offset-2">
                      {info.link}
                    </Link>
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

// ── Jugadores de prueba ────────────────────────────────────────────────────

type TesterOption = PersonOption & { kind: "player" };

/** La búsqueda de jugadores AMT por nombre o email, como opciones del selector de persona. */
function searchPlayers(q: string): Promise<TesterOption[]> {
  return adminService.players.search(q).then((rows: Player[]) =>
    rows.slice(0, 8).map((p): TesterOption => ({ id: p.id, kind: "player", name: p.name, phone: p.phone, email: p.email })),
  );
}

function TestersSection({ clubId, timeZone, canWrite }: { clubId: string; timeZone: string; canWrite: boolean }) {
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState<TesterOption | null>(null);
  const [validUntil, setValidUntil] = useState("");

  const query = useQuery({
    queryKey: bookingsQK.testers(clubId, false),
    queryFn: () => bookingsService.testers.list(clubId, false),
  });

  const closeForm = () => {
    setAdding(false);
    setSelected(null);
    setValidUntil("");
  };

  const add = useMutation({
    mutationFn: () =>
      bookingsService.testers.add(clubId, {
        userId: selected!.id,
        // Hora del club (su zona, la de sus reservas): sin zona, el back la leía en la del
        // servidor (UTC) y el jugador de prueba duraba 1-2 h más
        validUntil: zonedDateTimeToIso(validUntil, timeZone),
      }),
    onSuccess: () => {
      toast.success("Jugador de prueba añadido");
      closeForm();
      qc.invalidateQueries({ queryKey: ["bookings", "testers", clubId] });
      // El estado del módulo cuenta los jugadores de prueba activos
      qc.invalidateQueries({ queryKey: bookingsQK.activation(clubId) });
    },
    onError: (err: unknown) => toast.error(errorMessage(err)),
  });

  const remove = useMutation({
    mutationFn: (testerId: string) => bookingsService.testers.remove(clubId, testerId),
    onSuccess: () => {
      toast.success("Jugador de prueba quitado");
      qc.invalidateQueries({ queryKey: ["bookings", "testers", clubId] });
      qc.invalidateQueries({ queryKey: bookingsQK.activation(clubId) });
    },
    onError: (err: unknown) => toast.error(errorMessage(err)),
  });

  const testers = query.data ?? [];
  const openForm = () => setAdding(true);

  return (
    <section aria-labelledby="testers-title" className="space-y-3">
      <div>
        <h2 id="testers-title" className="text-base font-semibold">
          Jugadores de prueba
        </h2>
        <p className="text-sm text-muted-foreground">
          Usuarios AMT que pueden ver y reservar mientras el club está en modo de prueba. Si no pones fecha, caducan a
          los 7 días.
        </p>
      </div>

      {query.isLoading ? (
        <Skeleton variant="table" rows={2} />
      ) : query.isError ? (
        <ErrorState message="No se pudieron cargar los jugadores de prueba." onRetry={() => void query.refetch()} />
      ) : testers.length === 0 ? (
        <Card>
          <EmptyState
            kind="first-use"
            icon={Users}
            title="Sin jugadores de prueba activos"
            description={canWrite ? "Añade a quien quieras que pruebe las reservas antes de abrirlas a todos." : undefined}
            action={
              canWrite ? (
                <Button iconStart={Plus} onClick={openForm}>
                  Añadir jugador de prueba
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <Table
          label="Jugadores de prueba"
          title={formatCount(testers.length, "jugador de prueba activo", "jugadores de prueba activos")}
          actions={
            canWrite ? (
              <Button variant="secondary" size="sm" iconStart={Plus} onClick={openForm}>
                Añadir jugador de prueba
              </Button>
            ) : undefined
          }
        >
          <Table.Head>
            <Table.Col primary>Jugador</Table.Col>
            <Table.Col>Válido hasta</Table.Col>
            {canWrite && <Table.Col actions>Acciones</Table.Col>}
          </Table.Head>
          {testers.map((t) => (
            <Table.Row key={t.id}>
              <Table.Cell>
                <span className="font-medium">{t.user?.name ?? "—"}</span>
                {t.user?.email && <span className="block text-sm text-muted-foreground">{t.user.email}</span>}
              </Table.Cell>
              <Table.Cell>{formatInTimeZone(t.validUntil, timeZone, { dateStyle: "short", timeStyle: "short" })}</Table.Cell>
              {canWrite && (
                <Table.Cell>
                  <IconButton
                    label={`Quitar a ${t.user?.name ?? "este jugador"}`}
                    icon={Trash2}
                    size="sm"
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(t.id)}
                  />
                </Table.Cell>
              )}
            </Table.Row>
          ))}
        </Table>
      )}

      {canWrite && adding && (
        <Modal
          open
          onOpenChange={(next) => {
            if (!next) closeForm();
          }}
          title="Añadir jugador de prueba"
          busy={add.isPending}
          dirty={selected !== null || validUntil !== ""}
          footer={
            <ModalFooter
              secondary={
                <Button variant="secondary" size="md" disabled={add.isPending} onClick={closeForm}>
                  Cancelar
                </Button>
              }
              primary={
                <Button
                  type="submit"
                  form="tester-form"
                  size="md"
                  disabled={!selected}
                  loading={add.isPending}
                  loadingLabel="Añadiendo…"
                >
                  Añadir
                </Button>
              }
            />
          }
        >
          <form
            id="tester-form"
            noValidate
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (selected) add.mutate();
            }}
          >
            <PersonPicker
              label="Jugador"
              required
              value={selected}
              onChange={(person) => setSelected(person && person.kind !== "free" ? person : null)}
              search={searchPlayers}
              quickCreate={false}
              placeholder="Buscar jugador AMT por nombre o email"
            />
            <Field label="Válido hasta" optional hint="Si no pones fecha, vale 7 días." id="tester-valid-until">
              <Input type="datetime-local" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
            </Field>
          </form>
        </Modal>
      )}
    </section>
  );
}
