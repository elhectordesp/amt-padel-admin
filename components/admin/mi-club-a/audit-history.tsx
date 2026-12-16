"use client";

import { useState, useMemo, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { Eye, Search, X } from "lucide-react";
import { ErrorState } from "@/components/admin/error-state";
import { Pagination, useKeepPageInRange } from "@/components/admin/pagination";
import { SettingsPage } from "@/components/shell/settings-nav";
import { Button, IconButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DateField } from "@/components/ui/date-field";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table } from "@/components/ui/table";
import { adminService } from "@/lib/services/admin";
import { AUDIT_AREAS, auditResourceLabel, type AuditArea } from "@/lib/constants";
import { formatCount } from "@/lib/format";
import { DEFAULT_PAGE_SIZE, type PageSize } from "@/lib/utils/pagination";

interface Filters {
  area: AuditArea | "";
  search: string;
  action: string;
  tournamentId: string;
  from: string;
  to: string;
  page: number;
  pageSize: PageSize;
}

const EMPTY_FILTERS: Filters = {
  area: "",
  search: "",
  action: "",
  tournamentId: "",
  from: "",
  to: "",
  page: 1,
  pageSize: DEFAULT_PAGE_SIZE,
};

const AREA_OPTIONS = [{ value: "", label: "Todas las áreas" }, ...AUDIT_AREAS];

