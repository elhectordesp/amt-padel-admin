"use client";

import { useId, useRef, useState } from "react";
import Image from "next/image";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { AUTONOMOUS_COMMUNITIES } from "@/lib/constants/spain";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { isWebUrl } from "@/lib/utils/web-url";
import type { Sponsor, SponsorScope } from "@/types";
import { SponsorCarouselPreview } from "./sponsor-carousel-preview";
import {
  sponsorFormFrom,
  sponsorPayload,
  validateSponsorForm,
  type SponsorForm,
  type SponsorFormErrors,
  type SponsorPayload,
} from "./sponsor-form";
import { SPONSOR_SCOPE_ORDER, SPONSOR_SCOPES } from "./sponsor-scope";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** Los campos que pueden tener error, en el orden en que se ven: el foco va al primero. */
const ERROR_ORDER = ["name", "imageUrl", "websiteUrl", "tournamentId", "displayOrder"] as const;

const SCOPE_OPTIONS = SPONSOR_SCOPE_ORDER.map((scope) => ({
  value: scope,
  label: SPONSOR_SCOPES[scope].label,
  hint: SPONSOR_SCOPES[scope].hint,
  icon: SPONSOR_SCOPES[scope].icon,
}));

const COMMUNITY_OPTIONS = [
  { value: "", label: "Sin elegir" },
  ...AUTONOMOUS_COMMUNITIES.map((ccaa) => ({ value: ccaa, label: ccaa })),
];

/**
 * Crear o editar un patrocinador (en el móvil, hoja inferior): el formulario y,
 * al lado, la vista previa del carrusel de la app con lo que se va escribiendo.
 * Los errores salen junto a su campo y el foco va al primero. Un club no elige
 * alcance: sus patrocinadores son de torneo y necesitan el torneo.
 */
