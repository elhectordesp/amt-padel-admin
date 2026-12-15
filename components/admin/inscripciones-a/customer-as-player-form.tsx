"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { GENDER_LABEL } from "@/lib/constants";
import {
  createPlayerFromCustomer, customerNameParts, customerPlayerError, type CreatedPlayerOption,
} from "@/lib/enroll-player";
import { clubCustomersQK, type ClubCustomer } from "@/lib/services/club-customers";
import type { Gender } from "@/types";

const GENDER_OPTIONS = (Object.keys(GENDER_LABEL) as Gender[]).map((value) => ({ value, label: GENDER_LABEL[value].full }));

/**
 * Un cliente del club sin app, elegido para inscribirlo: antes hay que darlo de
 * alta como jugador, unido a su ficha (con su teléfono y su email, que se
 * vacían de la ficha). El cliente guarda un solo nombre, así que se piden
 * nombre y apellidos (con lo que tiene ya puesto) y el género, que la ficha de
 * cliente no tiene. Un motivo del back (ya tiene cuenta, menor sin el
 * consentimiento del tutor, su email es de otra cuenta…) se dice tal cual.
 */
export function CustomerAsPlayerForm({
  customer,
  onCreated,
}: {
  customer: ClubCustomer;
  /** El jugador ya creado: sustituye al cliente elegido. */
  onCreated: (created: CreatedPlayerOption) => void;
}) {
  const qc = useQueryClient();
  const initial = customerNameParts(customer.name);
  const [firstName, setFirstName] = useState(initial.firstName);
  const [lastName, setLastName] = useState(initial.lastName);
  const [gender, setGender] = useState<Gender | "">("");
  const [error, setError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: () => createPlayerFromCustomer(customer, { firstName, lastName, gender }),
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ["admin", "players"] });
      // El cliente ya no es «sin app»: su ficha ahora cuelga del jugador
      qc.invalidateQueries({ queryKey: clubCustomersQK.all(customer.clubId) });
      onCreated(created);
    },
    onError: (err: Error) => setError(err.message || "No se pudo dar de alta"),
  });

  const submit = () => {
    const problem = customerPlayerError({ firstName, lastName, gender });
    setError(problem);
    if (!problem) create.mutate();
  };

  return (
    <div data-slot="customer-as-player" className="space-y-3 rounded-lg border border-control bg-surface p-3">
      <Banner tone="info">
        {`${customer.name ?? "Este cliente"} es cliente del club y aún no tiene cuenta. Para inscribirlo se le da de alta como jugador, unido a su ficha.`}
      </Banner>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Nombre">
          <Input value={firstName} onChange={(e) => setFirstName(e.target.value)} maxLength={100} autoComplete="off" />
        </Field>
        <Field label="Apellidos">
          <Input value={lastName} onChange={(e) => setLastName(e.target.value)} maxLength={100} autoComplete="off" />
        </Field>
      </div>
      <Field label="Género">
        <Select placeholder="Elige…" value={gender} onChange={(e) => setGender(e.target.value as Gender)} options={GENDER_OPTIONS} />
      </Field>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex justify-end">
        <Button variant="primary" size="md" loading={create.isPending} loadingLabel="Dando de alta…" onClick={submit}>
          Dar de alta como jugador
        </Button>
      </div>
    </div>
  );
}