function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString("es-ES", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDetails(details: unknown): string | null {
  if (!details || typeof details !== "object") return null;
  const obj = details as Record<string, unknown>;
  const keys = Object.keys(obj).filter((k) => k !== "name");
  if (keys.length === 0) return null;
  return keys
    .slice(0, 5)
    .map((k) => {
      const v = obj[k];
      const sv =
        typeof v === "string"
          ? v
          : typeof v === "number" || typeof v === "boolean"
          ? String(v)
          : Array.isArray(v)
          ? `[${v.length}]`
          : typeof v === "object" && v !== null
          ? "{…}"
          : String(v ?? "");
      return `${k}=${sv.length > 30 ? sv.slice(0, 27) + "…" : sv}`;
    })
    .join(" · ");
}

/**
 * /historial en el diseño nuevo (R5 E1, T2 dentro de los ajustes): la auditoría de acciones de los
 * administradores y de los clubes. El equipo de un club ve la de su club, dentro de Mi club; AMT, la
 * de toda la plataforma, sin navegación de sección. Filtros, tabla y paginación con las mismas
 * consultas que antes; el detalle de cada acción, antes una fila que se desplegaba, ahora se abre en
 * una ventana (la tabla del panel no despliega filas y en el móvil pasa a tarjetas).
 */
export function AuditHistory() {
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [detailId, setDetailId] = useState<string | null>(null);

  const queryArgs = useMemo(
    () => ({
      area: filters.area || undefined,
      search: filters.search.trim() || undefined,
      action: filters.action || undefined,
      tournamentId: filters.tournamentId.trim() || undefined,
      from: filters.from || undefined,
      to: filters.to || undefined,
      page: filters.page,
      pageSize: filters.pageSize,
    }),
    [filters],
  );

  const { data, isLoading, isError, isFetching, isPlaceholderData, refetch } = useQuery({
    queryKey: ["audit-logs", queryArgs],
    queryFn: () => adminService.auditLogs(queryArgs),
    placeholderData: (prev) => prev,
  });

  const setPage = useCallback((page: number) => setFilters((f) => ({ ...f, page })), []);
  // Si baja el total y la página ya no existe, a la última que haya
  useKeepPageInRange(filters.page, setPage, filters.pageSize, isPlaceholderData ? undefined : data?.total);

  const hasActiveFilters =
    !!filters.area || !!filters.search || !!filters.action || !!filters.tournamentId || !!filters.from || !!filters.to;
  const clearFilters = () => setFilters((f) => ({ ...EMPTY_FILTERS, pageSize: f.pageSize }));

  const actionOptions = [
    { value: "", label: "Todas las acciones" },
    ...(data?.distinctActions ?? []).map((a) => ({ value: a.value, label: `${a.label} (${a.count})` })),
  ];
  const detail = detailId ? data?.items.find((it) => it.id === detailId) : undefined;

  return (
    <SettingsPage
      title="Historial"
      subtitle="Auditoría de acciones realizadas por administradores y clubs."
      wide
    >
      <div className="space-y-4">
        {/* ── Filtros ────────────────────────────────────────────── */}
        <Card>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-5">
            <Field label="Área">
              <Select
                value={filters.area}
                onChange={(e) => setFilters((f) => ({ ...f, area: e.target.value as AuditArea | "", page: 1 }))}
                options={AREA_OPTIONS}
              />
            </Field>
            <Field label="Buscar admin">
              <div className="relative">
                <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="text"
                  value={filters.search}
                  onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value, page: 1 }))}
                  placeholder="Nombre o parte…"
                  className="pl-9"
                />
              </div>
            </Field>
            <Field label="Acción">
              <Select
                value={filters.action}
                onChange={(e) => setFilters((f) => ({ ...f, action: e.target.value, page: 1 }))}
                options={actionOptions}
              />
            </Field>
            <DateField
              label="Desde"
              value={filters.from}
              onChange={(from) => setFilters((f) => ({ ...f, from, page: 1 }))}
            />
            <DateField label="Hasta" value={filters.to} onChange={(to) => setFilters((f) => ({ ...f, to, page: 1 }))} />
          </div>

          {hasActiveFilters && (
            <div className="mt-3 flex items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground">
                {data ? formatCount(data.total, "resultado", "resultados") : "—"}
              </p>
              <Button variant="ghost" size="sm" iconStart={X} onClick={clearFilters}>
                Limpiar filtros
              </Button>
            </div>
          )}
        </Card>

        {/* ── Tabla ──────────────────────────────────────────────── */}
        {isLoading && !data ? (
          <Skeleton variant="table" rows={6} />
        ) : isError ? (
          <ErrorState message="Error al cargar el historial." onRetry={() => void refetch()} />
        ) : data && data.items.length === 0 ? (
          <Card>
            {hasActiveFilters ? (
              <EmptyState
                kind="no-results"
                title="No hay registros con estos filtros"
                action={
                  <Button variant="secondary" onClick={clearFilters}>
                    Limpiar filtros
                  </Button>
                }
              />
            ) : (
              <EmptyState kind="first-use" title="Aún no hay registros" description="Aquí saldrán las acciones que se vayan haciendo." />
            )}
          </Card>
        ) : (
          data && (
            <Table label="Historial de acciones">
              <Table.Head>
                <Table.Col>Fecha</Table.Col>
                <Table.Col>Admin</Table.Col>
                <Table.Col>Acción</Table.Col>
                <Table.Col primary>Recurso</Table.Col>
                <Table.Col priority={2}>Detalles</Table.Col>
                <Table.Col actions>Ver el detalle</Table.Col>
              </Table.Head>
              {data.items.map((it) => {
                const detailsStr = formatDetails(it.details);
                const resource = it.entityName ?? it.resourceId ?? auditResourceLabel(it.resource);
                return (
                  <Table.Row key={it.id}>
                    <Table.Cell>
                      <span className="whitespace-nowrap text-muted-foreground">{fmtDateTime(it.createdAt)}</span>
                    </Table.Cell>
                    <Table.Cell>
                      <span className="whitespace-nowrap font-medium">{it.adminName}</span>
                    </Table.Cell>
                    <Table.Cell>
                      <span className="whitespace-nowrap">{it.actionLabel}</span>
                    </Table.Cell>
                    <Table.Cell>
                      {it.href ? (
                        <Table.Link href={it.href}>{resource}</Table.Link>
                      ) : (
                        <span className="font-semibold">{it.entityName ?? auditResourceLabel(it.resource)}</span>
                      )}
                    </Table.Cell>
                    <Table.Cell>
                      <span className="block max-w-md truncate font-mono text-xs text-muted-foreground">
                        {detailsStr ?? "—"}
                      </span>
                    </Table.Cell>
                    <Table.Cell>
                      {detailsStr && (
                        <IconButton
                          label={`Ver el detalle de «${it.actionLabel}» de ${it.adminName}`}
                          icon={Eye}
                          size="sm"
                          onClick={() => setDetailId(it.id)}
                        />
                      )}
                    </Table.Cell>
                  </Table.Row>
                );
              })}
            </Table>
          )
        )}

        {/* ── Paginación ──────────────────────────────────────────── */}
        {data && (
          <Pagination
            page={filters.page}
            pageSize={filters.pageSize}
            total={data.total}
            onPageChange={setPage}
            onPageSizeChange={(pageSize) => setFilters((f) => ({ ...f, pageSize, page: 1 }))}
            itemLabel="registros"
            busy={isFetching}
          />
        )}
      </div>

      {detail && (
        <Modal open onOpenChange={(next) => !next && setDetailId(null)} title="Detalle de la acción" size="lg">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-muted-foreground">Fecha</dt>
            <dd>{fmtDateTime(detail.createdAt)}</dd>
            <dt className="text-muted-foreground">Admin</dt>
            <dd>{detail.adminName}</dd>
            <dt className="text-muted-foreground">Acción</dt>
            <dd>{detail.actionLabel}</dd>
            <dt className="text-muted-foreground">Recurso</dt>
            <dd>{detail.entityName ?? auditResourceLabel(detail.resource)}</dd>
          </dl>
          <pre
            tabIndex={0}
            aria-label="Datos completos de la acción"
            className="max-h-80 overflow-auto rounded-lg bg-muted p-3 font-mono text-xs text-foreground"
          >
            {JSON.stringify(detail.details, null, 2)}
          </pre>
        </Modal>
      )}
    </SettingsPage>
  );
}
