"use client";

import { Activity, BarChart3, History, Trophy } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { auditActionText, auditResourceLabel, levelLabel } from "@/lib/constants";
import { categoryLabel } from "@/lib/category-gender";
import { formatDateTimeShort } from "@/lib/format";
import { registrationStatusChip } from "@/lib/utils/registration-chips";
import {
  DEFAULT_TIME_ZONE, dateOnlyKey, formatDayKey, formatInTimeZone, tournamentTimeZone,
} from "@/lib/utils/time-zone";
import type { AuditLogEntry, CategoryChange, PlayerMatch, PlayerRegistrationEntry } from "@/types";

/** Las fechas de las tablas, como las enseñaba toLocaleDateString («20/11/2026»). */
const DATE_NUMERIC: Intl.DateTimeFormatOptions = { day: "numeric", month: "numeric", year: "numeric" };

/** Sus inscripciones en torneos, ligas y ruedas, con su estado y su cobro. */
export function JugadorInscripciones({ registrations }: { registrations: readonly PlayerRegistrationEntry[] }) {
  if (registrations.length === 0) {
    return <EmptyState kind="first-use" icon={Trophy} title="Sin inscripciones registradas" />;
  }
  return (
    <Table label="Inscripciones del jugador">
      <Table.Head>
        <Table.Col primary>Torneo</Table.Col>
        <Table.Col>Fecha</Table.Col>
        <Table.Col>Categoría</Table.Col>
        <Table.Col status>Estado</Table.Col>
        <Table.Col status>Cobro</Table.Col>
      </Table.Head>
      {registrations.map((r) => {
        const status = registrationStatusChip(r.status);
        return (
          <Table.Row key={r.id}>
            <Table.Cell><span className="font-semibold">{r.tournament}</span></Table.Cell>
            {/* Fecha de calendario: con la zona del navegador, al oeste de UTC salía el día anterior */}
            <Table.Cell>{formatDayKey(dateOnlyKey(r.startDate), DATE_NUMERIC)}</Table.Cell>
            <Table.Cell>{categoryLabel(r)}</Table.Cell>
            <Table.Cell><StatusChip tone={status.tone}>{status.label}</StatusChip></Table.Cell>
            <Table.Cell>
              <StatusChip tone={r.paid ? "success" : "warning"}>{r.paid ? "Cobrado" : "Sin cobrar"}</StatusChip>
            </Table.Cell>
          </Table.Row>
        );
      })}
    </Table>
  );
}

/** Los partidos que ha jugado, con su resultado. */
export function JugadorPartidos({ matches }: { matches: readonly PlayerMatch[] }) {
  if (matches.length === 0) {
    return <EmptyState kind="first-use" icon={BarChart3} title="Sin partidos registrados" />;
  }
  return (
    <Table label="Historial de partidos">
      <Table.Head>
        <Table.Col>Fecha</Table.Col>
        <Table.Col primary>Torneo</Table.Col>
        <Table.Col priority={2}>Categoría</Table.Col>
        <Table.Col label="Resultado">Resultado</Table.Col>
        <Table.Col status>Ganó</Table.Col>
      </Table.Head>
      {matches.map((m) => (
        <Table.Row key={m.id}>
          {/* En la zona de su torneo (la manda el back), no en la del navegador */}
          <Table.Cell>{m.date ? formatInTimeZone(m.date, tournamentTimeZone(m), DATE_NUMERIC) : "—"}</Table.Cell>
          <Table.Cell><span className="font-semibold">{m.tournament}</span></Table.Cell>
          <Table.Cell>{m.category}</Table.Cell>
          <Table.Cell>
            <p>
              <span className="font-medium">{m.team1.join(" / ")}</span>
              {m.sets1.length > 0 && (
                <span className="ml-2 text-xs text-muted-foreground tabular-nums">
                  {m.sets1.map((s, i) => `${s}-${m.sets2[i]}`).join("  ")}
                </span>
              )}
            </p>
            <p className="text-muted-foreground">{m.team2.join(" / ")}</p>
          </Table.Cell>
          <Table.Cell>
            <StatusChip tone={m.isWinner ? "success" : "danger"}>{m.isWinner ? "Victoria" : "Derrota"}</StatusChip>
          </Table.Cell>
        </Table.Row>
      ))}
    </Table>
  );
}

/** Lo que han hecho los administradores sobre este jugador. */
export function JugadorActividad({ entries, playerName }: { entries: readonly AuditLogEntry[]; playerName: string }) {
  if (entries.length === 0) {
    return <EmptyState kind="first-use" icon={Activity} title="Sin actividad registrada" />;
  }
  return (
    <Table label="Actividad de los administradores">
      <Table.Head>
        <Table.Col primary>Acción</Table.Col>
        <Table.Col>Quién</Table.Col>
        <Table.Col priority={2}>Cuándo</Table.Col>
        <Table.Col priority={2}>Sobre</Table.Col>
      </Table.Head>
      {entries.map((entry) => (
        <Table.Row key={entry.id}>
          <Table.Cell><span className="font-semibold">{auditActionText(entry, playerName)}</span></Table.Cell>
          <Table.Cell>{entry.adminName}</Table.Cell>
          <Table.Cell>{formatDateTimeShort(entry.createdAt, DEFAULT_TIME_ZONE)}</Table.Cell>
          <Table.Cell>{auditResourceLabel(entry.resource)}</Table.Cell>
        </Table.Row>
      ))}
    </Table>
  );
}

/** Los cambios de categoría que se le han hecho, con su motivo. */
export function JugadorCategorias({ changes }: { changes: readonly CategoryChange[] }) {
  if (changes.length === 0) {
    return <EmptyState kind="first-use" icon={History} title="Sin cambios de categoría registrados" />;
  }
  return (
    <Table label="Historial de categoría">
      <Table.Head>
        <Table.Col primary>Fecha</Table.Col>
        <Table.Col>De</Table.Col>
        <Table.Col>A</Table.Col>
        <Table.Col priority={2}>Motivo</Table.Col>
        <Table.Col priority={2}>Admin</Table.Col>
      </Table.Head>
      {changes.map((ch) => (
        <Table.Row key={ch.id}>
          <Table.Cell><span className="font-semibold">{formatInTimeZone(ch.date, DEFAULT_TIME_ZONE, DATE_NUMERIC)}</span></Table.Cell>
          <Table.Cell><StatusChip tone="neutral">{levelLabel(ch.from)}</StatusChip></Table.Cell>
          <Table.Cell><StatusChip tone="primary">{levelLabel(ch.to)}</StatusChip></Table.Cell>
          <Table.Cell>{ch.reason}</Table.Cell>
          <Table.Cell>{ch.adminName}</Table.Cell>
        </Table.Row>
      ))}
    </Table>
  );
}
