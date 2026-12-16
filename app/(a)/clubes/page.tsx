"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Navigation, Plus, Send } from "lucide-react";
import { ClubAdminsModal } from "@/components/admin/club-admins-modal";
import { ClubBookingsActivationModal } from "@/components/admin/amt-a/club-bookings-activation-modal";
import { ClubCourtsModal } from "@/components/admin/amt-a/club-courts-modal";
import { ClubFormModal } from "@/components/admin/amt-a/club-form-modal";
import { ClubQuickInviteModal } from "@/components/admin/amt-a/club-quick-invite-modal";
import { ClubRow, type ClubRowActions } from "@/components/admin/amt-a/club-row";
import { useClubToggle, useEnterSupport } from "@/components/admin/amt-a/club-actions";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { Pagination, usePagination } from "@/components/admin/pagination";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchInput } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table } from "@/components/ui/table";
import { toast } from "@/lib/toast";
import { adminService } from "@/lib/services/admin";
import { clubStatus, toggleConfirm, type ToggleConfirm } from "@/lib/utils/club-status";
import { paginate } from "@/lib/utils/pagination";
import { matchesSearch } from "@/lib/utils/search";
import type { Club } from "@/types";

function plural(count: number, one: string, many: string) {
  return count === 1 ? one : many;
}

/**
 * Clubes de AMT en el diseño nuevo (R5 E2, plantilla T2): la lista de clubes
 * con sus estados, los dos módulos de Cuentas a un clic y, por fila, una
 * acción principal y «⋯» con pistas, reservas, administradores, modo soporte y
 * desactivar. Los «por configurar» se ven siempre (tienen cosas pendientes);
 * los desactivados, con «Ver inactivos». Solo `admin`: a un club lo para el
 * middleware.
 */
