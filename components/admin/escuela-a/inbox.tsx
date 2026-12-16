"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Inbox as InboxIcon, Plus, X } from "lucide-react";
import { ErrorState } from "@/components/admin/error-state";
import { RequestSheet } from "@/components/admin/escuela-a/request-sheet";
import { schoolErrorText } from "@/components/admin/escuela-a/school-errors";
import { PersonPicker, type PersonPickerValue } from "@/components/admin/person-picker";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { PersonName } from "@/components/ui/person-name";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { customerQuickCreate, searchClubCustomers, type CustomerOption } from "@/lib/customer-search";
import { invalidateSchool } from "@/lib/services/school";
import { schoolRecoveryQK, schoolRecoveryService } from "@/lib/services/school-recovery";
import { toast } from "@/lib/toast";
import { classDayText, dateTimeText, REQUEST_KIND_LABEL, requestWho } from "@/lib/utils/school-recovery";
import type { SchoolRequest } from "@/types/school-recovery";

/** Lo que pasará al aceptarla, en una frase. */
function acceptText(r: SchoolRequest): string {
  const who = requestWho(r);
  switch (r.kind) {
    case "JOIN_GROUP":
      return `Se apuntará a ${who} al grupo ${r.group?.name ?? "de la solicitud"}.`;
    case "ABSENCE":
      return `Se avisará la ausencia de ${who}, con la hora en que se apuntó la solicitud. Si avisó con margen suficiente, gana una recuperación.`;
    default:
      return "Se marca como aceptada: la gestión de esta solicitud la haces fuera de aquí.";
  }
}

/**
 * Quién es el de la solicitud: un cliente del club, con lo que el back sabe de él
 * («Sin app», «Menor», «Socio»), o un contacto que aún no lo es, con su teléfono.
 * Un dato que no llega (un back anterior) no se dice.
 */
function RequestWho({ request: r }: { request: SchoolRequest }) {
  if (r.clubCustomerId && r.customerName) {
    return (
      <PersonName
        person={{
          name: r.customerName,
          hasApp: r.customerHasApp ?? undefined,
          minor: r.customerIsMinor ?? undefined,
          member: r.customerIsMember ?? undefined,
        }}
        show={["hasApp", "minor", "member"]}
      />
    );
  }
  return <PersonName person={{ name: requestWho(r), phone: r.contactPhone }} secondary="phone" show={[]} />;
}

function RequestCard({
  request,
  timeZone,
  canResolve,
  onAccept,
  onReject,
}: {
  request: SchoolRequest;
  timeZone: string;
  canResolve: boolean;
  onAccept: (r: SchoolRequest) => void;
  onReject: (r: SchoolRequest) => void;
}) {
  const r = request;
  const pending = r.status === "PENDING";
  return (
    <li>
      <Card className="space-y-2 text-sm">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <StatusChip tone="neutral" icon={null}>
              {REQUEST_KIND_LABEL[r.kind]}
            </StatusChip>
            <RequestWho request={r} />
          </div>
          {!pending && (
            <StatusChip tone={r.status === "ACCEPTED" ? "success" : "danger"}>
              {r.status === "ACCEPTED" ? "Aceptada" : "Rechazada"}
            </StatusChip>
          )}
        </div>

        {(r.group || r.session || r.coach) && (
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
            {r.group && <span>Grupo: {r.group.name}</span>}
            {r.session && (
              <span>
                Clase: {r.session.groupName}, {classDayText(r.session.startsAt, timeZone)}
              </span>
            )}
            {r.coach && <span>Entrenador: {r.coach.name}</span>}
          </div>
        )}
        {r.message && <p className="whitespace-pre-line text-muted-foreground">{r.message}</p>}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-xs text-muted-foreground">
            Apuntada por {r.createdBy} el {dateTimeText(r.createdAt, timeZone)}
            {!pending && r.resolvedAt && (
              <>
                {" "}
                · {r.status === "ACCEPTED" ? "aceptada" : "rechazada"}
                {r.resolvedBy ? ` por ${r.resolvedBy}` : ""} el {dateTimeText(r.resolvedAt, timeZone)}
                {r.resolutionNote ? `: ${r.resolutionNote}` : ""}
              </>
            )}
          </span>
          {pending && canResolve && (
            <div className="flex gap-2">
              <Button variant="secondary" iconStart={X} onClick={() => onReject(r)} aria-label={`Rechazar la solicitud de ${requestWho(r)}`}>
                Rechazar
              </Button>
              <Button iconStart={Check} onClick={() => onAccept(r)} aria-label={`Aceptar la solicitud de ${requestWho(r)}`}>
                Aceptar
              </Button>
            </div>
          )}
        </div>
      </Card>
    </li>
  );
}

