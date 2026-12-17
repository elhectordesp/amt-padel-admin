"use client";

import { useId, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CircleAlert } from "lucide-react";
import { CustomerNoContactNotice } from "@/components/admin/customer-no-contact-notice";
import { PersonPicker, type PersonPickerValue } from "@/components/admin/person-picker";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { Input, PhoneInput } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { ApiError } from "@/lib/api";
import { CUSTOMER_SEARCH_LIMIT } from "@/lib/customer-search";
import { findCustomersWithSameName, findDuplicateCustomers } from "@/lib/customer-duplicates";
import type { PersonOption } from "@/lib/person";
import { adminService } from "@/lib/services/admin";
import {
  clubCustomersQK,
  clubCustomersService,
  type ClubCustomer,
  type CreateClubCustomerPayload,
} from "@/lib/services/club-customers";
import { toast } from "@/lib/toast";
import { ADULT_AGE, GUARDIAN_CONSENT_AGE, ageOn } from "@/lib/utils/customer-age";
import { localDayKey } from "@/lib/utils/date-keys";
import type { Player } from "@/types";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Mode = "no-app" | "app";

const MODES = [
  { value: "no-app", label: "Sin app" },
  { value: "app", label: "Tiene la app" },
] as const;

/** Una cuenta de jugador como opción del selector: la búsqueda de jugadores de AMT, sin alta. */
interface PlayerOption extends PersonOption {
  kind: "player";
  hasApp: true;
}

function playerOption(p: Player): PlayerOption {
  return { id: p.id, kind: "player", name: p.name, phone: p.phone, email: p.email, hasApp: true };
}

const searchPlayers = async (q: string): Promise<PlayerOption[]> =>
  (await adminService.players.search(q)).slice(0, CUSTOMER_SEARCH_LIMIT).map(playerOption);

/** El campo al que pertenece el error, o `form`: lo que no es de un campo (el servidor). */
type ErrorField = "account" | "name" | "email" | "birthDate" | "guardianName" | "guardianEmail" | "form";

