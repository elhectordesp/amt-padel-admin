import { BookingResultPanel } from "@/components/admin/booking-result-panel";
import { Card } from "@/components/ui/card";
import { PersonName } from "@/components/ui/person-name";
import { StatusChip } from "@/components/ui/status-chip";
import { formatAmountCents, formatDateTimeShort } from "@/lib/format";
import type { StatusTone } from "@/lib/status";
import { MODE_LABELS } from "@/lib/utils/booking-labels";
import { bookingCapacity } from "@/lib/utils/booking-participants";
import type { Booking, BookingParticipantStatus } from "@/types/bookings";

const PARTICIPANT_STATUS: Record<BookingParticipantStatus, { tone: StatusTone; label: string }> = {
  INVITED:       { tone: "warning", label: "Invitado" },
  ACCEPTED:      { tone: "success", label: "Confirmado" },
  AUTO_ACCEPTED: { tone: "success", label: "Confirmado" },
  DECLINED:      { tone: "neutral", label: "Rechazó" },
  REMOVED:       { tone: "neutral", label: "Eliminado" },
};

/** Una fila de datos: el rótulo a la izquierda y el valor a la derecha (debajo en el móvil). */
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-x-4 gap-y-0.5 py-1.5 sm:grid-cols-[9rem_1fr]">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

/**
 * Lo que la ficha A de una reserva enseña además del cobro, como la ficha de
 * hoy (R2a E3-5, «el resto, tal cual»): los detalles, los participantes, el
 * resultado (`BookingResultPanel`), las notas, la cancelación, las normas
 * aceptadas y los datos de la reserva. Fechas y horas en la zona del club.
 */
export function BookingDetailInfo({ booking: b, timeZone }: { booking: Booking; timeZone: string }) {
  const at = (iso: string) => formatDateTimeShort(iso, timeZone);
  const isOpen = b.matchMode === "OPEN";
  const participants = b.participants ?? [];
  const extras = b.priceBreakdown.extras;

  return (
    <>
      <Card title="Detalles">
        <dl>
          <Row label="Pista">
            {b.court?.name ?? "—"}
            {b.court && (
              <span className="text-muted-foreground">
                {b.court.isIndoor ? " · cubierta" : ""} · {b.court.type === "SINGLES" ? "individual" : "dobles"}
              </span>
            )}
          </Row>
          <Row label="Modo">{MODE_LABELS[b.matchMode]}</Row>
          <Row label="Precio">
            <span className="font-semibold tabular-nums">{formatAmountCents(b.priceCents)}</span>
            {extras.length > 0 && (
              <span className="block text-xs text-muted-foreground">
                Incluye: {extras.map((e) => `${e.name} (${formatAmountCents(e.cents)})`).join(", ")}
              </span>
            )}
          </Row>
          {b.isCompetitive && <Row label="Partido">Competitivo</Row>}
          {isOpen && b.openMatchSlotsRemaining !== null && (
            <Row label="Plazas libres">
              {b.openMatchSlotsRemaining} de {bookingCapacity(b)}
            </Row>
          )}
          {isOpen && (b.openMatchMinLspa !== null || b.openMatchMaxLspa !== null) && (
            <Row label="Rango LSPA">
              {b.openMatchMinLspa ?? "—"} a {b.openMatchMaxLspa ?? "—"}
            </Row>
          )}
        </dl>
      </Card>

      <Card title={`Participantes (${participants.length})`}>
        {participants.length === 0 ? (
          <p className="text-sm text-muted-foreground">Sin participantes registrados.</p>
        ) : (
          <ul aria-label="Participantes" className="divide-y divide-border">
            {participants.map((p) => {
              const status = PARTICIPANT_STATUS[p.status];
              return (
                <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                  <div className="min-w-0 flex-1">
                    <PersonName person={{ name: p.user?.name ?? p.guestName ?? "Invitado sin nombre", hasApp: !!p.userId }} />
                    {(p.isCreator || p.user?.email) && (
                      <span className="block truncate text-xs text-muted-foreground">
                        {[p.isCreator && "Hizo la reserva", p.user?.email].filter(Boolean).join(" · ")}
                      </span>
                    )}
                  </div>
                  <StatusChip tone={status.tone}>{status.label}</StatusChip>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {/* El resultado, desde que empieza el partido */}
      {(b.result || ["IN_PROGRESS", "COMPLETED", "WITHOUT_RESULT"].includes(b.status)) && (
        <Card title="Resultado">
          <BookingResultPanel booking={b} timeZone={timeZone} />
        </Card>
      )}

      {b.notes && (
        <Card title="Notas del creador">
          <p className="text-sm whitespace-pre-wrap">{b.notes}</p>
        </Card>
      )}

      {b.status === "CANCELLED" && (
        <Card title="Cancelación">
          <dl>
            <Row label="Cancelada el">{b.cancelledAt ? at(b.cancelledAt) : "—"}</Row>
            {b.cancellationReason && <Row label="Motivo">{b.cancellationReason}</Row>}
          </dl>
        </Card>
      )}

      {b.rulesAcceptedAt && (
        <Card title="Normas">
          <p className="text-sm text-muted-foreground">
            Aceptadas el {at(b.rulesAcceptedAt)}
            {b.rulesVersion && ` (versión ${b.rulesVersion})`}
          </p>
        </Card>
      )}

      <Card title="Datos de la reserva">
        <dl>
          <Row label="Código">{b.shortCode}</Row>
          <Row label="Creada">{at(b.createdAt)}</Row>
          <Row label="Actualizada">{at(b.updatedAt)}</Row>
          {b.reminder24hSentAt && <Row label="Recordatorio 24 h">{at(b.reminder24hSentAt)}</Row>}
          {b.reminder2hSentAt && <Row label="Recordatorio 2 h">{at(b.reminder2hSentAt)}</Row>}
        </dl>
      </Card>
    </>
  );
}
