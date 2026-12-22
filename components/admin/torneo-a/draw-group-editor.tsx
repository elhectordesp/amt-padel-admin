"use client";

import { Pencil, Plus, Trash2, X } from "lucide-react";
import { Banner } from "@/components/ui/banner";
import { Button, IconButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import type { LeagueStandingsGroup } from "@/components/admin/league-tabs";
import type { PairRegistration } from "@/lib/utils/registration-pairs";

/** Un miembro de un grupo: la pareja por su primer jugador (y el compañero). */
export interface GroupMember {
  userId: string;
  partnerId: string | null;
}

/** Máximo de grupos de una categoría (el del back). */
export const MAX_GROUPS = 16;

const LOCKED_HINT = "Cuadro publicado: ocúltalo o fuerza la edición (aviso de arriba)";

/** Los miembros de un grupo tal como están guardados: una fila por pareja. */
export function savedMembers(group: LeagueStandingsGroup): GroupMember[] {
  return (group.rows ?? [])
    .filter((r) => r.userId)
    .map((r) => ({ userId: r.userId, partnerId: r.partnerId ?? null }));
}

const pairName = (pair: PairRegistration) =>
  pair.primary.partner ? `${pair.primary.user.name} / ${pair.primary.partner.name}` : pair.primary.user.name;

/**
 * El editor de grupos de una categoría (R3 E3): sus grupos con las parejas de
 * cada uno y, en «Editar reparto», quitar parejas y añadir las confirmadas que
 * no están en otro grupo; todo se guarda a la vez. Renombrar, borrar y añadir
 * grupos, y reestructurarlos, son acciones aparte con su confirmación (las
 * abre quien lo monta). Con el cuadro publicado todo se apaga y dice por qué.
 */
export function DrawGroupEditor({
  groups,
  confirmedPairs,
  loading,
  canEdit,
  locked,
  editMode,
  edits,
  saving,
  addingGroup,
  onEditModeChange,
  onEdit,
  onSave,
  onRename,
  onDeleteGroup,
  onAddGroup,
  onRestructure,
}: {
  groups: readonly LeagueStandingsGroup[];
  /** Las parejas confirmadas de la categoría. */
  confirmedPairs: readonly PairRegistration[];
  loading: boolean;
  canEdit: boolean;
  locked: boolean;
  editMode: boolean;
  /** Lo editado y sin guardar, por grupo; el que no está, es el guardado. */
  edits: Record<string, GroupMember[]>;
  saving: boolean;
  addingGroup: boolean;
  onEditModeChange: (on: boolean) => void;
  onEdit: (groupId: string, members: GroupMember[]) => void;
  onSave: () => void;
  onRename: (group: LeagueStandingsGroup) => void;
  onDeleteGroup: (group: LeagueStandingsGroup) => void;
  onAddGroup: () => void;
  onRestructure: () => void;
}) {
  const membersOf = (g: LeagueStandingsGroup) => edits[g.id] ?? savedMembers(g);
  const findPair = (userId: string) =>
    confirmedPairs.find((p) => p.primary.userId === userId || p.primary.partnerId === userId);

  return (
    <Card
      title="Reparto de grupos"
      actions={
        canEdit && groups.length > 0 ? (
          editMode ? (
            <>
              <Button variant="secondary" size="md" disabled={saving} onClick={() => onEditModeChange(false)}>
                Descartar cambios
              </Button>
              <Button variant="primary" size="md" loading={saving} onClick={onSave}>
                Guardar el reparto
              </Button>
            </>
          ) : (
            <>
              <Button variant="secondary" size="md" iconStart={Pencil} disabled={locked} title={locked ? LOCKED_HINT : undefined} onClick={() => onEditModeChange(true)}>
                Editar reparto
              </Button>
              <Button variant="secondary" size="md" disabled={locked} title={locked ? LOCKED_HINT : undefined} onClick={onRestructure}>
                Reestructurar grupos
              </Button>
            </>
          )
        ) : undefined
      }
    >
      <p className="mb-3 text-sm text-muted-foreground">
        Reorganiza las parejas de cada grupo. Para rehacer todo desde cero, usa «Generar cuadro» o «Regenerar todo».
      </p>

      {groups.length === 0 ? (
        <p className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          Sin grupos creados todavía. Usa «Generar cuadro» y elige «Crear grupos vacíos y asignar a mano» para configurarlos a mano.
        </p>
      ) : loading ? (
        <Skeleton variant="block" />
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            {groups.length} {groups.length === 1 ? "grupo" : "grupos"} · {confirmedPairs.length} parejas confirmadas.
          </p>
          {editMode && (
            <Banner tone="warning">Guardar reemplaza todos los miembros de cada grupo y regenera sus partidos.</Banner>
          )}
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {groups.map((grp) => {
              const members = membersOf(grp);
              // Parejas ya en otro grupo (lo editado o lo guardado) o en este: no se ofrecen
              const taken = new Set<string>();
              for (const other of groups) {
                for (const m of membersOf(other)) {
                  taken.add(m.userId);
                  if (m.partnerId) taken.add(m.partnerId);
                }
              }
              const available = confirmedPairs.filter(
                (p) => !taken.has(p.primary.userId) && !(p.primary.partnerId && taken.has(p.primary.partnerId)),
              );
              return (
                <section key={grp.id} aria-label={grp.label} className="space-y-2 rounded-md border border-border bg-surface-muted p-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-foreground">{grp.label}</h4>
                    {canEdit && (
                      <div className="flex items-center">
                        <IconButton label={`Renombrar ${grp.label}`} icon={Pencil} size="sm" onClick={() => onRename(grp)} />
                        <IconButton
                          label={`Borrar ${grp.label}`}
                          icon={Trash2}
                          size="sm"
                          disabled={locked}
                          title={locked ? LOCKED_HINT : undefined}
                          onClick={() => onDeleteGroup(grp)}
                        />
                      </div>
                    )}
                  </div>
                  {members.length === 0 && <p className="text-sm text-muted-foreground">Sin parejas asignadas todavía</p>}
                  <ul className="space-y-1">
                    {members.map((member) => {
                      const pair = findPair(member.userId);
                      const name = pair ? pairName(pair) : member.userId;
                      return (
                        <li key={member.userId} className="flex items-center gap-1.5 text-sm text-foreground">
                          <span className="min-w-0 flex-1 truncate">{name}</span>
                          {editMode && (
                            <IconButton
                              label={`Quitar a ${name} de ${grp.label}`}
                              icon={X}
                              size="sm"
                              onClick={() => onEdit(grp.id, members.filter((m) => m.userId !== member.userId))}
                            />
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  {editMode && available.length > 0 && (
                    <Select
                      aria-label={`Añadir pareja a ${grp.label}`}
                      value=""
                      onChange={(e) => {
                        const pair = confirmedPairs.find((p) => p.primary.userId === e.target.value);
                        if (pair) onEdit(grp.id, [...members, { userId: pair.primary.userId, partnerId: pair.primary.partnerId ?? null }]);
                      }}
                      options={[
                        { value: "", label: "Añadir pareja…" },
                        ...available.map((p) => ({ value: p.primary.userId, label: pairName(p) })),
                      ]}
                    />
                  )}
                  {editMode && members.length < 2 && <p className="text-sm text-warning">Mínimo 2 parejas por grupo</p>}
                </section>
              );
            })}
            {canEdit && (
              <Button
                variant="secondary"
                size="lg"
                iconStart={Plus}
                className="min-h-24 border-dashed"
                loading={addingGroup}
                disabled={groups.length >= MAX_GROUPS || locked}
                title={locked ? LOCKED_HINT : groups.length >= MAX_GROUPS ? `Máximo ${MAX_GROUPS} grupos` : undefined}
                onClick={onAddGroup}
              >
                Nuevo grupo
              </Button>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
