"use client";

import { useEffect, useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Plus, Upload } from "lucide-react";
import { CustomerCreateDialog } from "@/components/admin/clientes-a/customer-create-dialog";
import { CustomerImportDialog } from "@/components/admin/clientes-a/customer-import-dialog";
import { ErrorState } from "@/components/admin/error-state";
import { Pagination, useKeepPageInRange, usePagination } from "@/components/admin/pagination";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader, type PageAction } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchInput } from "@/components/ui/input";
import { PersonName } from "@/components/ui/person-name";
import { Segmented, type SegmentedItem } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { formatCount, formatPhone } from "@/lib/format";
import { customerPerson } from "@/lib/person";
import {
  clubCustomersQK,
  clubCustomersService,
  type ClubCustomer,
  type ClubCustomersQuery,
} from "@/lib/services/club-customers";
import { useClubAccess } from "@/lib/use-club-access";
import { isClub, useRole } from "@/lib/use-role";

type MemberFilter = "all" | "true" | "false";

const MEMBER_ITEMS: readonly SegmentedItem<MemberFilter>[] = [
  { value: "all", label: "Todos" },
  { value: "true", label: "Socios" },
  { value: "false", label: "No socios" },
];

function Loading() {
  return (
    <PageContainer width="full">
      <PageHeader title="Clientes" sections="auto" />
      <Skeleton variant="table" rows={6} />
    </PageContainer>
  );
}

