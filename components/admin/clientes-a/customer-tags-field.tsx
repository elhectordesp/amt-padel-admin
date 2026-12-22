"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

/** Hasta cuántas etiquetas y de cuántas letras: lo que acepta el back. */
export const MAX_TAGS = 20;
export const MAX_TAG_LENGTH = 30;

/** Cuántas de las que el club ya usa se sugieren. */
const MAX_SUGGESTIONS = 6;

/**
 * Las etiquetas de un cliente, como un campo más del formulario de su ficha
 * (R2b E8): se escribe y se añade con Intro o coma; al escribir salen las que
 * el club ya usa. No se repiten (sin distinguir mayúsculas). Intro no envía el
 * formulario. Lo que se escribe y no se añade no cuenta: la etiqueta existe al
 * pulsar Intro, y de ahí hasta «Guardar cambios» es un cambio más del formulario.
 */
export function CustomerTagsField({
  tags,
  suggestions,
  onChange,
}: {
  tags: readonly string[];
  /** Etiquetas que ya usa el club, para sugerirlas al escribir. */
  suggestions: readonly string[];
  onChange: (tags: string[]) => void;
}) {
  const [text, setText] = useState("");

  const typed = text.trim().toLowerCase();
  const taken = new Set(tags.map((t) => t.toLowerCase()));
  const options = suggestions
    .filter((s) => !taken.has(s.toLowerCase()) && (typed === "" || s.toLowerCase().includes(typed)))
    .slice(0, MAX_SUGGESTIONS);
  const full = tags.length >= MAX_TAGS;

  const add = (raw: string) => {
    const tag = raw.trim().replace(/\s+/g, " ").slice(0, MAX_TAG_LENGTH);
    setText("");
    if (!tag || taken.has(tag.toLowerCase()) || full) return;
    onChange([...tags, tag]);
  };

  return (
    <div className="space-y-2">
      <Field
        label="Etiquetas"
        optional
        hint={full ? `Máximo ${MAX_TAGS} etiquetas.` : "Escribe una (profe, nivel 3…) y pulsa Intro o coma para añadirla."}
      >
        <Input
          type="text"
          value={text}
          disabled={full}
          maxLength={MAX_TAG_LENGTH}
          autoComplete="off"
          onChange={(e) => {
            const v = e.target.value;
            // La coma cierra la etiqueta, como Intro
            if (v.endsWith(",")) add(v.slice(0, -1));
            else setText(v);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add(text);
            }
          }}
        />
      </Field>

      {tags.length > 0 && (
        <ul aria-label="Etiquetas del cliente" className="flex flex-wrap gap-1.5">
          {tags.map((tag) => (
            <li key={tag}>
              <button
                type="button"
                data-touch="expand"
                aria-label={`Quitar la etiqueta ${tag}`}
                onClick={() => onChange(tags.filter((t) => t !== tag))}
                className="inline-flex h-[26px] items-center gap-1.5 rounded-full bg-muted px-2.5 text-sm font-medium text-muted-foreground pointer-fine:hover:text-foreground"
              >
                {tag}
                <X aria-hidden className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {options.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted-foreground">Ya usadas:</span>
          {options.map((s) => (
            <button
              key={s}
              type="button"
              data-touch="expand"
              onClick={() => add(s)}
              className="h-[26px] rounded-full border border-control px-2.5 text-sm text-muted-foreground pointer-fine:hover:bg-surface-muted pointer-fine:hover:text-foreground"
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
