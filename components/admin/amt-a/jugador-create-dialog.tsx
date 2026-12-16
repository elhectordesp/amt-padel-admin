"use client";

import { useId, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import {
  EMPTY_PLAYER_FORM, GENDER_CHOICES, HAND_OPTIONS, POSITION_OPTIONS,
} from "@/components/admin/amt-a/jugadores-model";
import { CATEGORY_LABEL_SHORT as CATEGORY_LABEL, LEVELS } from "@/lib/constants";
import { invitationNotice } from "@/lib/player-invite";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import type { CategoryLevel, CreatePlayerPayload } from "@/types";

/**
 * «Nuevo jugador»: el alta de un jugador gestionado por AMT. Al crearlo abre su
 * ficha; si lleva email, el back le envía la invitación (y el aviso dice qué pasó).
 */
export function JugadorCreateDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const qc = useQueryClient();
  const baseId = useId();
  const [form, setForm] = useState<CreatePlayerPayload>(EMPTY_PLAYER_FORM);
  const set = <K extends keyof CreatePlayerPayload>(key: K, value: CreatePlayerPayload[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));
  const dirty = JSON.stringify(form) !== JSON.stringify(EMPTY_PLAYER_FORM);

  // Un doble clic en «Crear jugador» creaba dos: isPending no llega a
  // desactivar el botón antes del segundo clic. El candado es síncrono.
  const creatingRef = useRef(false);
  const createMutation = useMutation({
    mutationFn: (data: CreatePlayerPayload) => adminService.players.create(data),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["admin-players"] });
      const notice = invitationNotice(res.invitation);
      const text = `Jugador "${res.name}" creado.${notice ? ` ${notice.text}` : ""}`;
      if (notice?.kind === "warning") toast.warning(text);
      else toast.success(text);
      onClose();
      router.push(`/jugadores/${res.id}`);
    },
    onError: (err: Error) => toast.error(err.message ?? "Error al crear jugador"),
    onSettled: () => { creatingRef.current = false; },
  });

  const missingName = !form.firstName.trim() || !form.lastName.trim();
  const submit = () => {
    if (creatingRef.current || missingName) return;
    creatingRef.current = true;
    createMutation.mutate({
      ...form,
      email: form.email?.trim() || undefined,
      phone: form.phone?.trim() || undefined,
      city:  form.city?.trim()  || undefined,
    });
  };

  const noEmailYet = !form.email?.trim() && form.firstName.trim();

  return (
    <Modal
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      title="Nuevo jugador"
      size="lg"
      busy={createMutation.isPending}
      dirty={dirty}
      footer={
        <ModalFooter
          secondary={
            <Button variant="secondary" size="md" onClick={onClose} disabled={createMutation.isPending}>
              Cancelar
            </Button>
          }
          primary={
            <Button
              type="submit"
              form={`${baseId}-form`}
              size="md"
              disabled={missingName}
              loading={createMutation.isPending}
              loadingLabel="Creando…"
            >
              Crear jugador
            </Button>
          }
        />
      }
    >
      <form
        id={`${baseId}-form`}
        noValidate
        className="space-y-4"
        onSubmit={(e) => { e.preventDefault(); submit(); }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nombre">
            <Input value={form.firstName} onChange={(e) => set("firstName", e.target.value)} placeholder="Ej: Carlos" autoComplete="off" />
          </Field>
          <Field label="Apellidos">
            <Input value={form.lastName} onChange={(e) => set("lastName", e.target.value)} placeholder="Ej: García López" autoComplete="off" />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <ChoiceCards
            label="Género"
            value={form.gender}
            onValueChange={(gender) => set("gender", gender)}
            options={GENDER_CHOICES}
            size="sm"
          />
          <Field label="Categoría" optional>
            <Select
              value={form.categoryLevel ?? ""}
              onChange={(e) => set("categoryLevel", (e.target.value || undefined) as CategoryLevel | undefined)}
            >
              <option value="">Sin asignar</option>
              {LEVELS.map((l) => <option key={l} value={l}>{CATEGORY_LABEL[l]}</option>)}
            </Select>
          </Field>
        </div>

        <Field
          label="Email"
          optional
          hint={noEmailYet
            ? "Sin email este jugador no podrá activar su cuenta en la app"
            : "Si se indica, se le envía la invitación para activar su cuenta (si el email de invitación está activado)."}
        >
          <Input type="email" value={form.email ?? ""} onChange={(e) => set("email", e.target.value)} placeholder="jugador@email.com" autoComplete="off" />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Teléfono" optional>
            <Input type="tel" inputMode="tel" value={form.phone ?? ""} onChange={(e) => set("phone", e.target.value)} placeholder="+34 600 000 000" />
          </Field>
          <Field label="Ciudad" optional>
            <Input value={form.city ?? ""} onChange={(e) => set("city", e.target.value)} placeholder="Madrid" />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Posición" optional>
            <Select
              value={form.position ?? ""}
              onChange={(e) => set("position", (e.target.value || undefined) as CreatePlayerPayload["position"])}
              options={POSITION_OPTIONS}
            />
          </Field>
          <Field label="Mano" optional>
            <Select
              value={form.hand ?? ""}
              onChange={(e) => set("hand", (e.target.value || undefined) as CreatePlayerPayload["hand"])}
              options={HAND_OPTIONS}
            />
          </Field>
        </div>
      </form>
    </Modal>
  );
}