export function SponsorDialog({
  editing,
  tournaments,
  isClubUser,
  onClose,
}: {
  editing?: Sponsor;
  tournaments: readonly { id: string; name: string }[];
  isClubUser: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const baseId = useId();
  const ids: Record<(typeof ERROR_ORDER)[number], string> = {
    name: `${baseId}-nombre`,
    imageUrl: `${baseId}-imagen`,
    websiteUrl: `${baseId}-enlace`,
    tournamentId: `${baseId}-torneo`,
    displayOrder: `${baseId}-orden`,
  };
  const nameRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [initial] = useState(() => sponsorFormFrom(editing));
  const [form, setForm] = useState<SponsorForm>(initial);
  const [errors, setErrors] = useState<SponsorFormErrors>({});
  const [uploading, setUploading] = useState(false);

  /** Cambia un campo y quita su error: quien lo corrige ya no necesita verlo. */
  const set = <K extends keyof SponsorForm>(key: K, value: SponsorForm[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => (key in prev ? { ...prev, [key]: undefined } : prev));
  };

  const save = useMutation({
    mutationFn: (payload: SponsorPayload) =>
      editing ? adminService.sponsors.update(editing.id, payload) : adminService.sponsors.create(payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["sponsors"] });
      toast.success(editing ? "Patrocinador actualizado" : "Patrocinador creado");
      onClose();
    },
    onError: (e: Error) => toast.error(e.message || "No se ha podido guardar el patrocinador. Vuelve a intentarlo."),
  });

  const submit = () => {
    if (save.isPending || uploading) return;
    const next = validateSponsorForm(form, isClubUser);
    setErrors(next);
    const first = ERROR_ORDER.find((key) => next[key]);
    if (first) {
      document.getElementById(ids[first])?.focus();
      return;
    }
    save.mutate(sponsorPayload(form, isClubUser));
  };

  const upload = async (file: File) => {
    if (file.size > MAX_IMAGE_BYTES) {
      setErrors((prev) => ({ ...prev, imageUrl: "La imagen pesa más de 5 MB: elige una más ligera" }));
      return;
    }
    setUploading(true);
    try {
      const { imageUrl } = await adminService.upload.sponsorImage(file);
      set("imageUrl", imageUrl);
    } catch {
      setErrors((prev) => ({ ...prev, imageUrl: "No se ha podido subir la imagen. Vuelve a intentarlo." }));
    } finally {
      setUploading(false);
    }
  };

  // Los del mismo carrusel: activos y del mismo alcance
  const peers = (qc.getQueryData<Sponsor[]>(["sponsors"]) ?? []).filter((s) => s.active && s.scope === form.scope);
  // Solo una dirección web se pinta como imagen; mientras se escribe, sin imagen
  const imageUrl = isWebUrl(form.imageUrl) ? form.imageUrl.trim() : "";
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={editing ? "Editar patrocinador" : "Nuevo patrocinador"}
      size="xl"
      busy={save.isPending}
      dirty={dirty}
      initialFocus={nameRef}
      footer={
        <ModalFooter
          secondary={
            <Button variant="secondary" size="md" onClick={onClose} disabled={save.isPending}>
              Cancelar
            </Button>
          }
          primary={
            <Button size="md" loading={save.isPending} loadingLabel="Guardando…" disabled={uploading} onClick={submit}>
              {editing ? "Guardar cambios" : "Crear patrocinador"}
            </Button>
          }
        />
      }
    >
      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_17rem]">
        <form
          noValidate
          aria-busy={save.isPending || undefined}
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="space-y-4"
        >
          {/* Un club no elige: sus patrocinadores son siempre de torneo */}
          {!isClubUser && (
            <ChoiceCards<SponsorScope>
              label="Alcance"
              value={form.scope}
              onValueChange={(scope) => set("scope", scope)}
              options={SCOPE_OPTIONS}
              columns={3}
            />
          )}

          <Field label="Nombre" id={ids.name} error={errors.name}>
            <Input
              ref={nameRef}
              value={form.name}
              onChange={(e) => set("name", e.target.value)}
              placeholder="Raquetas García"
              autoComplete="off"
            />
          </Field>

          <Field label="Lema" optional>
            <Input
              value={form.tagline}
              onChange={(e) => set("tagline", e.target.value)}
              placeholder="Tu tienda de pádel en Sevilla"
              autoComplete="off"
            />
          </Field>

          <Field
            label="Imagen del banner"
            optional
            id={ids.imageUrl}
            error={errors.imageUrl}
            hint="JPG, PNG o WebP de 5 MB como mucho, en proporción 3:1 (por ejemplo, 1200 × 400 px). Sale como banner horizontal en el carrusel de la app: tu logo sobre el color de tu marca, o una imagen con el nombre y el lema."
          >
            <div className="flex gap-2">
              <Input
                value={form.imageUrl}
                onChange={(e) => set("imageUrl", e.target.value)}
                placeholder="https://..."
                inputMode="url"
                autoComplete="off"
              />
              <Button
                variant="secondary"
                size="md"
                iconStart={Upload}
                loading={uploading}
                loadingLabel="Subiendo…"
                onClick={() => fileRef.current?.click()}
              >
                Subir
              </Button>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void upload(file);
                e.target.value = "";
              }}
            />
            {imageUrl && (
              <div className="relative mt-2 aspect-[3/1] max-h-28 overflow-hidden rounded-lg border border-border bg-muted">
                <Image src={imageUrl} alt="La imagen del banner" fill unoptimized className="object-cover" />
              </div>
            )}
          </Field>

          <Field label="Enlace al pulsar el banner" optional id={ids.websiteUrl} error={errors.websiteUrl}>
            <Input
              value={form.websiteUrl}
              onChange={(e) => set("websiteUrl", e.target.value)}
              placeholder="https://raquetasgarcia.com"
              inputMode="url"
              autoComplete="off"
            />
          </Field>

          {form.scope === "TOURNAMENT" && (
            // Un club necesita uno de SUS torneos: el back rechaza «Torneo» sin torneo
            <Field label="Torneo" optional={!isClubUser} id={ids.tournamentId} error={errors.tournamentId}>
              <Select
                value={form.tournamentId}
                onChange={(e) => set("tournamentId", e.target.value)}
                placeholder={isClubUser ? "Elige un torneo" : undefined}
                options={[
                  ...(isClubUser ? [] : [{ value: "", label: "Sin torneo específico" }]),
                  ...tournaments.map((t) => ({ value: t.id, label: t.name })),
                ]}
              />
            </Field>
          )}

          {form.scope === "REGIONAL" && (
            <Field label="Comunidad autónoma" optional>
              <Select
                value={form.autonomousCommunity}
                onChange={(e) => set("autonomousCommunity", e.target.value)}
                options={COMMUNITY_OPTIONS}
              />
            </Field>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <DateField label="Válido desde (opcional)" value={form.validFrom} onChange={(day) => set("validFrom", day)} />
            <DateField label="Válido hasta (opcional)" value={form.validUntil} onChange={(day) => set("validUntil", day)} />
          </div>

          <Field
            label="Orden de aparición"
            id={ids.displayOrder}
            error={errors.displayOrder}
            hint="También se cambia arrastrando en la lista"
            className="sm:max-w-60"
          >
            <Input
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
              value={form.displayOrder}
              onChange={(e) => set("displayOrder", e.target.value)}
            />
          </Field>

          <Checkbox label="Activo" checked={form.active} onCheckedChange={(active) => set("active", active)} />
        </form>

        {/* Al cambiar de alcance cambia el carrusel: vuelve a empezar en este banner */}
        <div className="md:sticky md:top-0 md:self-start">
          <SponsorCarouselPreview
            key={form.scope}
            peers={peers}
            editingId={editing?.id}
            name={form.name}
            imageUrl={imageUrl}
            tagline={form.tagline}
          />
        </div>
      </div>
    </Modal>
  );
}
