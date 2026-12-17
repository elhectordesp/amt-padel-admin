"use client";

import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StatusChip } from "@/components/ui/status-chip";
import { formatPhone } from "@/lib/format";
import type { ClubCustomer } from "@/lib/services/club-customers";
import { GUARDIAN_CONSENT_AGE } from "@/lib/utils/customer-age";
import { formatDayKey, formatInTimeZone } from "@/lib/utils/time-zone";

const DAY: Intl.DateTimeFormatOptions = { day: "numeric", month: "numeric", year: "numeric" };

/** Una tarjeta de la ficha: su título (un `h2`, como las secciones de bonos y deudas) y lo suyo dentro. */
export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <Card className="space-y-3">
        <h2 id={id} className="text-base font-semibold">
          {title}
        </h2>
        {children}
      </Card>
    </section>
  );
}

/** Un dato que solo se lee: su nombre a la izquierda y su valor a la derecha («—» si no hay). */
export function ReadRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-sm">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right break-words">{value || "—"}</dd>
    </div>
  );
}

/** Los datos del cliente con su nombre y su valor, para quien no los edita. */
export function ReadRows({ children }: { children: React.ReactNode }) {
  return <dl className="space-y-1.5">{children}</dl>;
}

export interface ConsentControl {
  /** Apuntando o quitando ahora mismo. */
  pending: boolean;
  /** `true` lo apunta (con la fecha de hoy); `false` lo quita. */
  set: (give: boolean) => void;
}

/**
 * El consentimiento del tutor de un menor: cuándo se dio (o que falta), y los
 * botones para apuntarlo o quitarlo si quien mira escribe clientes. Es de acción
 * inmediata, fuera del formulario: lo guarda el club con su fecha y quién lo hizo
 * va al historial. Apuntarlo necesita el nombre del tutor ya guardado.
 */
export function GuardianConsentRow({
  customer: c,
  timeZone,
  consent,
}: {
  customer: ClubCustomer;
  timeZone: string;
  /** Sin él (quien solo lee), solo se dice el estado. */
  consent?: ConsentControl;
}) {
  const date = c.guardianConsentAt ? formatInTimeZone(c.guardianConsentAt, timeZone, DAY) : null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-sm">
      {c.guardianConsentAt ? (
        <span>Consentimiento del tutor: dado el {date}</span>
      ) : (
        <span className="text-muted-foreground">
          Consentimiento del tutor: sin apuntar
          {!c.guardianConsentRequired && ` (no es obligatorio desde los ${GUARDIAN_CONSENT_AGE} años)`}
        </span>
      )}
      {consent && c.guardianConsentAt && (
        <Button variant="secondary" size="sm" disabled={consent.pending} onClick={() => consent.set(false)}>
          Quitar consentimiento
        </Button>
      )}
      {consent && !c.guardianConsentAt && !c.guardianConsentRequired && (
        <Button variant="secondary" size="sm" disabled={consent.pending || !c.guardianName} onClick={() => consent.set(true)}>
          Marcar consentimiento
        </Button>
      )}
    </div>
  );
}

/** El teléfono tal como se lee en el resto del panel; sin él, nada. */
export const phoneText = (phone: string | null | undefined) => (phone ? formatPhone(phone) : null);

/** Las etiquetas de un cliente, solo para leerlas. */
export function TagChips({ tags }: { tags: readonly string[] }) {
  if (tags.length === 0) return <p className="text-sm text-muted-foreground">Sin etiquetas</p>;
  return (
    <ul aria-label="Etiquetas del cliente" className="flex flex-wrap gap-1.5">
      {tags.map((tag) => (
        <li key={tag}>
          <StatusChip tone="neutral">{tag}</StatusChip>
        </li>
      ))}
    </ul>
  );
}

/**
 * La ficha de un cliente sin formulario: para quien solo lee los clientes
 * (Torneos) y para un cliente anonimizado, que ya no se edita (el back responde
 * 409). Contacto, socio, nacimiento, tutor (si es menor), etiquetas y notas.
 */
export function CustomerReadOnly({
  customer: c,
  timeZone,
}: {
  customer: ClubCustomer;
  timeZone: string;
}) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Section title="Contacto">
        <ReadRows>
          <ReadRow label="Nombre" value={c.name} />
          <ReadRow label="Teléfono" value={phoneText(c.phone)} />
          <ReadRow label="Email" value={c.email} />
        </ReadRows>
        {c.hasAccount && (
          <p className="text-xs text-muted-foreground">
            Es el contacto de su cuenta de AMT. Si lo cambia en su perfil, aquí se actualiza solo.
          </p>
        )}
      </Section>

      <Section title="Socio del club">
        <ReadRows>
          <ReadRow label="Socio" value={c.isMember ? "Sí" : "No"} />
          {c.isMember && <ReadRow label="Número de socio" value={c.memberNumber} />}
          {c.isMember && <ReadRow label="Fecha de alta" value={c.memberSince ? formatDayKey(c.memberSince, DAY) : null} />}
        </ReadRows>
      </Section>

      <Section title="Nacimiento">
        <ReadRows>
          <ReadRow label="Fecha de nacimiento" value={c.birthDate ? formatDayKey(c.birthDate, DAY) : null} />
        </ReadRows>
        {c.isMinor && typeof c.age === "number" && (
          <p className="text-xs text-muted-foreground">
            Menor de edad: tiene {c.age} {c.age === 1 ? "año" : "años"}.
          </p>
        )}
      </Section>

      {c.isMinor && (
        <Section title="Tutor">
          <ReadRows>
            <ReadRow label="Nombre" value={c.guardianName ?? null} />
            <ReadRow label="Teléfono" value={phoneText(c.guardianPhone)} />
            <ReadRow label="Email" value={c.guardianEmail ?? null} />
          </ReadRows>
          <GuardianConsentRow customer={c} timeZone={timeZone} />
        </Section>
      )}

      <Section title="Etiquetas">
        <TagChips tags={c.tags} />
      </Section>

      <Section title="Notas privadas del club">
        {c.notes ? (
          <p className="text-sm whitespace-pre-wrap">{c.notes}</p>
        ) : (
          <p className="text-sm text-muted-foreground">Sin notas.</p>
        )}
      </Section>
    </div>
  );
}