export default function ClubesPage() {
  const qc = useQueryClient();
  const [modal, setModal] = useState<{ open: boolean; club?: Club }>({ open: false });
  const [quickInvite, setQuickInvite] = useState(false);
  const [courtsClub, setCourtsClub] = useState<Club | null>(null);
  const [bookingsClub, setBookingsClub] = useState<Club | null>(null);
  const [adminsClub, setAdminsClub] = useState<Club | null>(null);
  // La confirmación se queda como era al abrirla: un refresco de la lista no la cambia
  const [confirm, setConfirm] = useState<{ club: Club; toggle: ToggleConfirm } | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const [search, setSearch] = useState("");
  const { page, setPage, pageSize, setPageSize } = usePagination();

  const query = useQuery({
    queryKey: ["admin-clubs", "all"],
    queryFn: () => adminService.clubs.list(true),
  });
  const clubs = query.data ?? [];

  const toggle = useClubToggle(() => setConfirm(null));
  const support = useEnterSupport();

  const batchGeocode = useMutation({
    mutationFn: () => adminService.clubs.geocodeBatch(),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["admin-clubs"] });
      const errPart = r.errors.length > 0 ? `, ${r.errors.length} error${r.errors.length !== 1 ? "es" : ""}` : "";
      toast.success(`Geocodificado: ${r.updated} actualizado${r.updated !== 1 ? "s" : ""}, ${r.skipped} sin resultado${errPart}`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Los «por configurar» (el alta con la invitación fallida, por ejemplo) se
  // ven siempre: tienen cosas pendientes (activar, invitar al propietario)
  const active = clubs.filter((c) => c.active !== false);
  const pending = clubs.filter((c) => clubStatus(c) === "pending");
  const inactive = clubs.filter((c) => c.active === false && clubStatus(c) !== "pending");
  const displayed = showInactive ? clubs : [...active, ...pending];
  const noCoords = displayed.filter((c) => c.lat == null || c.lng == null);
  // Por nombre, ciudad o provincia, sin tildes
  const found = displayed.filter((c) => matchesSearch(search, c.name, c.city, c.province));
  const rows = paginate(found, page, pageSize);

  const actions: ClubRowActions = {
    edit: (club) => setModal({ open: true, club }),
    courts: setCourtsClub,
    bookings: setBookingsClub,
    admins: setAdminsClub,
    askToggle: (club) => setConfirm({ club, toggle: toggleConfirm(club) }),
    activate: (club) => toggle.mutate({ id: club.id, action: "activate" }),
    support: (club) => void support.enter(club.id),
  };
  const workingId = toggle.isPending ? toggle.variables.id : support.enteringId;

  const subtitle =
    `${active.length} ${plural(active.length, "club activo", "clubes activos")}` +
    (pending.length > 0 ? ` · ${pending.length} por configurar` : "") +
    (inactive.length > 0 ? ` · ${inactive.length} ${plural(inactive.length, "desactivado", "desactivados")}` : "");

  const clearSearch = () => {
    setSearch("");
    setPage(1);
  };

  return (
    <PageContainer width="full">
      <PageHeader
        title="Clubes"
        subtitle={query.data ? subtitle : undefined}
        primaryAction={{ label: "Nuevo club", icon: Plus, onSelect: () => setModal({ open: true }) }}
        actions={[
          { label: "Invitar admin", icon: Send, onSelect: () => setQuickInvite(true) },
          ...(noCoords.length > 0
            ? [{
                label: `Geocodificar (${noCoords.length})`,
                icon: Navigation,
                onSelect: () => batchGeocode.mutate(),
                disabled: batchGeocode.isPending,
              }]
            : []),
        ]}
      />

      <div className="space-y-4">
        {(displayed.length > 0 || inactive.length > 0) && (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            {displayed.length > 0 && (
              <SearchInput
                label="Buscar club, ciudad o provincia"
                placeholder="Buscar club, ciudad o provincia..."
                value={search}
                onValueChange={(next) => {
                  setSearch(next);
                  setPage(1);
                }}
                className="sm:max-w-sm"
              />
            )}
            {inactive.length > 0 && (
              <Button
                variant="secondary"
                onClick={() => {
                  setShowInactive((v) => !v);
                  setPage(1);
                }}
              >
                {showInactive ? "Ocultar inactivos" : "Ver inactivos"}
              </Button>
            )}
          </div>
        )}

        {query.isError ? (
          <Card>
            <ErrorState message="No se pudieron cargar los clubes." onRetry={() => void query.refetch()} />
          </Card>
        ) : query.isLoading ? (
          <Skeleton variant="table" rows={6} />
        ) : displayed.length === 0 ? (
          <Card>
            <EmptyState
              kind="first-use"
              icon={Building2}
              title="No hay clubes registrados todavía."
              action={
                <Button variant="secondary" size="sm" onClick={() => setModal({ open: true })}>
                  Crear el primero
                </Button>
              }
            />
          </Card>
        ) : found.length === 0 ? (
          <Card>
            <EmptyState
              kind="no-results"
              title={`Ningún club coincide con «${search}».`}
              action={
                <Button variant="secondary" size="sm" onClick={clearSearch}>
                  Quitar búsqueda
                </Button>
              }
            />
          </Card>
        ) : (
          <>
            <Table label="Clubes">
              <Table.Head>
                <Table.Col primary>Club</Table.Col>
                <Table.Col>Módulos</Table.Col>
                <Table.Col priority={3}>Contacto</Table.Col>
                <Table.Col priority={2}>Torneos</Table.Col>
                <Table.Col actions>Acciones</Table.Col>
              </Table.Head>
              {rows.map((club) => (
                <ClubRow key={club.id} club={club} actions={actions} working={workingId === club.id} />
              ))}
            </Table>
            <Pagination
              page={page}
              pageSize={pageSize}
              total={found.length}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
              itemLabel="clubes"
            />
          </>
        )}
      </div>

      {modal.open && <ClubFormModal club={modal.club} onClose={() => setModal({ open: false })} />}
      <ClubQuickInviteModal open={quickInvite} onClose={() => setQuickInvite(false)} />
      {courtsClub && <ClubCourtsModal club={courtsClub} onClose={() => setCourtsClub(null)} />}
      {bookingsClub && <ClubBookingsActivationModal club={bookingsClub} onClose={() => setBookingsClub(null)} />}
      {adminsClub && <ClubAdminsModal club={adminsClub} onClose={() => setAdminsClub(null)} />}
      {confirm && (
        <ConfirmModal
          open
          title={confirm.toggle.title}
          description={confirm.toggle.description}
          confirmLabel={confirm.toggle.label}
          danger={confirm.toggle.danger}
          loading={toggle.isPending}
          onClose={() => {
            if (!toggle.isPending) setConfirm(null);
          }}
          onConfirm={() => toggle.mutate({ id: confirm.club.id, action: confirm.toggle.action })}
        />
      )}
    </PageContainer>
  );
}
