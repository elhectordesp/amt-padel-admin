"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import Image from "next/image";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type ScreenReaderInstructions,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ExternalLink, GripVertical, ImageIcon, Plus } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader, type PageAction } from "@/components/shell/page-header";
import { Button, IconButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { RowActions } from "@/components/ui/row-actions";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { formatCount } from "@/lib/format";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { useClubAccess } from "@/lib/use-club-access";
import { isClub, useRole } from "@/lib/use-role";
import { cn } from "@/lib/utils";
import { isWebUrl } from "@/lib/utils/web-url";
import type { Sponsor, SponsorScope } from "@/types";
import { SponsorDialog } from "./sponsor-dialog";
import { CLUB_SPONSOR_TABS, SPONSOR_SCOPES, SPONSOR_TABS, type SponsorTab } from "./sponsor-scope";

const EMPTY_TAB_TITLE: Record<SponsorScope, string> = {
  CIRCUIT: "Ningún patrocinador del circuito",
  TOURNAMENT: "Ningún patrocinador de torneo",
  REGIONAL: "Ningún patrocinador regional",
};

const DRAG_INSTRUCTIONS: ScreenReaderInstructions = {
  draggable:
    "Para cambiar el orden, pulsa Espacio o Intro, muévelo con las flechas arriba y abajo y vuelve a pulsar Espacio o Intro para dejarlo. Escape lo deja donde estaba.",
};

/**
 * Lo que oye quien reordena con el teclado y un lector de pantalla, con el
 * nombre y el puesto. Al cogerlo, dnd-kit avisa también de que está «sobre» sí
 * mismo: el mismo texto, para que uno no pise al otro.
 */
export function sponsorDragAnnouncements(list: readonly Sponsor[]): Announcements {
  const name = (id: UniqueIdentifier) => list.find((s) => s.id === id)?.name ?? "El patrocinador";
  const place = (id: UniqueIdentifier) => `puesto ${list.findIndex((s) => s.id === id) + 1} de ${list.length}`;
  return {
    onDragStart: ({ active }) => `Moviendo a ${name(active.id)} al ${place(active.id)}.`,
    onDragOver: ({ active, over }) => (over ? `Moviendo a ${name(active.id)} al ${place(over.id)}.` : undefined),
    onDragEnd: ({ active, over }) =>
      over ? `${name(active.id)} queda en el ${place(over.id)}.` : `${name(active.id)} se queda donde estaba.`,
    onDragCancel: ({ active }) => `${name(active.id)} se queda donde estaba.`,
  };
}

function Loading() {
  return (
    <PageContainer width="full">
      <PageHeader title="Patrocinadores" sections="auto" />
      <Skeleton variant="table" rows={4} />
    </PageContainer>
  );
}

/**
 * Los patrocinadores en el diseño nuevo (R3 E4, T2): Todos · Circuito · Por
 * torneo · Regional con su número (un club, solo Todos y Por torneo); la tabla
 * (tarjetas en el móvil) con el asa para reordenar, arrastrando o con el
 * teclado, y «⋯» con Editar, Activar o Desactivar y Eliminar, siempre a la
 * vista. Las peticiones y las reglas son las de la pantalla de hoy.
 */
export function SponsorList() {
  const qc = useQueryClient();
  const { role } = useRole();
  const isClubUser = isClub(role);
  // El back pide escribir en «tournaments» para crear, editar, activar, reordenar y borrar
  // patrocinadores (admin.controller.ts, @ClubArea('tournaments')); quien solo lee los ve
  const canWrite = useClubAccess().can("tournaments", "write");

  const [tab, setTab] = useState<SponsorTab>("ALL");
  const [dialog, setDialog] = useState<{ editing?: Sponsor } | null>(null);
  const [deleting, setDeleting] = useState<Sponsor | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const query = useQuery({
    queryKey: ["sponsors"],
    queryFn: () => adminService.sponsors.list(),
    staleTime: 30_000,
  });

  const { data: tournaments = [] } = useQuery({
    queryKey: ["tournaments-list"],
    queryFn: adminService.tournaments.list,
    staleTime: 5 * 60_000,
    select: (data) => data.map((t) => ({ id: t.id, name: t.name })),
  });

  const toggleMutation = useMutation({
    mutationFn: (s: Sponsor) => adminService.sponsors.update(s.id, { active: !s.active }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["sponsors"] }),
    onError: () => toast.error("No se ha podido cambiar el estado del patrocinador"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => adminService.sponsors.delete(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["sponsors"] });
      toast.success("Patrocinador eliminado");
      setDeleting(null);
    },
    onError: () => toast.error("No se ha podido eliminar el patrocinador"),
  });

  const reorderMutation = useMutation({
    mutationFn: (ids: string[]) => adminService.sponsors.reorder(ids),
    onMutate: async (ids: string[]) => {
      await qc.cancelQueries({ queryKey: ["sponsors"] });
      const previous = qc.getQueryData<Sponsor[]>(["sponsors"]);
      qc.setQueryData<Sponsor[]>(["sponsors"], (old = []) => {
        const byId = Object.fromEntries(old.map((s) => [s.id, s]));
        const reordered = ids.map((id, i) => byId[id] ? { ...byId[id], displayOrder: i } : null).filter(Boolean) as Sponsor[];
        const rest = old.filter((s) => !ids.includes(s.id));
        return [...reordered, ...rest];
      });
      return { previous };
    },
    onError: (_err, _ids, ctx) => {
      if (ctx?.previous) qc.setQueryData(["sponsors"], ctx.previous);
      toast.error("No se ha podido cambiar el orden");
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["sponsors"] }),
  });

  if (role === null) return <Loading />;

  const sponsors = query.data ?? [];
  const filtered = tab === "ALL" ? sponsors : sponsors.filter((s) => s.scope === tab);
  const count = (t: SponsorTab) => (t === "ALL" ? sponsors.length : sponsors.filter((s) => s.scope === t).length);
  // Un club solo gestiona los de sus torneos: sin Circuito ni Regional
  const tabs = (isClubUser ? SPONSOR_TABS.filter((t) => CLUB_SPONSOR_TABS.includes(t.value)) : SPONSOR_TABS).map((t) => ({
    ...t,
    count: query.data ? count(t.value) : undefined,
  }));

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = filtered.findIndex((s) => s.id === active.id);
    const newIndex = filtered.findIndex((s) => s.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;
    const reordered = arrayMove(filtered, oldIndex, newIndex);
    reorderMutation.mutate(reordered.map((s) => s.id));
  };

  const create: PageAction = { label: "Nuevo patrocinador", icon: Plus, onSelect: () => setDialog({}) };

  return (
    <PageContainer width="full">
      <PageHeader
        title={isClubUser ? "Mis patrocinadores" : "Patrocinadores"}
        primaryAction={canWrite ? create : undefined}
        sections="auto"
      />

      <div className="space-y-4">
        <Segmented label="Qué patrocinadores" value={tab} onValueChange={setTab} items={tabs} />

        {query.isError ? (
          <Card>
            <ErrorState message="No se pudieron cargar los patrocinadores." onRetry={() => void query.refetch()} />
          </Card>
        ) : query.isLoading ? (
          <Skeleton variant="table" rows={4} />
        ) : sponsors.length === 0 ? (
          <Card>
            <EmptyState
              kind="first-use"
              icon={ImageIcon}
              title="Todavía no hay patrocinadores"
              description="Sus banners salen en el carrusel de la app."
              action={
                canWrite ? (
                  <Button variant="secondary" size="sm" onClick={() => setDialog({})}>
                    Añadir el primero
                  </Button>
                ) : undefined
              }
            />
          </Card>
        ) : filtered.length === 0 ? (
          <Card>
            <EmptyState
              kind="no-results"
              title={tab === "ALL" ? "Ningún patrocinador" : EMPTY_TAB_TITLE[tab]}
              action={
                <Button variant="secondary" size="sm" onClick={() => setTab("ALL")}>
                  Ver todos
                </Button>
              }
            />
          </Card>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
            accessibility={{ screenReaderInstructions: DRAG_INSTRUCTIONS, announcements: sponsorDragAnnouncements(filtered) }}
          >
            <SortableContext items={filtered.map((s) => s.id)} strategy={verticalListSortingStrategy}>
              <Table label="Patrocinadores">
                <Table.Head>
                  <Table.Col primary>Patrocinador</Table.Col>
                  <Table.Col>Alcance</Table.Col>
                  <Table.Col>Enlace</Table.Col>
                  <Table.Col numeric>Clics</Table.Col>
                  <Table.Col status>Estado</Table.Col>
                  {canWrite && <Table.Col actions>Acciones</Table.Col>}
                </Table.Head>
                {filtered.map((s) => (
                  <SponsorRow
                    key={s.id}
                    sponsor={s}
                    canWrite={canWrite}
                    onEdit={() => setDialog({ editing: s })}
                    onToggle={() => toggleMutation.mutate(s)}
                    onDelete={() => setDeleting(s)}
                  />
                ))}
              </Table>
            </SortableContext>
          </DndContext>
        )}
      </div>

      {dialog && (
        <SponsorDialog
          editing={dialog.editing}
          tournaments={tournaments}
          isClubUser={isClubUser}
          onClose={() => setDialog(null)}
        />
      )}
      {deleting && (
        <ConfirmModal
          open
          title="¿Eliminar el patrocinador?"
          description={`«${deleting.name}» dejará de salir en la app.`}
          confirmLabel="Eliminar patrocinador"
          danger
          irreversible
          loading={deleteMutation.isPending}
          onClose={() => setDeleting(null)}
          onConfirm={() => deleteMutation.mutate(deleting.id)}
        />
      )}
    </PageContainer>
  );
}

