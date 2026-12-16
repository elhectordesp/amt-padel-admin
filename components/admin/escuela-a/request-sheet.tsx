"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { schoolErrorText } from "@/components/admin/escuela-a/school-errors";
import { PersonPicker, type PersonPickerValue } from "@/components/admin/person-picker";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, PhoneInput, Textarea } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { searchClubCustomers, type CustomerOption } from "@/lib/customer-search";
import { invalidateSchool, schoolQK, schoolService } from "@/lib/services/school";
import { schoolRecoveryService } from "@/lib/services/school-recovery";
import { toast } from "@/lib/toast";
import { sessionLabel } from "@/lib/utils/school";
import { REQUEST_KIND_LABEL, SCHOOL_REQUEST_MESSAGE_MAX } from "@/lib/utils/school-recovery";
import type { CreateSchoolRequestPayload, SchoolRequestKind } from "@/types/school-recovery";

const KINDS: SchoolRequestKind[] = ["JOIN_GROUP", "ABSENCE", "PRIVATE_CLASS", "OTHER"];

const HINT: Record<SchoolRequestKind, string> = {
  JOIN_GROUP: "Alguien quiere apuntarse a un grupo. Al aceptarla, recepción lo da de alta en el grupo.",
  ABSENCE: "Un alumno avisa de que falta a una clase. Al aceptarla, se avisa su ausencia con la hora en que la apuntas.",
  PRIVATE_CLASS: "Alguien pide una clase particular. Recepción la gestiona y la marca como aceptada.",
  OTHER: "Cualquier otra cosa que recepción deba saber o decidir.",
};

/**
 * Nueva solicitud para la bandeja de la escuela en A (R4 E1): lo que un alumno le
 * dice al entrenador (o a recepción) y que recepción decide. Un entrenador solo
 * puede elegir sus grupos y sus clases, y a quien no es cliente del club lo apunta
 * con nombre y teléfono; quien gestiona la escuela también puede buscar al alumno
 * entre los clientes del club (`PersonPicker`).
 *
 * **Montarla es abrirla.**
 */
