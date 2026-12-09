"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Popover } from "@base-ui/react/popover";
import { Bell, CalendarDays, Trophy } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { uiAContainerOf, type PortalContainer } from "@/components/ui/ui-portal";
import { clubNoticesQK, clubNoticesService, type ClubNotice } from "@/lib/services/club-notices";
import { noticeHref, timeAgo } from "@/lib/utils/club-notices";

const ROW =
  "flex w-full items-start gap-3 border-b border-border px-4 py-3 text-left last:border-b-0 pointer-fine:hover:bg-surface-muted";

function NoticeRow({ notice, onOpen }: { notice: ClubNotice; onOpen: (n: ClubNotice) => void }) {
  const href = noticeHref(notice);
  const Icon = notice.type.startsWith("club_registration") ? Trophy : CalendarDays;
  const content = (
    <>
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className={cn("block text-sm text-foreground", !notice.read && "font-semibold")}>{notice.title}</span>
        <span className="block text-sm break-words text-muted-foreground">{notice.body}</span>
        <span className="mt-0.5 block text-xs text-muted-foreground">{timeAgo(notice.createdAt)}</span>
      </span>
      {!notice.read && (
        <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary">
          <span className="sr-only">Sin leer</span>
        </span>
      )}
    </>
  );
  return href ? (
    <Link href={href} onClick={() => onOpen(notice)} className={ROW}>
      {content}
    </Link>
  ) : (
    <button type="button" onClick={() => onOpen(notice)} className={ROW}>
      {content}
    </button>
  );
}

/**
 * La campana del equipo de un club en el tema A (spec §3.3): lo que hacen los
 * jugadores (reservas e inscripciones nuevas y anuladas). El número son las no
 * leídas y se refresca cada minuto; al pulsar un aviso va a la reserva o al
 * torneo y lo marca leído. Los mismos datos que la campana del tema actual.
 */
export function NoticesBell({ clubId }: { clubId: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [container, setContainer] = useState<PortalContainer>(null);

  const { data, isError, isLoading } = useQuery({
    queryKey: clubNoticesQK.list(clubId),
    queryFn: () => clubNoticesService.list(clubId),
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
  const markRead = useMutation({
    mutationFn: (ids?: string[]) => clubNoticesService.markRead(clubId, ids),
    onSuccess: () => qc.invalidateQueries({ queryKey: clubNoticesQK.list(clubId) }),
  });

  const unread = data?.unread ?? 0;
  const items = data?.items ?? [];

  const openNotice = (notice: ClubNotice) => {
    if (!notice.read) markRead.mutate([notice.id]);
    setOpen(false);
  };

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        // Se decide al abrir: el panel se pinta dentro del tema A
        if (next) setContainer(uiAContainerOf(triggerRef.current));
        setOpen(next);
      }}
    >
      <Popover.Trigger
        ref={triggerRef}
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label={unread > 0 ? `Avisos, ${unread} sin leer` : "Avisos"}
            className="relative"
          />
        }
      >
        <Bell aria-hidden />
        {unread > 0 && (
          <span
            aria-hidden
            className="absolute top-0.5 right-0.5 min-w-5 rounded-full bg-primary px-1 text-center text-xs leading-5 font-semibold text-primary-foreground"
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </Popover.Trigger>
      <Popover.Portal container={container}>
        <Popover.Positioner align="end" sideOffset={4} className="z-60 outline-none">
          <Popover.Popup
            data-slot="notices-panel"
            className="w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-e2 outline-none transition-[opacity,scale] duration-(--motion-base) data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:opacity-0"
          >
            <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2">
              <Popover.Title className="text-sm font-semibold">Avisos</Popover.Title>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => markRead.mutate(undefined)}
                disabled={unread === 0 || markRead.isPending}
              >
                Marcar todas como leídas
              </Button>
            </div>
            <div className="max-h-96 overflow-y-auto">
              {isLoading ? (
                <p className="px-4 py-4 text-sm text-muted-foreground">Cargando…</p>
              ) : isError ? (
                <p className="px-4 py-4 text-sm text-danger">No se han podido cargar los avisos.</p>
              ) : items.length === 0 ? (
                <p className="px-4 py-4 text-sm text-muted-foreground">
                  Aún no hay avisos. Aquí verás las reservas y las inscripciones que hagan los jugadores.
                </p>
              ) : (
                items.map((n) => <NoticeRow key={n.id} notice={n} onOpen={openNotice} />)
              )}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
