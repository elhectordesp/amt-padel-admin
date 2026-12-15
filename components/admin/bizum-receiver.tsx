"use client";

import type { ClubPartner } from "@/lib/services/accounts";

/**
 * A qué móvil llegó un Bizum: el de un socio activo del club o «Club». El
 * valor es el id del socio, `null` para «Club» y `undefined` mientras no se ha
 * elegido (el cobro no se deja guardar así).
 */
export type BizumReceiver = string | null | undefined;

const CHOICE =
  "min-h-11 px-4 rounded-md border text-sm font-medium transition-colors disabled:opacity-50";

export function BizumReceiverPicker({
  partners, value, onChange, disabled, who,
}: {
  /** Solo los socios activos. */
  partners: ClubPartner[];
  value:    BizumReceiver;
  onChange: (receiver: string | null) => void;
  disabled?: boolean;
  /** De quién es el Bizum, cuando un mismo cobro lleva más de uno (los dos jugadores de una pareja). */
  who?: string;
}) {
  const options: { id: string | null; name: string }[] = [
    { id: null, name: "Club" },
    ...partners.map((p) => ({ id: p.id, name: p.name })),
  ];
  return (
    <div role="group" aria-label={who ? `Móvil al que llegó el Bizum de ${who}` : "Móvil al que llegó el Bizum"}>
      <span className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1.5">
        {who ? `¿A qué móvil llegó el Bizum de ${who}?` : "¿A qué móvil llegó el Bizum?"}
      </span>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o.id ?? "club"}
            type="button"
            aria-pressed={value === o.id}
            disabled={disabled}
            onClick={() => onChange(o.id)}
            className={`${CHOICE} ${
              value === o.id
                ? "bg-[rgba(212,175,55,0.15)] text-[#D4AF37] border-[rgba(212,175,55,0.4)]"
                : "bg-secondary text-muted-foreground border-border hover:border-[rgba(212,175,55,0.3)] hover:text-foreground"
            }`}
          >
            {o.name}
          </button>
        ))}
      </div>
    </div>
  );
}