export function RequestSheet({
  clubId,
  canPickCustomer,
  timeZone,
  onClose,
}: {
  clubId: string;
  /** Si puede buscar clientes del club (quien gestiona la escuela, no el entrenador). */
  canPickCustomer: boolean;
  timeZone: string;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [now] = useState(() => new Date());
  const [kind, setKind] = useState<SchoolRequestKind>("JOIN_GROUP");
  const [groupId, setGroupId] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [studentId, setStudentId] = useState("");
  const [person, setPerson] = useState<PersonPickerValue<CustomerOption>>(null);
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [message, setMessage] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const needsGroup = kind === "JOIN_GROUP" || kind === "ABSENCE";
  const needsPerson = kind === "JOIN_GROUP" || kind === "PRIVATE_CLASS";
  const customer = person?.kind === "customer" ? person : null;

  const groups = useQuery({
    queryKey: schoolQK.groups(clubId, false),
    queryFn: () => schoolService.groups.list(clubId, false),
    enabled: needsGroup,
  });
  const group = useQuery({
    queryKey: schoolQK.group(clubId, groupId),
    queryFn: () => schoolService.groups.get(clubId, groupId),
    enabled: kind === "ABSENCE" && !!groupId,
  });

  const upcoming = (group.data?.sessions ?? []).filter((s) => s.status === "SCHEDULED" && new Date(s.startsAt) > now);
  const students = (group.data?.members ?? []).filter((m) => m.leftAt === null);

  const create = useMutation({
    mutationFn: () => {
      const text = message.trim();
      const payload: CreateSchoolRequestPayload = { kind, message: text || null };
      if (needsGroup && !groupId) throw new Error("Elige el grupo");
      if (kind === "JOIN_GROUP") payload.groupId = groupId;
      if (kind === "ABSENCE") {
        if (!sessionId) throw new Error("Elige la clase a la que falta");
        if (!studentId) throw new Error("Elige el alumno que falta");
        payload.groupId = groupId;
        payload.sessionId = sessionId;
        payload.clubCustomerId = studentId;
      }
      if (needsPerson) {
        const name = contactName.trim();
        if (customer) payload.clubCustomerId = customer.id;
        else if (name) {
          payload.contactName = name;
          payload.contactPhone = contactPhone.trim() || null;
        } else throw new Error("Indica quién es (nombre y teléfono)");
      }
      if (kind === "OTHER" && !text) throw new Error("Escribe de qué se trata");
      return schoolRecoveryService.requests.create(clubId, payload);
    },
    onSuccess: () => {
      invalidateSchool(qc, clubId);
      toast.success("Solicitud apuntada: recepción la verá en la bandeja");
      onClose();
    },
    onError: (err: unknown) => setFormError(schoolErrorText(err)),
  });

  const changeKind = (next: SchoolRequestKind) => {
    setKind(next);
    setGroupId("");
    setSessionId("");
    setStudentId("");
    setFormError(null);
  };

  const dirty = groupId !== "" || customer !== null || contactName !== "" || contactPhone !== "" || message !== "";

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Nueva solicitud"
      description={HINT[kind]}
      variant="panel"
      busy={create.isPending}
      dirty={dirty}
      footer={
        <ModalFooter
          secondary={
            <Button variant="secondary" onClick={onClose} disabled={create.isPending}>
              Cancelar
            </Button>
          }
          primary={
            <Button loading={create.isPending} loadingLabel="Apuntando…" onClick={() => create.mutate()}>
              Apuntar solicitud
            </Button>
          }
        />
      }
    >
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        {formError && <Banner tone="danger">{formError}</Banner>}

        <Field label="Tipo de solicitud">
          <Select
            value={kind}
            onChange={(e) => changeKind(e.target.value as SchoolRequestKind)}
            options={KINDS.map((k) => ({ value: k, label: REQUEST_KIND_LABEL[k] }))}
          />
        </Field>

        {needsGroup && (
          <Field label="Grupo">
            <Select
              value={groupId}
              disabled={groups.isLoading}
              onChange={(e) => {
                setGroupId(e.target.value);
                setSessionId("");
                setStudentId("");
                setFormError(null);
              }}
              options={[
                { value: "", label: groups.isLoading ? "Cargando…" : "Elige un grupo" },
                ...(groups.data ?? []).map((g) => ({ value: g.id, label: g.name })),
              ]}
            />
          </Field>
        )}

        {kind === "ABSENCE" && groupId && (
          <>
            <Field label="Clase">
              <Select
                value={sessionId}
                disabled={group.isLoading}
                onChange={(e) => setSessionId(e.target.value)}
                options={[
                  { value: "", label: group.isLoading ? "Cargando…" : "Elige la clase" },
                  ...upcoming.map((s) => ({ value: s.id, label: sessionLabel(s, timeZone) })),
                ]}
              />
            </Field>
            <Field label="Alumno que falta">
              <Select
                value={studentId}
                disabled={group.isLoading}
                onChange={(e) => setStudentId(e.target.value)}
                options={[
                  { value: "", label: group.isLoading ? "Cargando…" : "Elige al alumno" },
                  ...students.map((m) => ({ value: m.clubCustomerId, label: m.name ?? "Sin nombre" })),
                ]}
              />
            </Field>
          </>
        )}

        {needsPerson && (
          <fieldset className="space-y-3">
            <legend className="mb-1 text-sm font-semibold text-foreground">Quién</legend>
            {canPickCustomer && (
              <PersonPicker<CustomerOption>
                label="Alumno"
                value={person}
                onChange={setPerson}
                search={(q) => searchClubCustomers(clubId, q)}
                quickCreate={false}
                placeholder="Busca por nombre o teléfono"
              />
            )}
            {!customer && (
              <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-2">
                <Field label="Nombre">
                  <Input type="text" maxLength={80} value={contactName} onChange={(e) => setContactName(e.target.value)} />
                </Field>
                <Field label="Teléfono">
                  <PhoneInput maxLength={30} autoComplete="off" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} />
                </Field>
              </div>
            )}
          </fieldset>
        )}

        <Field label={kind === "OTHER" ? "Qué hay que saber" : "Notas"} optional={kind !== "OTHER"}>
          <Textarea rows={3} maxLength={SCHOOL_REQUEST_MESSAGE_MAX} value={message} onChange={(e) => setMessage(e.target.value)} />
        </Field>
      </form>
    </Modal>
  );
}