function AcceptSheet({
  clubId,
  request,
  canPickCustomer,
  onClose,
}: {
  clubId: string;
  request: SchoolRequest;
  canPickCustomer: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  // Un alta sin cliente del club (alguien que aún no lo es): hay que elegir o dar de alta al cliente
  const needsCustomer = request.kind === "JOIN_GROUP" && !request.clubCustomerId;
  const [person, setPerson] = useState<PersonPickerValue<CustomerOption>>(null);
  const customer = person?.kind === "customer" ? person : null;

  const accept = useMutation({
    mutationFn: () => schoolRecoveryService.requests.accept(clubId, request.id, customer ? { clubCustomerId: customer.id } : {}),
    onSuccess: () => {
      invalidateSchool(qc, clubId);
      toast.success(
        request.kind === "JOIN_GROUP"
          ? `${requestWho(request)} se ha apuntado al grupo`
          : request.kind === "ABSENCE"
            ? "Ausencia avisada"
            : "Solicitud aceptada",
      );
      onClose();
    },
    onError: (err: unknown) => toast.error(schoolErrorText(err)),
  });

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Aceptar la solicitud"
      description="Es definitivo: una solicitud resuelta no se vuelve a abrir."
      busy={accept.isPending}
      footer={
        <ModalFooter
          secondary={
            <Button variant="secondary" onClick={onClose} disabled={accept.isPending}>
              Volver
            </Button>
          }
          primary={
            <Button disabled={needsCustomer && !customer} loading={accept.isPending} loadingLabel="Aceptando…" onClick={() => accept.mutate()}>
              Aceptar
            </Button>
          }
        />
      }
    >
      <div className="space-y-4">
        <p className="text-sm">{acceptText(request)}</p>
        {needsCustomer && (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">
              {request.contactName ?? "Esta persona"} no es aún cliente del club. Elige su ficha o dala de alta aquí.
            </p>
            {canPickCustomer && (
              <PersonPicker<CustomerOption>
                label="Alumno"
                required
                value={person}
                onChange={setPerson}
                search={(q) => searchClubCustomers(clubId, q)}
                quickCreate={customerQuickCreate(clubId)}
                placeholder="Busca por nombre o teléfono"
              />
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

function RejectSheet({ clubId, request, onClose }: { clubId: string; request: SchoolRequest; onClose: () => void }) {
  const qc = useQueryClient();
  const [note, setNote] = useState("");

  const reject = useMutation({
    mutationFn: () => schoolRecoveryService.requests.reject(clubId, request.id, note.trim() || undefined),
    onSuccess: () => {
      invalidateSchool(qc, clubId);
      toast.success("Solicitud rechazada");
      onClose();
    },
    onError: (err: unknown) => toast.error(schoolErrorText(err)),
  });

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Rechazar la solicitud"
      description={`Solicitud de ${requestWho(request)} (${REQUEST_KIND_LABEL[request.kind].toLowerCase()}). Queda rechazada y no se vuelve a abrir.`}
      busy={reject.isPending}
      dirty={note !== ""}
      footer={
        <ModalFooter
          secondary={
            <Button variant="secondary" onClick={onClose} disabled={reject.isPending}>
              Volver
            </Button>
          }
          primary={
            <Button variant="danger" loading={reject.isPending} loadingLabel="Rechazando…" onClick={() => reject.mutate()}>
              Rechazar
            </Button>
          }
        />
      }
    >
      <Field label="Motivo" optional>
        <Input
          type="text"
          maxLength={200}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Grupo completo, fuera de horario…"
        />
      </Field>
    </Modal>
  );
}

/**
 * La bandeja de la escuela en A (R4 E1): lo que el entrenador apunta de lo que le
 * dicen los alumnos (altas, ausencias, clases particulares, otras cosas) y que
 * recepción decide. Aceptar hace lo que pide (apunta al grupo, avisa la ausencia) y
 * es definitivo; rechazar guarda el motivo. El entrenador solo ve las suyas y las de
 * sus grupos, y no las resuelve. Junto al nombre del cliente, lo que el back sabe de
 * él: «Sin app», «Menor», «Socio».
 */
export function Inbox({
  clubId,
  timeZone,
  canWrite,
  canPickCustomer,
}: {
  clubId: string;
  timeZone: string;
  /** Si resuelve solicitudes (acepta y rechaza); el entrenador solo las apunta y las ve. */
  canWrite: boolean;
  canPickCustomer: boolean;
}) {
  const [showNew, setShowNew] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [accepting, setAccepting] = useState<SchoolRequest | null>(null);
  const [rejecting, setRejecting] = useState<SchoolRequest | null>(null);

  const pending = useQuery({
    queryKey: schoolRecoveryQK.requests(clubId, "PENDING"),
    queryFn: () => schoolRecoveryService.requests.list(clubId, "PENDING"),
  });
  const history = useQuery({
    queryKey: schoolRecoveryQK.requests(clubId, "RESOLVED"),
    queryFn: () => schoolRecoveryService.requests.list(clubId, "RESOLVED"),
    enabled: showHistory,
  });

  const open = pending.data ?? [];

  return (
    <section aria-label="Bandeja" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="min-w-0 flex-1 basis-64 text-sm text-muted-foreground">
          {canWrite
            ? "Lo que los entrenadores apuntan de lo que les dicen los alumnos. Aceptar lo hace (apunta al grupo, avisa la ausencia) y es definitivo."
            : "Apunta lo que te dicen tus alumnos: recepción lo verá aquí y lo decidirá."}
        </p>
        <Button iconStart={Plus} onClick={() => setShowNew(true)}>
          Nueva solicitud
        </Button>
      </div>

      <div className="space-y-2">
        <h2 className="text-base font-semibold">
          Pendientes{" "}
          <span className="text-sm font-normal text-muted-foreground" aria-label={`${open.length} pendientes`}>
            {open.length}
          </span>
        </h2>
        {pending.isLoading ? (
          <Skeleton variant="table" rows={3} />
        ) : pending.isError ? (
          <ErrorState onRetry={() => void pending.refetch()} />
        ) : open.length === 0 ? (
          <Card>
            <EmptyState kind="first-use" icon={InboxIcon} title="No hay solicitudes pendientes" />
          </Card>
        ) : (
          <ul className="space-y-2">
            {open.map((r) => (
              <RequestCard key={r.id} request={r} timeZone={timeZone} canResolve={canWrite} onAccept={setAccepting} onReject={setRejecting} />
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-2">
        <Button variant="ghost" aria-expanded={showHistory} onClick={() => setShowHistory((v) => !v)}>
          {showHistory ? "Ocultar historial" : "Ver historial"}
        </Button>
        {showHistory &&
          (history.isLoading ? (
            <Skeleton variant="table" rows={3} />
          ) : history.isError ? (
            <ErrorState onRetry={() => void history.refetch()} />
          ) : (history.data ?? []).length === 0 ? (
            <Card>
              <EmptyState kind="no-results" title="Aún no hay solicitudes resueltas" />
            </Card>
          ) : (
            <ul className="space-y-2" aria-label="Historial de solicitudes">
              {(history.data ?? []).map((r) => (
                <RequestCard key={r.id} request={r} timeZone={timeZone} canResolve={false} onAccept={setAccepting} onReject={setRejecting} />
              ))}
            </ul>
          ))}
      </div>

      {showNew && (
        <RequestSheet clubId={clubId} canPickCustomer={canPickCustomer} timeZone={timeZone} onClose={() => setShowNew(false)} />
      )}
      {accepting && <AcceptSheet clubId={clubId} request={accepting} canPickCustomer={canPickCustomer} onClose={() => setAccepting(null)} />}
      {rejecting && <RejectSheet clubId={clubId} request={rejecting} onClose={() => setRejecting(null)} />}
    </section>
  );
}
