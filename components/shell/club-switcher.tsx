"use client";

import { useId, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { activateClub } from "@/lib/auth";
import { toast } from "@/lib/toast";
import { ME_QUERY_KEY, useMe } from "@/lib/use-me";
import { isClub, useRole } from "@/lib/use-role";

/** El club con el que trabaja ahora quien tiene la sesión (null si no se sabe o es AMT). */
export function useActiveClubName(): string | null {
  const { role, clubId } = useRole();
  const { data: me } = useMe();
  if (!isClub(role)) return null;
  const activeId = me?.activeClubId ?? clubId;
  return me?.clubs?.find((c) => c.clubId === activeId)?.clubName ?? null;
}

/**
 * Debajo de la marca: el nombre del club o, si la persona lleva varios, el
 * selector que cambia la sesión de club y recarga en la portada (el mismo
 * camino que el selector del tema actual).
 */
export function ClubSwitcher() {
  const id = useId();
  const { role } = useRole();
  const { data: me } = useMe();
  const qc = useQueryClient();
  const [changing, setChanging] = useState(false);
  const clubName = useActiveClubName();
  const clubs = me?.clubs ?? [];

  if (!isClub(role)) return null;
  if (clubs.length < 2) {
    return clubName ? <p className="truncate text-sm font-medium text-nav-foreground">{clubName}</p> : null;
  }

  const onChange = async (clubId: string) => {
    if (clubId === me?.activeClubId) return;
    setChanging(true);
    try {
      await activateClub(clubId);
      // Nada del club anterior en la caché ni en el router: carga entera de la portada
      qc.clear();
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = "/";
    } catch (err) {
      setChanging(false);
      toast.error(err instanceof Error ? err.message : "No se pudo cambiar de club");
      qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
    }
  };

  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs font-semibold text-nav-muted">
        Club
      </label>
      <select
        id={id}
        value={me?.activeClubId ?? ""}
        disabled={changing}
        onChange={(e) => onChange(e.target.value)}
        className="h-(--control-h) w-full rounded-lg border border-control bg-surface px-2 text-(length:--field-font) text-foreground disabled:border-disabled-border disabled:bg-disabled disabled:text-disabled-foreground"
      >
        {!me?.activeClubId && (
          <option value="" disabled>
            Elige un club
          </option>
        )}
        {clubs.map((c) => (
          <option key={c.clubId} value={c.clubId}>
            {c.clubName}
          </option>
        ))}
      </select>
    </div>
  );
}