function SponsorRow({
  sponsor: s,
  canWrite,
  onEdit,
  onToggle,
  onDelete,
}: {
  sponsor: Sponsor;
  /** Sin escritura: ni asa, ni «⋯» (ni su columna). */
  canWrite: boolean;
  onEdit: () => void;
  onToggle: () => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: s.id,
    attributes: { roleDescription: "elemento reordenable" },
  });
  // Table.Row no deja pasar ni ref ni style: lo que se mueve es su <tr>, al que se llega desde la celda principal
  const rowRef = useRef<HTMLTableRowElement | null>(null);
  const rowAnchor = useCallback(
    (el: HTMLElement | null) => {
      const row = el?.closest("tr") ?? null;
      rowRef.current = row;
      setNodeRef(row);
    },
    [setNodeRef],
  );
  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    row.style.transform = CSS.Translate.toString(transform) ?? "";
    row.style.transition = transition ?? "";
  }, [transform, transition]);

  const scopeDetail = s.scope === "TOURNAMENT" ? s.tournament?.name : s.scope === "REGIONAL" ? s.autonomousCommunity : null;

  return (
    <Table.Row className={cn(isDragging && "z-10 opacity-60")}>
      <Table.Cell>
        <div ref={rowAnchor} className="flex min-w-0 items-center gap-3">
          {canWrite && (
            <IconButton
              ref={setActivatorNodeRef}
              label={`Arrastrar para reordenar a ${s.name}`}
              icon={GripVertical}
              size="sm"
              className="cursor-grab touch-none active:cursor-grabbing"
              {...attributes}
              {...listeners}
            />
          )}
          <SponsorThumb url={s.imageUrl} />
          <span className="min-w-0">
            <span className="block truncate font-semibold">{s.name}</span>
            {s.tagline && <span className="block truncate text-xs text-muted-foreground">{s.tagline}</span>}
          </span>
        </div>
      </Table.Cell>
      <Table.Cell>
        <span className="block">{SPONSOR_SCOPES[s.scope].label}</span>
        {scopeDetail && <span className="block max-w-48 truncate text-xs text-muted-foreground">{scopeDetail}</span>}
      </Table.Cell>
      <Table.Cell>
        <SponsorLink url={s.websiteUrl} canWrite={canWrite} />
      </Table.Cell>
      <Table.Cell>{formatCount(s.clickCount ?? 0, "clic", "clics")}</Table.Cell>
      <Table.Cell>
        <StatusChip tone={s.active ? "success" : "neutral"}>{s.active ? "Activo" : "Inactivo"}</StatusChip>
      </Table.Cell>
      {canWrite && (
        <Table.Cell>
          <RowActions
            menuLabel={`Más acciones de ${s.name}`}
            items={[
              { label: "Editar", onSelect: onEdit },
              { label: s.active ? "Desactivar" : "Activar", onSelect: onToggle },
              { label: "Eliminar", danger: true, onSelect: onDelete },
            ]}
          />
        </Table.Cell>
      )}
    </Table.Row>
  );
}

