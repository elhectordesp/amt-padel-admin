"use client";

import { useQuery } from "@tanstack/react-query";
import { CircleAlert } from "lucide-react";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { accountsQK, accountsService } from "@/lib/services/accounts";
import type { LedgerPayment } from "@/lib/services/ledger";
import { PAYMENT_LABEL } from "@/lib/utils/ledger";

/** Cómo se pagó o se cobró un apunte: las opciones en una fila, con su nombre de siempre. */
export function PaymentChoice({
  label,
  value,
  onChange,
  payments,
  hint,
}: {
  label: string;
  value: LedgerPayment;
  onChange: (payment: LedgerPayment) => void;
  payments: readonly LedgerPayment[];
  hint?: React.ReactNode;
}) {
  return (
    <ChoiceCards<LedgerPayment>
      label={label}
      hint={hint}
      size="sm"
      value={value}
      onValueChange={onChange}
      options={payments.map((p) => ({ value: p, label: PAYMENT_LABEL[p] }))}
    />
  );
}

/**
 * El socio que pone el dinero («De su bolsillo»): los activos y, al editar, el que
 * ya tenía el apunte aunque se haya dado de baja (`keepId`).
 */
export function PartnerField({
  id,
  clubId,
  label,
  value,
  onChange,
  keepId,
  error,
  explainEmpty = false,
}: {
  /** El de la lista, para llevar el foco cuando falta elegir. */
  id?: string;
  clubId: string;
  label: string;
  value: string;
  onChange: (partnerId: string) => void;
  keepId?: string | null;
  error?: React.ReactNode;
  /** Sin socios, dice dónde se dan de alta. */
  explainEmpty?: boolean;
}) {
  const partners = useQuery({
    queryKey: accountsQK.partners(clubId),
    queryFn: () => accountsService.partners.list(clubId),
  });
  const options = (partners.data ?? [])
    .filter((p) => p.active || p.id === keepId)
    .map((p) => ({ value: p.id, label: p.name }));
  const empty = explainEmpty && partners.isSuccess && options.length === 0;
  return (
    <Field id={id} label={label} error={error} hint={empty ? "No hay socios: da de alta uno en Ajustes → Socios del club." : undefined}>
      <Select value={value} onChange={(e) => onChange(e.target.value)} placeholder="Elige un socio" options={options} />
    </Field>
  );
}

/** El error de un campo que no es un `Field` (un `DateField`), con el mismo aspecto. */
export function InlineError({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <p id={id} role="alert" className="mt-1.5 flex items-start gap-1.5 text-sm text-danger">
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}
