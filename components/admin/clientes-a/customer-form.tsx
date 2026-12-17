"use client";

import { useId, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CircleAlert } from "lucide-react";
import { CustomerNoContactNotice } from "@/components/admin/customer-no-contact-notice";
import {
  buildPayload,
  changedKeys,
  changesText,
  formValuesOf,
  mergeValues,
  settleEdits,
  validateForm,
  type CustomerFormEdits,
  type CustomerFormErrors,
  type CustomerFormKey,
  type CustomerFormValues,
} from "@/components/admin/clientes-a/customer-form-model";
import { CustomerTagsField } from "@/components/admin/clientes-a/customer-tags-field";
import {
  GuardianConsentRow,
  ReadRow,
  ReadRows,
  Section,
  phoneText,
  type ConsentControl,
} from "@/components/admin/clientes-a/customer-read-only";
import { ActionBar } from "@/components/ui/action-bar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { Input, PhoneInput, Textarea } from "@/components/ui/input";
import { ApiError } from "@/lib/api";
import {
  clubCustomersQK,
  clubCustomersService,
  type ClubCustomerDetail,
  type UpdateClubCustomerPayload,
} from "@/lib/services/club-customers";
import { toast } from "@/lib/toast";
import { useLeaveGuard } from "@/lib/use-leave-guard";
import { ADULT_AGE, GUARDIAN_CONSENT_AGE, ageOn } from "@/lib/utils/customer-age";
import { localDayKey } from "@/lib/utils/date-keys";

const NOTES_MAX = 2000;

/** Lo que el formulario le cuenta a quien lo pinta: sus valores, lo cambiado y cómo guardarlo o descartarlo. */
export interface CustomerFormState {
  /** El `id` del `<form>`: «Guardar cambios» está en el pie, fuera de él. */
  formId: string;
  values: CustomerFormValues;
  set: <K extends CustomerFormKey>(key: K, value: CustomerFormValues[K]) => void;
  /** Los campos que la persona ha cambiado respecto a lo guardado. */
  changed: readonly CustomerFormKey[];
  dirty: boolean;
  errors: CustomerFormErrors;
  /** Lo que sale en el pie cuando algo falla: el mensaje del back o «Revisa los campos». */
  failure: string | null;
  saving: boolean;
  submit: () => void;
  discard: () => void;
  /** La ventana de «Tienes cambios sin guardar»: hay que pintarla. */
  leaveGuard: React.ReactElement;
  /** La sección del tutor está a la vista: es menor, o la fecha que se escribe lo dice. */
  guardianVisible: boolean;
  /** Años que tiene (con la fecha que se escribe, si la ha cambiado). */
  age: number | null;
  today: string;
  base: CustomerFormValues;
}

/**
 * El estado del formulario de la ficha de un cliente (R2b E8): un solo
 * formulario y un solo PATCH con lo cambiado. Guarda lo que la persona toca
 * (`edits`) y lo demás lo lee del cliente, así que una recarga por otro motivo
 * (apuntar el consentimiento, archivar) no pisa lo escrito. Se guarda con
 * «Guardar cambios» (o Intro en un campo), y si el servidor lo rechaza el error
 * sale en el pie sin perder nada. Mientras haya cambios, avisa al salir.
 */