/** Lo que las columnas ocultas (bajo 1024 px) dejan de enseñar: el número de socio y las etiquetas. */
function hiddenDetails(c: ClubCustomer): string | null {
  const parts = [c.memberNumber ? `Socio ${c.memberNumber}` : null, ...c.tags].filter((p): p is string => !!p);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/**
 * /mi-club/clientes en A (R2b E5, T2): los clientes del club, con o sin la app.
 * Búsqueda por nombre, teléfono o email (en el servidor, tras 300 ms sin
 * teclear), filtros de socio, etiqueta y archivados, la tabla (tarjetas en el
 * móvil) con la fila que lleva a la ficha, y el alta y la importación para
 * quien escribe el área de clientes. Las peticiones son las de la lista de
 * hoy. Quien no es del equipo de un club (AMT) ve el armazón y un aviso; sin
 * permiso de leer clientes, la puerta del armazón (`AccessGate`) ya lo ha parado.
 */
export function CustomerList() {
  const { role, clubId } = useRole();
  const router = useRouter();
  const tagId = useId();
  // Dar de alta e importar clientes es de quien escribe el área; quien solo lee los ve
  const canWrite = useClubAccess().can("customers", "write");
  const enabled = !!clubId && isClub(role);
  const { page, setPage, pageSize, setPageSize } = usePagination();
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [member, setMember] = useState<MemberFilter>("all");
  const [tag, setTag] = useState("");
  const [archived, setArchived] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [showImport, setShowImport] = useState(false);

  // La búsqueda espera 300 ms sin teclear y vuelve a la primera página; solo si cambia el texto
  useEffect(() => {
    const next = searchInput.trim();
    if (next === search) return;
    const t = setTimeout(() => {
      setSearch(next);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput, search, setPage]);

  const params: ClubCustomersQuery = {
    q: search || undefined,
    member: member === "all" ? undefined : member,
    tag: tag || undefined,
    archived: archived ? "true" : undefined,
    page,
    pageSize,
  };

  const tagsQuery = useQuery({
    queryKey: clubCustomersQK.tags(clubId ?? ""),
    queryFn: () => clubCustomersService.tags(clubId!),
    enabled,
  });
  const query = useQuery({
    queryKey: clubCustomersQK.list(clubId ?? "", params),
    queryFn: () => clubCustomersService.list(clubId!, params),
    enabled,
    placeholderData: (prev) => prev,
  });
  useKeepPageInRange(page, setPage, pageSize, query.isPlaceholderData ? undefined : query.data?.total);

  if (role === null) return <Loading />;
  if (!enabled || !clubId) {
    return (
      <PageContainer width="full">
        <PageHeader title="Clientes" />
        <EmptyState
          kind="first-use"
          title="Solo para el equipo del club"
          description="Entra con un usuario del club para ver esta pantalla."
        />
      </PageContainer>
    );
  }

  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const filtered = !!search || member !== "all" || !!tag || archived;
  const clearFilters = () => {
    setSearchInput("");
    setSearch("");
    setMember("all");
    setTag("");
    setArchived(false);
    setPage(1);
  };
  const refilter = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setPage(1);
  };

  const newCustomer: PageAction = { label: "Nuevo cliente", icon: Plus, onSelect: () => setShowCreate(true) };
  const importCustomers: PageAction = { label: "Importar", icon: Upload, onSelect: () => setShowImport(true) };

  return (
    <PageContainer width="full">
      <PageHeader
        title="Clientes"
        subtitle={query.data ? formatCount(total, "cliente", "clientes") : undefined}
        primaryAction={canWrite ? newCustomer : undefined}
        actions={canWrite ? [importCustomers] : undefined}
        sections="auto"
      />

      <div className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <Segmented label="Filtrar por socios" value={member} onValueChange={refilter(setMember)} items={MEMBER_ITEMS} />
          <div className="sm:w-56">
            <label htmlFor={tagId} className="sr-only">
              Etiqueta
            </label>
            <Select id={tagId} value={tag} onChange={(e) => refilter(setTag)(e.target.value)}>
              <option value="">Todas las etiquetas</option>
              {(tagsQuery.data ?? []).map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
          </div>
          <Checkbox label="Ver archivados" checked={archived} onCheckedChange={refilter(setArchived)} />
        </div>

        <SearchInput
          label="Buscar clientes"
          value={searchInput}
          onValueChange={setSearchInput}
          placeholder="Buscar por nombre, teléfono o email"
          className="sm:max-w-md"
        />

        {query.isError ? (
          <Card>
            <ErrorState message="No se pudieron cargar los clientes." onRetry={() => void query.refetch()} />
          </Card>
        ) : query.isLoading ? (
          <Skeleton variant="table" rows={6} />
        ) : items.length === 0 ? (
          <Card>
            {filtered ? (
              <EmptyState
                kind="no-results"
                title={search ? `Nadie con "${search}"` : "Ningún cliente con esos filtros"}
                action={
                  <Button variant="secondary" size="md" onClick={clearFilters}>
                    Quitar filtros
                  </Button>
                }
              />
            ) : (
              <EmptyState
                kind="first-use"
                title="Aún no hay clientes"
                description={`Aparecen solos cuando alguien reserva o se inscribe en tus torneos${canWrite ? ", o los añades tú" : ""}.`}
                action={
                  canWrite ? (
                    <Button variant="primary" size="md" iconStart={Plus} onClick={() => setShowCreate(true)}>
                      Nuevo cliente
                    </Button>
                  ) : undefined
                }
              />
            )}
          </Card>
        ) : (
          <Table label="Clientes">
            <Table.Head>
              <Table.Col primary>Nombre</Table.Col>
              <Table.Col>Teléfono</Table.Col>
              <Table.Col priority={2}>Email</Table.Col>
              <Table.Col priority={2}>Nº socio</Table.Col>
              <Table.Col priority={2}>Etiquetas</Table.Col>
            </Table.Head>
            {items.map((c) => {
              const details = hiddenDetails(c);
              return (
                <Table.Row key={c.id}>
                  <Table.Cell>
                    <Table.Link href={`/mi-club/clientes/${c.id}`}>
                      <PersonName person={customerPerson(c)} />
                    </Table.Link>
                    {(c.openAccount || c.guardianConsentMissing) && (
                      <span className="mt-1 flex flex-wrap gap-1.5">
                        {c.openAccount && <StatusChip tone="neutral">Cuenta abierta</StatusChip>}
                        {c.guardianConsentMissing && (
                          <StatusChip tone="warning">Falta el consentimiento del tutor</StatusChip>
                        )}
                      </span>
                    )}
                    {details && <p className="mt-0.5 text-xs text-muted-foreground lg:hidden">{details}</p>}
                  </Table.Cell>
                  <Table.Cell>
                    <span className="tabular-nums text-muted-foreground">{c.phone ? formatPhone(c.phone) : "—"}</span>
                  </Table.Cell>
                  <Table.Cell>
                    <span className="text-muted-foreground">{c.email ?? "—"}</span>
                  </Table.Cell>
                  <Table.Cell>
                    <span className="text-muted-foreground">{c.memberNumber ?? "—"}</span>
                  </Table.Cell>
                  <Table.Cell>
                    {c.tags.length > 0 ? (
                      <span className="flex flex-wrap gap-1.5">
                        {c.tags.map((t) => (
                          <StatusChip key={t} tone="neutral" size="sm">
                            {t}
                          </StatusChip>
                        ))}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </Table.Cell>
                </Table.Row>
              );
            })}
          </Table>
        )}

        {!query.isLoading && !query.isError && (
          <Pagination
            page={page}
            pageSize={pageSize}
            total={total}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            itemLabel="clientes"
            busy={query.isFetching}
          />
        )}
      </div>

      {canWrite && showImport && <CustomerImportDialog clubId={clubId} onClose={() => setShowImport(false)} />}
      {canWrite && showCreate && (
        <CustomerCreateDialog
          clubId={clubId}
          onClose={() => setShowCreate(false)}
          onDone={(c) => {
            setShowCreate(false);
            router.push(`/mi-club/clientes/${c.id}`);
          }}
        />
      )}
    </PageContainer>
  );
}
