"use client";

import { useId } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ErrorState } from "@/components/admin/error-state";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Table } from "@/components/ui/table";
import { formatDateTimeShort } from "@/lib/format";
import { clubMessagesQK, clubMessagesService } from "@/lib/services/club-messages";
import { describeSegment } from "@/lib/utils/club-messages";
import { DEFAULT_TIME_ZONE } from "@/lib/utils/time-zone";

/**
 * Lo que el club ha enviado a sus clientes (R2b E4), de 20 en 20 (lo que
 * devuelve el back). Lo ve también quien solo lee clientes. La fecha, en hora de
 * España, como siempre.
 */
export function MessageHistory({
  clubId,
  canWrite,
  page,
  onPageChange,
}: {
  clubId: string;
  canWrite: boolean;
  page: number;
  onPageChange: (page: number) => void;
}) {
  const headingId = useId();
  const history = useQuery({
    queryKey: clubMessagesQK.list(clubId, page),
    queryFn: () => clubMessagesService.list(clubId, page),
    placeholderData: (prev) => prev,
  });

  const items = history.data?.items ?? [];
  const totalPages = Math.max(1, Math.ceil((history.data?.total ?? 0) / (history.data?.pageSize ?? 20)));

  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} className="mb-3 text-lg font-semibold text-foreground">
        Mensajes enviados
      </h2>

      {history.isError ? (
        <Card>
          <ErrorState message="No se pudo cargar el historial." onRetry={() => void history.refetch()} />
        </Card>
      ) : history.isLoading ? (
        <Skeleton variant="table" rows={4} />
      ) : items.length === 0 ? (
        <Card>
          <EmptyState
            kind="first-use"
            title={canWrite ? "Aún no has enviado ningún mensaje" : "El club aún no ha enviado ningún mensaje"}
            description={canWrite ? "Lo que envíes aparecerá aquí." : undefined}
          />
        </Card>
      ) : (
        <Table label="Mensajes enviados">
          <Table.Head>
            <Table.Col primary>Mensaje</Table.Col>
            <Table.Col>Fecha</Table.Col>
            <Table.Col>Clientes</Table.Col>
            <Table.Col>Push</Table.Col>
            <Table.Col>Emails</Table.Col>
            <Table.Col>Fallidos</Table.Col>
          </Table.Head>
          {items.map((m) => (
            <Table.Row key={m.id}>
              <Table.Cell>
                <p className="font-medium break-words text-foreground">{m.title}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {m.sentBy.name} · {describeSegment(m.segment)}
                </p>
              </Table.Cell>
              <Table.Cell>
                <span className="text-muted-foreground">{formatDateTimeShort(m.createdAt, DEFAULT_TIME_ZONE)}</span>
              </Table.Cell>
              <Table.Cell>
                <span className="tabular-nums">{m.recipientCount}</span>
              </Table.Cell>
              <Table.Cell>
                <span className="tabular-nums">{m.sendPush ? m.pushCount : "—"}</span>
              </Table.Cell>
              <Table.Cell>
                <span className="tabular-nums">{m.sendEmail ? m.emailCount : "—"}</span>
                {m.sendEmail && m.emailPendingCount > 0 && (
                  <span className="ml-1 text-xs text-muted-foreground">(+{m.emailPendingCount} pendientes)</span>
                )}
              </Table.Cell>
              <Table.Cell>
                <span className={m.sendEmail && m.emailFailedCount > 0 ? "tabular-nums text-danger" : "tabular-nums"}>
                  {m.sendEmail ? m.emailFailedCount : "—"}
                </span>
              </Table.Cell>
            </Table.Row>
          ))}
        </Table>
      )}

      {totalPages > 1 && !history.isError && (
        <nav aria-label="Paginación del historial" className="mt-3 flex items-center justify-between gap-3 text-sm text-muted-foreground">
          <Button
            variant="secondary"
            size="md"
            iconStart={ChevronLeft}
            disabled={page <= 1 || history.isPlaceholderData}
            onClick={() => onPageChange(Math.max(1, page - 1))}
          >
            Anterior
          </Button>
          <span>
            Página {page} de {totalPages}
          </span>
          <Button
            variant="secondary"
            size="md"
            iconEnd={ChevronRight}
            disabled={page >= totalPages || history.isPlaceholderData}
            onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          >
            Siguiente
          </Button>
        </nav>
      )}

      <p className="mt-3 text-xs text-muted-foreground">
        «Fallidos» son emails que no se pudieron mandar. Los emails salen poco a poco: las cifras pueden tardar unos minutos
        en completarse.
      </p>
    </section>
  );
}
