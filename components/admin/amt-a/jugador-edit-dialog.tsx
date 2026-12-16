"use client";

import { useId, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { GENDER_CHOICES, HAND_OPTIONS, POSITION_OPTIONS } from "@/components/admin/amt-a/jugadores-model";
import { ApiError } from "@/lib/api";
import { CATEGORY_LABEL, LEVELS, NO_GENDER_LABEL, playerGender } from "@/lib/constants";
import { toastGenderConflicts } from "@/lib/gender-conflicts";
import { playerEditProblem, playerUpdatePayload } from "@/lib/player-edit";
import { invitationNotice } from "@/lib/player-invite";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import type { CategoryLevel, Player, UpdatePlayerPayload } from "@/types";

/** Lo que dice el jugador ahora, para el formulario. */
function initialForm(player: Player): UpdatePlayerPayload {
  const [firstName = "", ...rest] = player.name.split(" ");
  return {
    firstName,
    lastName:      rest.join(" "),
    // Sin género: ninguno marcado (antes, Masculino, y se le grababa al guardar)
    gender:        playerGender(player) ?? undefined,
    email:         player.email ?? "",
    phone:         player.phone ?? "",
    city:          player.city ?? "",
    // Sin categoría: el selector queda en «Sin asignar»
    categoryLevel: player.level ?? null,
    bio:           player.bio ?? "",
  };
}

/** «Editar datos»: nombre, género, categoría, contacto, posición, mano y presentación del jugador. */
export function JugadorEditDialog({ player, onClose }: { player: Player; onClose: () => void }) {
  const qc = useQueryClient();
  const baseId = useId();
  const [initial] = useState(() => initialForm(player));
  const [form, setForm] = useState<UpdatePlayerPayload>(initial);
  const set = <K extends keyof UpdatePlayerPayload>(key: K, value: UpdatePlayerPayload[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);

  // Lo que tiene ahora, para saber qué se ha vaciado en «Editar datos»
  const current = {
    level:   player.level,
    gender:  playerGender(player),
    email:   player.email,
    phone:   player.phone,
    city:    player.city,
    bio:     player.bio,
    usesApp: !player.managedByAdmin || player.activationStatus === "active",
  };
  const problem = playerEditProblem(form, current);

  const editMutation = useMutation({
    mutationFn: (data: UpdatePlayerPayload) => adminService.players.update(player.id, data),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["player", player.id] });
      qc.invalidateQueries({ queryKey: ["admin-players"] });
      // Si se le cambió el email antes de activar la cuenta: qué pasó con la invitación
      const notice = invitationNotice(res?.invitation);
      const text = `Datos del jugador actualizados.${notice ? ` ${notice.text}` : ""}`;
      if (notice?.kind === "warning") toast.warning(text);
      else toast.success(text);
      // Con el género nuevo ya no encaja en alguna inscripción: cuáles y qué hacer
      toastGenderConflicts(res.genderConflicts, "player");
      onClose();
    },
    onError: (err: Error) => {
      toast.error(err.message ?? "Error al actualizar");
      // Activó su cuenta mientras se editaba y el back no deja quitarle el
      // email: con sus datos al día, el formulario ya lo avisa y no deja guardar
      if (err instanceof ApiError && err.code === "ACTIVE_PLAYER_EMAIL_REQUIRED")
        qc.invalidateQueries({ queryKey: ["player", player.id] });
    },
  });

  const submit = () => {
    if (editMutation.isPending || problem) return;
    editMutation.mutate(playerUpdatePayload(form, current));
  };

  return (
    <Modal
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      title="Editar jugador"
      size="lg"
      busy={editMutation.isPending}
      dirty={dirty}
      footer={
        <ModalFooter
          secondary={
            <Button variant="secondary" size="md" onClick={onClose} disabled={editMutation.isPending}>
              Cancelar
            </Button>
          }
          primary={
            <Button
              type="submit"
              form={`${baseId}-form`}
              size="md"
              disabled={!!problem}
              loading={editMutation.isPending}
              loadingLabel="Guardando…"
            >
              Guardar cambios
            </Button>
          }
        />
      }
    >
      <form id={`${baseId}-form`} noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nombre">
            <Input value={form.firstName ?? ""} onChange={(e) => set("firstName", e.target.value)} autoComplete="off" />
          </Field>
          <Field label="Apellidos">
            <Input value={form.lastName ?? ""} onChange={(e) => set("lastName", e.target.value)} autoComplete="off" />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <ChoiceCards
            label="Género"
            // Sin género: ninguno elegido, y guardar otro dato no le pone uno
            value={form.gender ?? null}
            onValueChange={(gender) => set("gender", gender)}
            options={GENDER_CHOICES}
            size="sm"
            hint={!form.gender ? `${NO_GENDER_LABEL}: no juega masculina, femenina ni mixta hasta que se le ponga.` : undefined}
          />
          <Field label="Categoría">
            <Select
              value={form.categoryLevel ?? ""}
              onChange={(e) => set("categoryLevel", (e.target.value || null) as CategoryLevel | null)}
            >
              <option value="">Sin asignar</option>
              {LEVELS.map((l) => <option key={l} value={l}>{CATEGORY_LABEL[l]}</option>)}
            </Select>
          </Field>
        </div>

        <Field label="Email" error={problem}>
          <Input type="email" value={form.email ?? ""} onChange={(e) => set("email", e.target.value)} autoComplete="off" />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Teléfono">
            <Input type="tel" inputMode="tel" value={form.phone ?? ""} onChange={(e) => set("phone", e.target.value)} />
          </Field>
          <Field label="Ciudad">
            <Input value={form.city ?? ""} onChange={(e) => set("city", e.target.value)} />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Posición">
            <Select
              value={form.position ?? ""}
              onChange={(e) => set("position", (e.target.value || undefined) as UpdatePlayerPayload["position"])}
              options={POSITION_OPTIONS}
            />
          </Field>
          <Field label="Mano">
            <Select
              value={form.hand ?? ""}
              onChange={(e) => set("hand", (e.target.value || undefined) as UpdatePlayerPayload["hand"])}
              options={HAND_OPTIONS}
            />
          </Field>
        </div>

        <Field label="Bio">
          <Textarea rows={3} value={form.bio ?? ""} onChange={(e) => set("bio", e.target.value)} />
        </Field>
      </form>
    </Modal>
  );
}
