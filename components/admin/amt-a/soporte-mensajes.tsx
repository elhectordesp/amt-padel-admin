"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCheck, ChevronRight, Eye, RefreshCw } from "lucide-react";
import { ErrorState } from "@/components/admin/error-state";
import { Pagination, useKeepPageInRange, usePagination } from "@/components/admin/pagination";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchInput } from "@/components/ui/input";
import { RowActions } from "@/components/ui/row-actions";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { adminService } from "@/lib/services/admin";
import type { StatusTone } from "@/lib/status";
import { toast } from "@/lib/toast";
import { paginate } from "@/lib/utils/pagination";
import { matchesSearch } from "@/lib/utils/search";
import type { SupportMessage, SupportStatus } from "@/types";

const SUBJECT_LABEL: Record<string, string> = {
  INSCRIPCIONES: "Inscripciones",
  RESULTADOS:    "Resultados",
  CUENTA:        "Mi cuenta",
  TECNICO:       "Problema técnico",
  OTRO:          "Otro",
};

const STATUS_CHIP: Record<SupportStatus, { label: string; tone: StatusTone }> = {
  NEW:      { label: "Nuevo",    tone: "warning" },
  READ:     { label: "Leído",    tone: "info" },
  RESOLVED: { label: "Resuelto", tone: "success" },
};

type Filter = "ALL" | SupportStatus;

const FILTERS = [
  { value: "ALL",      label: "Todos" },
  { value: "NEW",      label: "Nuevos" },
  { value: "READ",     label: "Leídos" },
  { value: "RESOLVED", label: "Resueltos" },
] as const satisfies readonly { value: Filter; label: string }[];

/** Cuelga de aquí la caché de los mensajes de cada filtro. */
const QUERY_KEY = "admin-support";

/**
 * Quién escribe: nombre y apellidos y, si no los tiene (cuentas antiguas o un
 * back anterior, que solo mandaba `name`), su nombre completo.
 */
