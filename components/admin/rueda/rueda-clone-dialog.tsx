"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Loader2, X } from "lucide-react";
import { RuedaFranjaClashes } from "@/components/admin/rueda/rueda-franja-clashes";
import { adminService } from "@/lib/services/admin";
import { ruedaCloneDates } from "@/lib/utils/rueda";
import { franjaClashesOf } from "@/lib/utils/rueda-franja-clashes";
import { tournamentTimeZone } from "@/lib/utils/time-zone";
import type { Tournament } from "@/types";

/**
 * «Duplicar» una rueda: la copia lleva las reglas y el orden de las pistas, no
 * las inscripciones ni las rondas. Pide el día de la nueva (sin él, el back
 * movería la rueda un año): las fechas de una rueda son instantes, así que la
 * copia conserva la hora de inicio y de fin de la original y cambia el día.
 */
export function RuedaCloneDialog({ tournament, onClose }: { tournament: Tournament; onClose: () => void }) {
  const qc = useQueryClient();
  const router = useRouter();
  const [name, setName] = useState(`${tournament.name} (Copia)`);
  const [day, setDay] = useState("");
  const dates = day ? ruedaCloneDates(tournament, day) : null;

  const cloneMut = useMutation({
    mutationFn: () => adminService.tournaments.duplicate(tournament.id, { name: name.trim() || undefined, ...dates }),
    onSuccess: (cloned) => {
      qc.invalidateQueries({ queryKey: ["tournaments"] });
      onClose();
      router.push(`/ruedas/${cloned.id}`);
    },
  });

  // Si algo ya ocupa las pistas ese día (el 409 lo lista), se enseña qué es; las pistas, por su nombre
  const clashes = franjaClashesOf(cloneMut.error);
  const clubId = tournament.club?.id;
  const courtsQuery = useQuery({
    queryKey: ["admin-courts", clubId],
    queryFn:  () => adminService.courts.list(clubId!),
    enabled:  !!clashes && !!clubId,
  });

  const close = () => { if (!cloneMut.isPending) onClose(); };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={close} />
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="rueda-clone-title"
        onSubmit={(e) => { e.preventDefault(); if (dates) cloneMut.mutate(); }}
        className="relative w-full max-w-md bg-card border border-border rounded-xl shadow-2xl p-6 space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="rueda-clone-title" className="font-heading text-lg text-foreground">Duplicar la rueda</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              La copia lleva las reglas y el orden de las pistas, con la hora de inicio y de fin de la original. Sin inscripciones ni rondas.
            </p>
          </div>
          <button type="button" onClick={close} aria-label="Cerrar" className="p-1.5 rounded-md hover:bg-secondary text-muted-foreground">
            <X size={15} />
          </button>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="rueda-clone-name" className="text-xs font-medium text-muted-foreground">Nombre de la nueva rueda</label>
          <input
            id="rueda-clone-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-2 rounded-md bg-secondary border border-border text-sm text-foreground outline-none focus:border-[#D4AF37] transition-colors"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="rueda-clone-day" className="text-xs font-medium text-muted-foreground">Día de la nueva rueda</label>
          <input
            id="rueda-clone-day"
            type="date"
            value={day}
            onChange={(e) => setDay(e.target.value)}
            className="w-full px-3 py-2 rounded-md bg-secondary border border-border text-sm text-foreground outline-none focus:border-[#D4AF37] transition-colors"
          />
        </div>

        {cloneMut.error && <p role="alert" className="text-xs text-red-400">{cloneMut.error.message || "No se pudo duplicar la rueda"}</p>}
        {clashes && (
          <RuedaFranjaClashes
            clashes={clashes}
            courtNames={new Map((courtsQuery.data ?? []).map((c) => [c.id, c.name]))}
            timeZone={tournamentTimeZone(tournament)}
          />
        )}

        <div className="flex gap-3 pt-1">
          <button
            type="button"
            onClick={close}
            disabled={cloneMut.isPending}
            className="flex-1 px-4 py-2 rounded-md border border-border text-sm text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!dates || cloneMut.isPending}
            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md bg-[#D4AF37] text-[#0C0C0C] text-sm font-semibold hover:bg-[#C49F2A] transition-colors disabled:opacity-60"
          >
            {cloneMut.isPending && <Loader2 size={14} className="animate-spin" />}
            Duplicar
          </button>
        </div>
      </form>
    </div>
  );
}
