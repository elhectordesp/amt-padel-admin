"use client";

import Image from "next/image";
import {
  AtSign, Building2, CalendarCheck, Globe, LayoutGrid, LifeBuoy, MapPin, Pencil, Phone, Power, PowerOff, UserPlus, Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { MenuItem } from "@/components/ui/menu";
import { RowActions } from "@/components/ui/row-actions";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { ClubAccountsToggle, ClubTreasuryToggle } from "@/components/admin/amt-a/club-accounts-toggle";
import { ClubStatusChip } from "@/components/admin/amt-a/club-status";
import { clubStatus, toggleConfirm } from "@/lib/utils/club-status";
import type { Club } from "@/types";

/** Lo que se puede hacer con un club desde su fila. */
export interface ClubRowActions {
  edit: (club: Club) => void;
  courts: (club: Club) => void;
  bookings: (club: Club) => void;
  admins: (club: Club) => void;
  /** Abre la confirmación de desactivar, reactivar o activar. */
  askToggle: (club: Club) => void;
  /** Activa sin preguntar: el club por configurar que ya tiene sus datos. */
  activate: (club: Club) => void;
  support: (club: Club) => void;
}

/**
 * La acción principal de la fila: la más probable según el estado. Un club por
 * configurar que ya tiene sus datos se activa; si le falta propietario, se le
 * invita; en cualquier otro caso, se edita.
 */
export type ClubPrimary = "activate" | "invite" | "edit";

export function clubPrimary(club: Club): ClubPrimary {
  if (clubStatus(club) !== "pending") return "edit";
  if (club.pendingSetup === false) return "activate";
  if (club.hasOwner === false) return "invite";
  return "edit";
}

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

/** Una fila de la lista de clubes. */
export function ClubRow({
  club,
  actions,
  working,
}: {
  club: Club;
  actions: ClubRowActions;
  /** Está desactivándose, activándose o entrando como soporte: sus acciones esperan. */
  working: boolean;
}) {
  const status = clubStatus(club);
  const toggle = toggleConfirm(club);
  const primary = clubPrimary(club);
  const tournaments = club.tournamentCount ?? 0;

  const items: MenuItem[] = [
    ...(primary !== "edit" ? [{ label: "Editar club", icon: Pencil, onSelect: () => actions.edit(club) }] : []),
    ...(status === "pending" && club.hasOwner === false && primary !== "invite"
      ? [{ label: "Invitar al propietario", icon: UserPlus, onSelect: () => actions.admins(club) }]
      : []),
    { label: "Pistas", icon: LayoutGrid, onSelect: () => actions.courts(club) },
    { label: "Reservas del club", icon: CalendarCheck, onSelect: () => actions.bookings(club) },
    { label: "Administradores del club", icon: Users, onSelect: () => actions.admins(club) },
    { label: "Entrar como soporte", icon: LifeBuoy, onSelect: () => actions.support(club), disabled: working },
    {
      label: `${toggle.label} club`,
      icon: status === "active" ? Power : PowerOff,
      danger: toggle.danger,
      disabled: working,
      onSelect: () => actions.askToggle(club),
    },
  ];

  return (
    <Table.Row>
      <Table.Cell>
        <div className="flex min-w-0 items-center gap-3">
          {club.logoUrl ? (
            <Image
              src={club.logoUrl}
              alt={club.name}
              width={40}
              height={40}
              unoptimized
              className="shrink-0 rounded-lg border border-border bg-muted object-contain p-1"
            />
          ) : (
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted">
              <Building2 aria-hidden className="size-5 text-muted-foreground" />
            </span>
          )}
          <div className="min-w-0">
            {/* Hasta dos líneas: con la tabla estrecha el nombre no se queda en nada */}
            <p className="line-clamp-2 text-sm font-semibold break-words" title={club.name}>
              {club.name}
            </p>
            <p className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
              <MapPin aria-hidden className="size-3 shrink-0" />
              <span className="truncate">
                {club.city}
                {club.autonomousCommunity ? ` · ${club.autonomousCommunity}` : ""}
              </span>
            </p>
            {/* Las etiquetas, debajo del nombre */}
            {(status !== "active" || club.isAmtPartner || club.hasOwner === false) && (
              <div className="mt-1 flex flex-wrap items-center gap-1">
                <ClubStatusChip status={status} />
                {club.hasOwner === false && <StatusChip tone="danger">Sin propietario</StatusChip>}
                {club.isAmtPartner && (
                  <StatusChip tone="primary" icon={null}>
                    AMT
                  </StatusChip>
                )}
              </div>
            )}
            {/* Donde la columna de torneos se oculta, va aquí */}
            {tournaments > 0 && (
              <p className="mt-1 text-xs text-muted-foreground lg:hidden">{plural(tournaments, "torneo", "torneos")}</p>
            )}
          </div>
        </div>
      </Table.Cell>

      <Table.Cell>
        {/* Módulo Cuentas y, sobre él, socios y tesorería: los enciende AMT a mano, club a club */}
        <div className="min-w-60 space-y-1">
          <ClubAccountsToggle clubId={club.id} clubName={club.name} enabled={club.accountsEnabled === true} />
          <ClubTreasuryToggle
            clubId={club.id}
            clubName={club.name}
            enabled={club.treasuryEnabled === true}
            accountsEnabled={club.accountsEnabled === true}
          />
        </div>
      </Table.Cell>

      <Table.Cell>
        <div className="space-y-1 text-xs text-muted-foreground">
          {club.address && (
            <p className="flex items-center gap-1.5">
              <MapPin aria-hidden className="size-3 shrink-0" />
              <span className="truncate">{club.address}</span>
            </p>
          )}
          {club.phone && (
            <p className="flex items-center gap-1.5">
              <Phone aria-hidden className="size-3 shrink-0" /> {club.phone}
            </p>
          )}
          {(club.website || club.instagram) && (
            <p className="flex items-center gap-3">
              {club.website && (
                <a href={club.website} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline underline-offset-2 hover:text-foreground">
                  <Globe aria-hidden className="size-3" /> Web
                </a>
              )}
              {club.instagram && (
                <a
                  href={`https://instagram.com/${club.instagram.replace("@", "")}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 underline underline-offset-2 hover:text-foreground"
                >
                  <AtSign aria-hidden className="size-3" /> {club.instagram}
                </a>
              )}
            </p>
          )}
        </div>
      </Table.Cell>

      <Table.Cell>{tournaments > 0 ? plural(tournaments, "torneo", "torneos") : "—"}</Table.Cell>

      <Table.Cell>
        <RowActions
          menuLabel={`Más acciones de ${club.name}`}
          items={items}
          primary={
            primary === "activate" ? (
              <Button
                size="sm"
                variant="primary"
                aria-label={`Activar club ${club.name}`}
                loading={working}
                onClick={() => actions.activate(club)}
              >
                Activar club
              </Button>
            ) : primary === "invite" ? (
              <Button size="sm" variant="primary" aria-label={`Invitar al propietario de ${club.name}`} onClick={() => actions.admins(club)}>
                Invitar al propietario
              </Button>
            ) : (
              <Button size="sm" variant="secondary" aria-label={`Editar ${club.name}`} onClick={() => actions.edit(club)}>
                Editar
              </Button>
            )
          }
        />
      </Table.Cell>
    </Table.Row>
  );
}