function senderName(user: SupportMessage["user"]): string {
  const full = [user.firstName, user.lastName].filter(Boolean).join(" ");
  return full || user.name;
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("es-ES", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

/** Un mensaje: el remitente abre el texto entero (y lo pasa a «Leído» si era nuevo) y las acciones cambian su estado. */
function MessageRow({
  msg, updating, onStatus,
}: {
  msg: SupportMessage;
  updating: boolean;
  onStatus: (id: string, status: SupportStatus) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const name = senderName(msg.user);
  const chip = STATUS_CHIP[msg.status];

  return (
    <Table.Row>
      <Table.Cell>
        <button
          type="button"
          aria-expanded={expanded}
          data-touch="expand"
          onClick={() => {
            setExpanded((v) => !v);
            if (msg.status === "NEW") onStatus(msg.id, "READ");
          }}
          className="flex w-full items-start gap-2 text-left"
        >
          <ChevronRight aria-hidden className={`mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform ${expanded ? "rotate-90" : ""}`} />
          <span className="min-w-0">
            <span className="block text-sm font-semibold">{name}</span>
            {msg.user.email && <span className="block text-xs text-muted-foreground">{msg.user.email}</span>}
          </span>
        </button>
        <p className={`mt-1 pl-6 text-sm text-muted-foreground ${expanded ? "whitespace-pre-wrap" : "line-clamp-1"}`}>
          {msg.message}
        </p>
      </Table.Cell>
      <Table.Cell>{SUBJECT_LABEL[msg.subject] ?? msg.subject}</Table.Cell>
      <Table.Cell>
        <StatusChip tone={chip.tone}>{chip.label}</StatusChip>
      </Table.Cell>
      <Table.Cell className="whitespace-nowrap text-muted-foreground">{formatDate(msg.createdAt)}</Table.Cell>
      <Table.Cell>
        <RowActions
          primary={
            msg.status !== "RESOLVED" ? (
              <Button
                variant="secondary"
                size="sm"
                iconStart={CheckCheck}
                loading={updating}
                aria-label={`Resolver el mensaje de ${name}`}
                onClick={() => onStatus(msg.id, "RESOLVED")}
              >
                Resolver
              </Button>
            ) : undefined
          }
          menuLabel={`Más acciones del mensaje de ${name}`}
          items={msg.status !== "READ" ? [{ label: "Marcar leído", icon: Eye, onSelect: () => onStatus(msg.id, "READ") }] : []}
        />
      </Table.Cell>
    </Table.Row>
  );
}

/**
 * Los mensajes que escriben los jugadores a soporte, con su filtro de estado, el buscador
 * (sin mirar tildes) y la paginación. `onNewCount` avisa de cuántos hay nuevos en la lista
 * cargada, para el contador de la pestaña.
 */
export function SoporteMensajes({ onNewCount }: { onNewCount: (count: number) => void }) {
  const qc = useQueryClient();
  const [filter, setFilter] = useState<Filter>("ALL");
  const [search, setSearch] = useState("");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const { page, setPage, pageSize, setPageSize } = usePagination();

  const queryKey = [QUERY_KEY, filter] as const;
  const { data: messages = [], isLoading, isError, isFetching, refetch } = useQuery({
    queryKey,
    queryFn: () => adminService.support.list(filter === "ALL" ? undefined : filter),
  });

  const changeStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: SupportStatus }) => adminService.support.updateStatus(id, status),
    onSuccess: (_data, { id, status }) => {
      qc.setQueryData<SupportMessage[]>(queryKey, (prev) => prev?.map((m) => (m.id === id ? { ...m, status } : m)));
      // Las listas de los demás filtros ya no son las de ahora; la de este se acaba de corregir
      void qc.invalidateQueries({ queryKey: [QUERY_KEY], refetchType: "none" });
    },
    onError: () => toast.error("No se pudo cambiar el estado del mensaje"),
    onSettled: () => setUpdatingId(null),
  });

  const handleStatus = (id: string, status: SupportStatus) => {
    const msg = messages.find((m) => m.id === id);
    if (updatingId || !msg || msg.status === status) return;
    setUpdatingId(id);
    changeStatus.mutate({ id, status });
  };

  const newCount = messages.filter((m) => m.status === "NEW").length;
  useEffect(() => onNewCount(newCount), [newCount, onNewCount]);

  const found = messages.filter((m) =>
    matchesSearch(search, senderName(m.user), m.user.email, SUBJECT_LABEL[m.subject] ?? m.subject, m.message),
  );
  useKeepPageInRange(page, setPage, pageSize, found.length);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          label="Filtrar mensajes por estado"
          value={filter}
          onValueChange={(next) => { setFilter(next); setPage(1); }}
          items={FILTERS}
        />
        <Button
          variant="secondary"
          size="md"
          iconStart={RefreshCw}
          loading={isFetching}
          onClick={() => void refetch()}
          className="sm:ml-auto"
        >
          Actualizar
        </Button>
      </div>

      {isLoading ? (
        <Skeleton variant="table" />
      ) : isError ? (
        <ErrorState title="Error al cargar los mensajes" message="Comprueba la conexión y vuelve a intentarlo." onRetry={() => void refetch()} />
      ) : messages.length === 0 ? (
        <EmptyState
          kind="first-use"
          title="Sin mensajes"
          description="Cuando un jugador escriba a soporte desde la app, su mensaje saldrá aquí."
        />
      ) : (
        <>
          <SearchInput
            label="Buscar mensajes"
            value={search}
            onValueChange={(next) => { setSearch(next); setPage(1); }}
            placeholder="Buscar por nombre, email, asunto o texto..."
            className="sm:max-w-md"
          />
          {found.length === 0 ? (
            <EmptyState
              kind="no-results"
              title={`Ningún mensaje coincide con «${search}».`}
              action={<Button variant="secondary" size="md" onClick={() => setSearch("")}>Quitar búsqueda</Button>}
            />
          ) : (
            <Table label="Mensajes de jugadores">
              <Table.Head>
                <Table.Col label="Remitente">Remitente</Table.Col>
                <Table.Col priority={2}>Asunto</Table.Col>
                <Table.Col status>Estado</Table.Col>
                <Table.Col priority={2}>Fecha</Table.Col>
                <Table.Col actions>Acciones</Table.Col>
              </Table.Head>
              {paginate(found, page, pageSize).map((msg) => (
                <MessageRow key={msg.id} msg={msg} updating={updatingId === msg.id} onStatus={handleStatus} />
              ))}
            </Table>
          )}
          <Pagination
            page={page}
            pageSize={pageSize}
            total={found.length}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            itemLabel="mensajes"
          />
        </>
      )}
    </div>
  );
}