export function useCustomerForm({
  clubId,
  customer,
  editable,
}: {
  clubId: string;
  customer: ClubCustomerDetail;
  /** Quien escribe clientes y el cliente no está anonimizado; si no, nada cuenta como cambio. */
  editable: boolean;
}): CustomerFormState {
  const qc = useQueryClient();
  const formId = useId();
  const [edits, setEdits] = useState<CustomerFormEdits>({});
  const [errors, setErrors] = useState<CustomerFormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  // Un doble toque en «Guardar cambios» no manda dos peticiones: el candado es síncrono
  const submittingRef = useRef(false);

  const base = formValuesOf(customer);
  const values = mergeValues(base, edits);
  // Solo un aviso para el formulario: el servidor cuenta la edad con la zona del club
  const today = localDayKey(new Date());
  const birthChanged = values.birthDate.trim() !== base.birthDate.trim();
  const typedAge = values.birthDate ? ageOn(values.birthDate, today) : null;
  const guardianVisible = birthChanged
    ? typedAge !== null && typedAge >= 0 && typedAge < ADULT_AGE
    : customer.isMinor === true;
  const age = birthChanged ? typedAge : (customer.age ?? null);

  const changed = editable ? changedKeys(base, values, { contactEditable: !customer.hasAccount, guardianVisible }) : [];
  const dirty = changed.length > 0;
  const leaveGuard = useLeaveGuard(
    dirty,
    `Si sales ahora, los cambios de ${customer.name ?? "este cliente"} que no hayas guardado se perderán.`,
  );

  const save = useMutation({
    mutationFn: (sent: { payload: UpdateClubCustomerPayload; values: CustomerFormValues; keys: readonly CustomerFormKey[] }) =>
      clubCustomersService.update(clubId, customer.id, sent.payload),
    onSuccess: (updated, sent) => {
      // La ficha ya enseña lo guardado sin esperar a la recarga: se une a lo que trae el detalle (reservas, torneos)
      qc.setQueryData<ClubCustomerDetail>(clubCustomersQK.detail(clubId, customer.id), (old) =>
        old ? { ...old, ...updated } : old,
      );
      setEdits((current) => settleEdits(current, sent.values, sent.keys));
      setErrors({});
      setServerError(null);
      toast.success("Cambios guardados");
      void qc.invalidateQueries({ queryKey: clubCustomersQK.all(clubId) });
    },
    onError: (err: Error) => {
      setServerError(err.message);
      // Si ha cambiado por fuera (se anonimizó en otro aparato), se recarga para pintar lo que hay
      if (err instanceof ApiError && err.status === 409) void qc.invalidateQueries({ queryKey: clubCustomersQK.all(clubId) });
    },
    onSettled: () => {
      submittingRef.current = false;
    },
  });

  const set: CustomerFormState["set"] = (key, value) => {
    setEdits((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
    setServerError(null);
  };

  const submit = () => {
    if (submittingRef.current || !dirty) return;
    const found = validateForm(values, changed, today);
    setErrors(found);
    setServerError(null);
    if (Object.values(found).some(Boolean)) return;
    submittingRef.current = true;
    save.mutate({ payload: buildPayload(values, changed), values, keys: changed });
  };

  const discard = () => {
    setEdits({});
    setErrors({});
    setServerError(null);
  };

  const hasErrors = Object.values(errors).some(Boolean);
  return {
    formId,
    values,
    set,
    changed,
    dirty,
    errors,
    failure: serverError ?? (hasErrors ? "Revisa los campos marcados." : null),
    saving: save.isPending,
    submit,
    discard,
    leaveGuard,
    guardianVisible,
    age,
    today,
    base,
  };
}

/** Un error de un campo que no es un `Field` (la fecha lo es de otra pieza): como el de `Field`. */
function FieldError({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="flex items-start gap-1.5 text-sm text-danger">
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/**
 * Las tarjetas del formulario de la ficha: contacto, socio, nacimiento, tutor
 * (si es menor), etiquetas y notas. Un solo `<form>`: su botón de guardar es el
 * del pie (`CustomerFormBar`). Con cuenta de AMT, el contacto es el de su cuenta
 * y solo se lee. El consentimiento del tutor no es de este formulario: se
 * apunta o se quita al momento (`consent`).
 */
export function CustomerForm({
  form,
  customer: c,
  timeZone,
  suggestions,
  consent,
}: {
  form: CustomerFormState;
  customer: ClubCustomerDetail;
  timeZone: string;
  /** Etiquetas que ya usa el club. */
  suggestions: readonly string[];
  consent: ConsentControl;
}) {
  const { values, errors, set } = form;
  const joining = values.isMember && !form.base.isMember;

  return (
    <form
      id={form.formId}
      noValidate
      className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start"
      onSubmit={(e) => {
        e.preventDefault();
        form.submit();
      }}
    >
      <Section title="Contacto">
        {c.hasAccount ? (
          <>
            <ReadRows>
              <ReadRow label="Nombre" value={c.name} />
              <ReadRow label="Teléfono" value={phoneText(c.phone)} />
              <ReadRow label="Email" value={c.email} />
            </ReadRows>
            <p className="text-xs text-muted-foreground">
              Es el contacto de su cuenta de AMT. Si lo cambia en su perfil, aquí se actualiza solo.
            </p>
          </>
        ) : (
          <>
            <Field label="Nombre" error={errors.name}>
              <Input
                value={values.name}
                onChange={(e) => set("name", e.target.value)}
                maxLength={120}
                autoComplete="off"
                autoCapitalize="words"
              />
            </Field>
            <Field label="Teléfono" optional>
              <PhoneInput value={values.phone} onChange={(e) => set("phone", e.target.value)} maxLength={30} autoComplete="off" />
            </Field>
            <Field label="Email" optional error={errors.email}>
              <Input
                type="email"
                inputMode="email"
                value={values.email}
                onChange={(e) => set("email", e.target.value)}
                maxLength={254}
                autoComplete="off"
              />
            </Field>
            {!values.phone.trim() && !values.email.trim() && <CustomerNoContactNotice />}
          </>
        )}
      </Section>

      <Section title="Socio del club">
        <Checkbox label="Es socio" checked={values.isMember} onCheckedChange={(next) => set("isMember", next)} />
        {values.isMember && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Número de socio" optional>
              <Input value={values.memberNumber} onChange={(e) => set("memberNumber", e.target.value)} maxLength={30} autoComplete="off" />
            </Field>
            <div className="space-y-1.5">
              <DateField label="Fecha de alta" value={values.memberSince} onChange={(next) => set("memberSince", next)} />
              {errors.memberSince && <FieldError>{errors.memberSince}</FieldError>}
            </div>
          </div>
        )}
        {joining && (
          <p className="text-xs text-muted-foreground">
            Si lo marcas socio ahora y no pones fecha de alta, se apunta la de hoy. A quien ya era socio no se le inventa una.
          </p>
        )}
      </Section>

      <Section title="Nacimiento">
        <div className="space-y-1.5">
          <DateField
            label="Fecha de nacimiento"
            value={values.birthDate}
            onChange={(next) => set("birthDate", next)}
            max={form.today}
          />
          {errors.birthDate && <FieldError>{errors.birthDate}</FieldError>}
        </div>
        {form.guardianVisible && typeof form.age === "number" && form.age >= 0 && (
          <p className="text-xs text-muted-foreground">
            Menor de edad: tiene {form.age} {form.age === 1 ? "año" : "años"}.
          </p>
        )}
      </Section>

      {form.guardianVisible && (
        <Section title="Tutor">
          <Field label="Nombre del padre, madre o tutor">
            <Input
              value={values.guardianName}
              onChange={(e) => set("guardianName", e.target.value)}
              maxLength={120}
              autoComplete="off"
            />
          </Field>
          <Field label="Teléfono del tutor" optional>
            <PhoneInput
              value={values.guardianPhone}
              onChange={(e) => set("guardianPhone", e.target.value)}
              maxLength={30}
              autoComplete="off"
            />
          </Field>
          <Field label="Email del tutor" optional error={errors.guardianEmail}>
            <Input
              type="email"
              inputMode="email"
              value={values.guardianEmail}
              onChange={(e) => set("guardianEmail", e.target.value)}
              maxLength={254}
              autoComplete="off"
            />
          </Field>
          <p className="text-xs text-muted-foreground">
            Si es menor de {GUARDIAN_CONSENT_AGE} años, los mensajes del club le llegan a este email. Si cambias el nombre o el email
            del tutor, o quitas su nombre, hay que volver a apuntar su consentimiento.
          </p>
          {c.isMinor && <GuardianConsentRow customer={c} timeZone={timeZone} consent={consent} />}
        </Section>
      )}

      <Section title="Etiquetas">
        <CustomerTagsField tags={values.tags} suggestions={suggestions} onChange={(next) => set("tags", next)} />
      </Section>

      <Section title="Notas privadas del club">
        <Field label="Notas" optional>
          <Textarea
            value={values.notes}
            onChange={(e) => set("notes", e.target.value)}
            maxLength={NOTES_MAX}
            rows={5}
            placeholder="Lo que quieras recordar de esta persona. Solo lo ve tu club."
          />
        </Field>
      </Section>
    </form>
  );
}

/**
 * El pie fijo del formulario: «N cambios sin guardar», «Descartar» y «Guardar
 * cambios». Va como último hijo del contenido de la ficha, para que se pegue
 * abajo mientras se desplaza. Si algo falla, el error ocupa el sitio del recuento.
 */
export function CustomerFormBar({ form }: { form: CustomerFormState }) {
  return (
    <ActionBar
      visible={form.dirty}
      status={
        form.failure ? (
          <span className="flex items-start gap-1.5 text-danger">
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span>{form.failure}</span>
          </span>
        ) : (
          changesText(form.changed.length)
        )
      }
      secondary={
        <Button variant="secondary" size="md" disabled={form.saving} onClick={form.discard}>
          Descartar
        </Button>
      }
      primary={
        <Button type="submit" form={form.formId} size="lg" loading={form.saving} loadingLabel="Guardando…">
          Guardar cambios
        </Button>
      }
    />
  );
}