/** La imagen del banner en pequeño (3:1); sin imagen, un hueco con su icono. El nombre va al lado. */
function SponsorThumb({ url }: { url?: string | null }) {
  return (
    <span className="relative flex h-8 w-24 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-muted">
      {url ? (
        <Image src={url} alt="" fill unoptimized className="object-cover" />
      ) : (
        <ImageIcon aria-hidden className="size-4 text-muted-foreground" />
      )}
    </span>
  );
}

/**
 * Solo http(s) es un enlace: una dirección guardada antes con otro esquema se
 * enseña como texto, en rojo, para que se corrija.
 */
function SponsorLink({ url, canWrite }: { url?: string | null; canWrite: boolean }) {
  if (!url) return <span className="text-muted-foreground">Sin enlace</span>;
  if (!isWebUrl(url)) {
    return (
      <span className="block max-w-56 text-danger">
        <span className="block truncate">{url}</span>
        <span className="block text-xs">{canWrite ? "No es una dirección web: edítala" : "No es una dirección web"}</span>
      </span>
    );
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex max-w-56 items-center gap-1.5 text-foreground underline underline-offset-2 pointer-fine:hover:decoration-2"
    >
      <ExternalLink aria-hidden className="size-4 shrink-0" />
      <span className="truncate">{url.replace(/^https?:\/\//, "")}</span>
      {/* El espacio, fuera del span: dentro, el nombre accesible lo pierde */}{" "}
      <span className="sr-only">(se abre en otra pestaña)</span>
    </a>
  );
}
