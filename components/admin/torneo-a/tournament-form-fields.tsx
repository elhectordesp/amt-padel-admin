"use client";

/**
 * Los campos que comparten el asistente de «Nuevo torneo» / «Nueva liga»,
 * «Editar» y las opciones de torneo del club, en el tema A (R3 E4). Los de
 * hoy (`tournament-options-fields.tsx`, `form/index.tsx`) quedan para la
 * pantalla actual hasta R5.
 */

import { useId, useRef, useState } from "react";
import Image from "next/image";
import { ImageIcon, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { ChoiceCards, type ChoiceOption } from "@/components/ui/choice-cards";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { adminService } from "@/lib/services/admin";
import { charCount } from "@/lib/utils/char-count";
import {
  HIDE_FROM_APP_MAX_DAYS,
  PARTICIPANTS_VISIBILITY_OPTIONS,
} from "@/lib/utils/tournament-options";
import type { ParticipantsVisibility, TournamentTier } from "@/types";

/** Un bloque de un formulario: tarjeta con su título y, si hace falta, una línea que lo explica. */
export function FormSection({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <Card title={title}>
      {hint && <p className="-mt-2 mb-4 text-sm text-muted-foreground">{hint}</p>}
      <div className="space-y-4">{children}</div>
    </Card>
  );
}

/** Una opción del torneo que se marca o no, con su explicación debajo. */
export function OptionCheckbox({
  title, help, checked, onCheckedChange, disabled,
}: {
  title:           string;
  help:            string;
  checked:         boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?:       boolean;
}) {
  return (
    <Checkbox
      label={
        <>
          <span className="block font-medium">{title}</span>
          <span className="block text-xs text-muted-foreground">{help}</span>
        </>
      }
      checked={checked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
      className="items-start"
    />
  );
}

/** Un texto plano (sin formato) con su contador: lo que se manda va sin los espacios de los bordes. */
export function PlainTextField({
  label, value, onChange, max, rows = 4, placeholder, hint, error, name, optional = true,
}: {
  label:        string;
  value:        string;
  onChange:     (value: string) => void;
  max:          number;
  rows?:        number;
  placeholder?: string;
  hint?:        string;
  error?:       string;
  name?:        string;
  optional?:    boolean;
}) {
  const length = charCount(value.trim());
  return (
    <Field
      label={label}
      optional={optional}
      error={error}
      hint={
        <>
          {hint && <>{hint} </>}
          <span className={length > max ? "font-semibold text-danger" : undefined}>
            {length}/{max}
          </span>
        </>
      }
    >
      <Textarea name={name} value={value} rows={rows} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

/** El nivel del torneo en el circuito AMT (el campo `tier`). */
const TIER_CHOICES: readonly ChoiceOption<TournamentTier>[] = [
  { value: "BRONZE",   label: "Open",     hint: "Torneo abierto · categoría Bronze" },
  { value: "SILVER",   label: "Silver",   hint: "Nivel intermedio · puntos SPA x1.5" },
  { value: "GOLD",     label: "Gold",     hint: "Nivel alto · puntos SPA x2" },
  { value: "PLATINUM", label: "Platinum", hint: "Élite · máxima dotación de puntos" },
];

export function TierChoice({
  value, onChange, disabled,
}: {
  value:     TournamentTier;
  onChange:  (value: TournamentTier) => void;
  disabled?: boolean;
}) {
  return (
    <ChoiceCards
      label="Nivel en el circuito AMT"
      value={value}
      onValueChange={onChange}
      options={TIER_CHOICES}
      columns={2}
      wrapHints
      disabled={disabled}
    />
  );
}

export interface TournamentVisibility {
  participantsVisibility: ParticipantsVisibility;
  showClubInsteadOfCourt: boolean;
  /** null: nunca. NaN mientras el campo de los días está vacío (no vale al guardar). */
  hideFromAppAfterDays:   number | null;
}

const VISIBILITY_CHOICES: readonly ChoiceOption<ParticipantsVisibility>[] = PARTICIPANTS_VISIBILITY_OPTIONS.map(
  (o) => ({ value: o.value, label: o.label, hint: o.help }),
);

/** Lo que ven los jugadores: la lista de inscritos, la pista y cuánto sigue el torneo en la app. */
export function TournamentVisibilityFields({
  value, onChange, hideFromAppError, disabled,
}: {
  value:             TournamentVisibility;
  onChange:          (patch: Partial<TournamentVisibility>) => void;
  hideFromAppError?: string;
  disabled?:         boolean;
}) {
  const days = value.hideFromAppAfterDays;
  const hides = days !== null;
  return (
    <div className="space-y-4">
      <ChoiceCards
        label="Quién ve la lista de inscritos"
        hint="No oculta los grupos ni el cuadro (si los publicas antes de empezar, se ven), ni cuántas parejas hay inscritas en cada categoría."
        value={value.participantsVisibility}
        onValueChange={(participantsVisibility) => onChange({ participantsVisibility })}
        options={VISIBILITY_CHOICES}
        columns={1}
        wrapHints
        disabled={disabled}
      />

      <Checkbox
        label={
          <>
            <span className="block font-medium">Mostrar el club en vez de la pista</span>
            <span className="block text-xs text-muted-foreground">
              En la app, en los avisos y en el visor público, cada partido dice el nombre del club en vez de su pista. En el panel sigues viendo la pista. Con esto activado, mover un partido solo de pista no avisa a los jugadores.
            </span>
          </>
        }
        checked={value.showClubInsteadOfCourt}
        onCheckedChange={(showClubInsteadOfCourt) => onChange({ showClubInsteadOfCourt })}
        disabled={disabled}
        className="items-start"
      />

      <div className="space-y-2">
        <Checkbox
          label={
            <>
              <span className="block font-medium">Quitarlo del listado de la app cuando acabe</span>
              <span className="block text-xs text-muted-foreground">
                Deja de salir en el listado de torneos de la app. Su ficha, el visor público y los enlaces siguen funcionando, y los jugadores lo siguen viendo en su historial.
              </span>
            </>
          }
          checked={hides}
          onCheckedChange={(checked) => onChange({ hideFromAppAfterDays: checked ? 0 : null })}
          disabled={disabled}
          className="items-start"
        />
        {hides && (
          <Field
            label="Días después del último día del torneo"
            hint="0 = en cuanto acaba"
            error={hideFromAppError}
            className="max-w-xs"
          >
            <Input
              type="number"
              inputMode="numeric"
              min={0}
              max={HIDE_FROM_APP_MAX_DAYS}
              step={1}
              disabled={disabled}
              value={days !== null && Number.isFinite(days) ? days : ""}
              onChange={(e) => onChange({ hideFromAppAfterDays: e.target.value === "" ? NaN : Number(e.target.value) })}
            />
          </Field>
        )}
      </div>
    </div>
  );
}

/**
 * Una fecha con su error: `DateField` lleva su propia etiqueta, así que el
 * error se pinta debajo y se enlaza con `aria-describedby`.
 */
export function FormDateField({
  label, value, onChange, error, hint, min, max, name, disabled,
}: {
  label:     string;
  value:     string;
  onChange:  (value: string) => void;
  error?:    string;
  hint?:     string;
  min?:      string;
  max?:      string;
  name?:     string;
  disabled?: boolean;
}) {
  const id = useId();
  const describedBy = [hint ? `${id}-ayuda` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div>
      <DateField
        label={label}
        name={name}
        value={value}
        onChange={onChange}
        min={min}
        max={max}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
      />
      {hint && <p id={`${id}-ayuda`} className="mt-1.5 text-xs text-muted-foreground">{hint}</p>}
      <p id={`${id}-error`} aria-live="polite" className="text-sm text-danger [&:not(:empty)]:mt-1.5">{error}</p>
    </div>
  );
}

const MAX_BANNER_BYTES = 8 * 1024 * 1024;

/** La imagen del banner del torneo: se sube al elegirla y se ve debajo, con «Cambiar» y «Quitar». */
export function TournamentBannerField({
  value, onChange, label = "Imagen del banner", disabled,
}: {
  value?:    string;
  onChange:  (url: string) => void;
  label?:    string;
  disabled?: boolean;
}) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const upload = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      setError("Solo se admiten imágenes (JPG, PNG o WebP).");
      return;
    }
    if (file.size > MAX_BANNER_BYTES) {
      setError("La imagen pesa más de 8 MB: elige una más ligera.");
      return;
    }
    setError(null);
    setUploading(true);
    try {
      const { imageUrl } = await adminService.upload.tournamentImage(file);
      onChange(imageUrl);
    } catch {
      setError("No se ha podido subir la imagen. Vuelve a intentarlo.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div role="group" aria-labelledby={`${id}-etiqueta`}>
      <p id={`${id}-etiqueta`} className="mb-1.5 text-sm font-medium text-foreground">
        {label} <span className="font-normal text-muted-foreground">(opcional)</span>
      </p>
      <div className="space-y-2">
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void upload(file);
            e.target.value = "";
          }}
        />
        {value ? (
          <div className="relative aspect-[1200/630] overflow-hidden rounded-lg border border-border bg-muted">
            <Image src={value} alt="Banner del torneo" fill unoptimized className="object-cover" />
          </div>
        ) : (
          <div className="flex aspect-[1200/630] items-center justify-center rounded-lg border border-dashed border-control bg-surface-muted text-muted-foreground">
            <ImageIcon aria-hidden className="size-6" />
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            iconStart={Upload}
            loading={uploading}
            loadingLabel="Subiendo…"
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
          >
            {value ? "Cambiar imagen" : "Subir imagen"}
          </Button>
          {value && (
            <Button type="button" variant="ghost" disabled={disabled || uploading} onClick={() => onChange("")}>
              Quitar imagen
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">JPG, PNG o WebP · máx. 8 MB · 1200×630 recomendado</p>
        <p role="alert" className="flex items-start gap-1.5 text-sm text-danger [&:not(:empty)]:mt-1">{error}</p>
      </div>
    </div>
  );
}