function InlineError({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="flex items-start gap-1.5 text-sm text-danger">
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/**
 * «Nuevo cliente»: quien no tiene la app (solo el nombre es obligatorio; el
 * teléfono y el email, para poder escribirle) o, si ya juega en AMT, se busca
 * su cuenta y el contacto se lee de ella. Con una fecha de nacimiento de menor
 * aparecen los datos de su padre, madre o tutor y, si ya ha consentido, se deja
 * constancia al darlo de alta. Antes de crear, avisa de quién del club se
 * parece (el back no lo comprueba para los clientes sin cuenta).
 */
export function CustomerCreateDialog({
  clubId,
  onClose,
  onDone,
}: {
  clubId: string;
  onClose: () => void;
  onDone: (customer: ClubCustomer) => void;
}) {
  const qc = useQueryClient();
  const formId = useId();
  const [mode, setMode] = useState<Mode>("no-app");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [guardianName, setGuardianName] = useState("");
  const [guardianPhone, setGuardianPhone] = useState("");
  const [guardianEmail, setGuardianEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [person, setPerson] = useState<PersonPickerValue<PlayerOption>>(null);
  const [error, setError] = useState<{ field: ErrorField; message: string } | null>(null);
  // El back no enlaza una cuenta sin trato previo con el club (409): se propone el alta sin cuenta
  const [noRelation, setNoRelation] = useState(false);
  // Clientes del club con el mismo teléfono o email (o, sin ninguno de los dos, el mismo nombre): se avisa antes de duplicar
  const [duplicates, setDuplicates] = useState<ClubCustomer[]>([]);
  const [duplicatesByName, setDuplicatesByName] = useState(false);
  const [checking, setChecking] = useState(false);
  // Un doble toque en «Añadir cliente» no lanza dos comprobaciones ni dos altas: el candado es síncrono
  const submittingRef = useRef(false);

  const withAccount = mode === "app";
  const picked = person?.kind === "player" ? person : null;
  // Solo un aviso para el formulario: el servidor cuenta la edad con la zona del club
  const today = localDayKey(new Date());
  const age = birthDate ? ageOn(birthDate, today) : null;
  const isMinor = age !== null && age >= 0 && age < ADULT_AGE;
  // Solo el nombre es obligatorio: sin ningún contacto (ni suyo ni del tutor) se avisa, no se bloquea
  const hasGuardianContact = isMinor && (!!guardianPhone.trim() || !!guardianEmail.trim());
  const noContact = !!name.trim() && !phone.trim() && !email.trim() && !hasGuardianContact;
  // Cambiar de modo, sin escribir nada, no es un cambio que perder
  const dirty = !!(name || phone || email || birthDate || guardianName || guardianPhone || guardianEmail || consent || person);

  const errorOf = (field: ErrorField) => (error?.field === field ? error.message : undefined);

  const create = useMutation({
    mutationFn: async () => {
      const payload: CreateClubCustomerPayload = withAccount
        ? { userId: picked!.id }
        : { name: name.trim(), phone: phone.trim() || undefined, email: email.trim() || undefined };
      if (birthDate) payload.birthDate = birthDate;
      if (isMinor) {
        if (guardianName.trim()) payload.guardianName = guardianName.trim();
        if (guardianPhone.trim()) payload.guardianPhone = guardianPhone.trim();
        if (guardianEmail.trim()) payload.guardianEmail = guardianEmail.trim();
      }
      const customer = await clubCustomersService.create(clubId, payload);
      if (!(isMinor && consent)) return customer;
      try {
        return await clubCustomersService.markGuardianConsent(clubId, customer.id);
      } catch (e) {
        // El cliente ya está creado: se avisa y se sigue; el consentimiento se apunta desde su ficha
        toast.error(`Cliente añadido, pero no se pudo apuntar el consentimiento (${(e as Error).message}). Hazlo desde su ficha.`);
        return customer;
      }
    },
    onSuccess: (customer) => {
      void qc.invalidateQueries({ queryKey: clubCustomersQK.all(clubId) });
      toast.success("Cliente añadido");
      onDone(customer);
    },
    onError: (e: Error) => {
      setNoRelation(e instanceof ApiError && e.code === "CLUB_CUSTOMER_NO_RELATION");
      setError({ field: "form", message: e.message });
    },
    onSettled: () => {
      submittingRef.current = false;
    },
  });

  const fail = (field: ErrorField, message: string) => setError({ field, message });

  const submit = () => {
    if (submittingRef.current) return;
    setError(null);
    setNoRelation(false);
    // Con el aviso a la vista, «Crear de todos modos» es el botón de enviar
    const confirmedDuplicate = duplicates.length > 0;
    if (withAccount) {
      if (!picked) return fail("account", "Elige a la persona de la lista");
    } else {
      if (!name.trim()) return fail("name", "Escribe el nombre");
      if (email.trim() && !EMAIL.test(email.trim())) return fail("email", "El email no es válido");
    }
    if (birthDate && age !== null && age < 0) return fail("birthDate", "La fecha de nacimiento no puede ser futura");
    if (isMinor) {
      if (guardianEmail.trim() && !EMAIL.test(guardianEmail.trim())) return fail("guardianEmail", "El email del tutor no es válido");
      if (consent && !guardianName.trim()) {
        return fail("guardianName", "Escribe el nombre del tutor que ha dado su consentimiento");
      }
    }
    submittingRef.current = true;
    if (withAccount || confirmedDuplicate) {
      create.mutate();
      return;
    }
    // Sin teléfono ni email solo queda el nombre para saber si ya está
    const byName = !phone.trim() && !email.trim();
    setChecking(true);
    (byName ? findCustomersWithSameName(clubId, name) : findDuplicateCustomers(clubId, phone, email))
      .then((dups) => {
        if (dups.length === 0) return create.mutate();
        setDuplicatesByName(byName);
        setDuplicates(dups);
        submittingRef.current = false;
      })
      // Si la comprobación falla, no se bloquea el alta: el aviso es una ayuda
      .catch(() => create.mutate())
      .finally(() => setChecking(false));
  };

  const busy = create.isPending || checking;

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Nuevo cliente"
      size="md"
      busy={busy}
      dirty={dirty}
      footer={
        <ModalFooter
          secondary={
            <Button variant="secondary" size="md" onClick={onClose} disabled={busy}>
              Cancelar
            </Button>
          }
          primary={
            <Button type="submit" form={`${formId}-form`} size="md" loading={busy}>
              {duplicates.length > 0 ? "Crear de todos modos" : "Añadir cliente"}
            </Button>
          }
        />
      }
    >
      <form
        id={`${formId}-form`}
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <ChoiceCards label="App de AMT" value={mode} onValueChange={setMode} options={MODES} size="sm" />

        {withAccount ? (
          <div className="space-y-1.5">
            <PersonPicker<PlayerOption>
              label="Jugador"
              required
              value={person}
              onChange={(next) => {
                setPerson(next);
                setError(null);
              }}
              search={searchPlayers}
              quickCreate={false}
              placeholder="Nombre o email"
            />
            {errorOf("account") && <InlineError>{errorOf("account")}</InlineError>}
          </div>
        ) : (
          <>
            <Field label="Nombre" error={errorOf("name")}>
              <Input
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  // El aviso por nombre deja de valer al cambiarlo; el de teléfono o email, no
                  if (duplicatesByName) setDuplicates([]);
                }}
                maxLength={120}
                autoComplete="off"
                autoCapitalize="words"
              />
            </Field>
            <Field label="Teléfono" optional>
              <PhoneInput
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setDuplicates([]);
                }}
                maxLength={30}
                autoComplete="off"
              />
            </Field>
            <Field label="Email" optional error={errorOf("email")}>
              <Input
                type="email"
                inputMode="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setDuplicates([]);
                }}
                maxLength={254}
                autoComplete="off"
              />
            </Field>
            {noContact && <CustomerNoContactNotice />}
          </>
        )}

        <div className="space-y-1.5">
          <DateField label="Fecha de nacimiento (opcional)" value={birthDate} onChange={setBirthDate} max={today} />
          {errorOf("birthDate") && <InlineError>{errorOf("birthDate")}</InlineError>}
        </div>

        {isMinor && (
          <fieldset className="space-y-3 rounded-lg border border-border p-3">
            <legend className="px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              Tutor · tiene {age} {age === 1 ? "año" : "años"}
            </legend>
            <Field label="Nombre del padre, madre o tutor" error={errorOf("guardianName")}>
              <Input value={guardianName} onChange={(e) => setGuardianName(e.target.value)} maxLength={120} autoComplete="off" />
            </Field>
            <Field label="Teléfono del tutor" optional>
              <PhoneInput value={guardianPhone} onChange={(e) => setGuardianPhone(e.target.value)} maxLength={30} autoComplete="off" />
            </Field>
            <Field label="Email del tutor" optional error={errorOf("guardianEmail")}>
              <Input
                type="email"
                inputMode="email"
                value={guardianEmail}
                onChange={(e) => setGuardianEmail(e.target.value)}
                maxLength={254}
                autoComplete="off"
              />
            </Field>
            <Checkbox
              label={
                <>
                  El tutor ha dado su consentimiento
                  {age !== null && age < GUARDIAN_CONSENT_AGE && (
                    <span className="block text-xs text-muted-foreground">
                      Es obligatorio por debajo de {GUARDIAN_CONSENT_AGE} años: sin él, el club no le enviará mensajes.
                    </span>
                  )}
                </>
              }
              checked={consent}
              onCheckedChange={setConsent}
            />
          </fieldset>
        )}

        {duplicates.length > 0 && (
          <Banner
            tone="warning"
            blocking
            title={duplicatesByName ? "Ya hay un cliente con ese nombre:" : "Ya hay un cliente con ese teléfono o email:"}
          >
            <ul className="mt-1 space-y-1.5">
              {duplicates.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {d.name ?? "Sin nombre"}
                    {d.phone ? ` · ${d.phone}` : ""}
                    {d.email ? ` · ${d.email}` : ""}
                    {d.archivedAt ? " · De baja" : ""}
                  </span>
                  <Button type="button" variant="secondary" size="sm" onClick={() => onDone(d)}>
                    Abrir ficha
                  </Button>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-muted-foreground">Si es otra persona, puedes crearlo igualmente.</p>
          </Banner>
        )}

        {errorOf("form") && (
          <Banner
            tone="danger"
            action={
              noRelation ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setMode("no-app");
                    setPerson(null);
                    setError(null);
                    setNoRelation(false);
                  }}
                >
                  Darlo de alta sin cuenta
                </Button>
              ) : undefined
            }
          >
            {errorOf("form")}
          </Banner>
        )}
      </form>
    </Modal>
  );
}
