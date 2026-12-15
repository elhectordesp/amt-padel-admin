"use client";

import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { adminService } from "@/lib/services/admin";
import type { Gender } from "@/types";

/**
 * Pone el género a un jugador al que le falta, allí mismo (en la hoja de
 * inscribir o de cambiar la pareja), en vez de mandar al gestor a pedírselo a
 * AMT. El back solo lo guarda si hoy no tiene y el jugador tiene relación con
 * el club. Un fallo se dice junto a los botones, no desaparece.
 */
export function MissingGenderField({
  playerId,
  playerName,
  onSet,
}: {
  playerId: string;
  playerName: string;
  /** Tras guardarlo: quien lo muestra actualiza su copia del jugador. */
  onSet: (gender: Gender) => void;
}) {
  const setGender = useMutation({
    mutationFn: (gender: Gender) => adminService.players.setMissingGender(playerId, gender),
    onSuccess: (res) => onSet(res.gender),
  });

  return (
    <div data-slot="missing-gender" className="space-y-2">
      <p className="text-sm font-medium text-foreground">{`Género de ${playerName}`}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="md" loading={setGender.isPending} onClick={() => setGender.mutate("M")}>
          Masculino
        </Button>
        <Button variant="secondary" size="md" loading={setGender.isPending} onClick={() => setGender.mutate("F")}>
          Femenino
        </Button>
      </div>
      {setGender.isError && (
        <p role="alert" className="text-sm text-danger">
          {setGender.error.message || "No se pudo guardar el género"}
        </p>
      )}
    </div>
  );
}
