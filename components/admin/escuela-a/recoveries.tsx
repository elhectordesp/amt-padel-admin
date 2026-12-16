"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Plus, RotateCcw } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { schoolErrorText } from "@/components/admin/escuela-a/school-errors";
import { PersonPicker, type PersonPickerValue } from "@/components/admin/person-picker";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { searchClubCustomers, type CustomerOption } from "@/lib/customer-search";
import { invalidateSchool } from "@/lib/services/school";
import { schoolRecoveryQK, schoolRecoveryService } from "@/lib/services/school-recovery";
import type { StatusTone } from "@/lib/status";
import { toast } from "@/lib/toast";
import {
  CREDIT_STATUS_LABEL,
  SCHOOL_CREDIT_NOTE_MAX,
  SCHOOL_NOTICE_HOURS_MAX,
  SCHOOL_VALID_DAYS_MAX,
  checkConfigForm,
  classDayText,
  configFormOf,
  creditText,
  dateTimeText,
} from "@/lib/utils/school-recovery";
import type { SchoolConfig, SchoolCredit, SchoolCreditStatus } from "@/types/school-recovery";

type StatusFilter = SchoolCreditStatus | "all";

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: "available", label: "Disponibles" },
  { value: "used", label: "Usadas" },
  { value: "expired", label: "Caducadas" },
  { value: "voided", label: "Anuladas" },
  { value: "all", label: "Todas" },
];

const STATUS_TONE: Record<SchoolCreditStatus, StatusTone> = {
  available: "success",
  used: "neutral",
  expired: "warning",
  voided: "danger",
};

/** Las dos ventanas del club: antelación del aviso y validez del crédito. */
function ConfigCard({ clubId, config }: { clubId: string; config: SchoolConfig }) {
  const qc = useQueryClient();
  const initial = configFormOf(config);
  const [form, setForm] = useState(initial);
  const [formError, setFormError] = useState<string | null>(null);
  const dirty = form.recoveryNoticeHours !== initial.recoveryNoticeHours || form.recoveryValidDays !== initial.recoveryValidDays;

  const save = useMutation({
    mutationFn: () => {
      const checked = checkConfigForm(form);
      if (!checked.ok) throw new Error(checked.message);
      return schoolRecoveryService.config.update(clubId, checked.value);
    },
    onSuccess: (saved) => {
      qc.setQueryData(schoolRecoveryQK.config(clubId), saved);
      setForm(configFormOf(saved));
      setFormError(null);
      toast.success("Ajustes guardados: valen para los avisos y las concesiones desde ahora");
    },
    onError: (err: unknown) => setFormError(schoolErrorText(err)),
  });

  return (
    <Card>
      <form
        aria-label="Ajustes de las recuperaciones"
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        {formError && <Banner tone="danger">{formError}</Banner>}
        <div className="grid gap-x-4 sm:grid-cols-2">
          <Field label="Antelación del aviso (horas)" hint="Quien avisa con menos antelación falta sin ganar recuperación.">
            <Input
              type="number"
              inputMode="numeric"
              min={0}
              max={SCHOOL_NOTICE_HOURS_MAX}
              value={form.recoveryNoticeHours}
              onChange={(e) => setForm({ ...form, recoveryNoticeHours: e.target.value })}
            />
          </Field>
          <Field label="Validez del crédito (días)" hint="Se cuentan desde la clase perdida (o desde la concesión a mano).">
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={SCHOOL_VALID_DAYS_MAX}
              value={form.recoveryValidDays}
              onChange={(e) => setForm({ ...form, recoveryValidDays: e.target.value })}
            />
          </Field>
        </div>
        <div className="flex justify-end">
          <Button type="submit" disabled={!dirty} loading={save.isPending} loadingLabel="Guardando…">
            Guardar ajustes
          </Button>
        </div>
      </form>
    </Card>
  );
}

function GrantSheet({ clubId, onClose }: { clubId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [person, setPerson] = useState<PersonPickerValue<CustomerOption>>(null);
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const customer = person?.kind === "customer" ? person : null;

  const grant = useMutation({
    mutationFn: () => {
      if (!customer) throw new Error("Elige al cliente");
      if (!note.trim()) throw new Error("Escribe por qué se le concede");
      return schoolRecoveryService.credits.grant(clubId, customer.id, note.trim());
    },
    onSuccess: (credit) => {
      invalidateSchool(qc, clubId);
      toast.success(`Recuperación concedida a ${credit.customerName ?? "el cliente"}`);
      onClose();
    },
    onError: (err: unknown) => setFormError(schoolErrorText(err)),
  });

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Conceder una recuperación"
      description="El crédito vale los días que fija el club, contados desde hoy. Quien lo recibe lo gasta apuntándose a otra clase con hueco."
      variant="panel"
      busy={grant.isPending}
      dirty={customer !== null || note !== ""}
      footer={
        <ModalFooter
          secondary={
            <Button variant="secondary" onClick={onClose} disabled={grant.isPending}>
              Cancelar
            </Button>
          }
          primary={
            <Button loading={grant.isPending} loadingLabel="Concediendo…" onClick={() => grant.mutate()}>
              Conceder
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
          grant.mutate();
        }}
      >
        {formError && <Banner tone="danger">{formError}</Banner>}
        <PersonPicker<CustomerOption>
          label="Cliente"
          required
          value={person}
          onChange={setPerson}
          search={(q) => searchClubCustomers(clubId, q)}
          quickCreate={false}
          placeholder="Busca por nombre o teléfono"
        />
        <Field label="Motivo">
          <Input
            type="text"
            maxLength={SCHOOL_CREDIT_NOTE_MAX}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Lesión, clase que no se dio, cortesía…"
          />
        </Field>
      </form>
    </Modal>
  );
}

function CreditRow({ credit: c, timeZone, onVoid }: { credit: SchoolCredit; timeZone: string; onVoid: (c: SchoolCredit) => void }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">{c.customerName ?? "Sin nombre"}</span>
          <StatusChip tone={STATUS_TONE[c.status]}>{CREDIT_STATUS_LABEL[c.status]}</StatusChip>
        </div>
        <div className="text-xs text-muted-foreground">{creditText(c, timeZone)}</div>
        {c.usedSession && (
          <div className="text-xs text-muted-foreground">
            Gastada en {c.usedSession.groupName}, {classDayText(c.usedSession.startsAt, timeZone)}
          </div>
        )}
        {c.voidedAt && <div className="text-xs text-muted-foreground">Anulada el {dateTimeText(c.voidedAt, timeZone)}</div>}
        {c.note && <div className="text-xs text-muted-foreground">Motivo: {c.note}</div>}
      </div>
      {c.status === "available" && (
        <Button variant="ghost" iconStart={Ban} onClick={() => onVoid(c)} aria-label={`Anular la recuperación de ${c.customerName ?? "este cliente"}`}>
          Anular
        </Button>
      )}
    </li>
  );
}

/**
 * Las recuperaciones de la escuela en A (R4 E1): los créditos de clase que ganan los
 * alumnos que avisan con margen o a quienes el club les cancela una clase. Aquí se
 * ven, se conceden a mano y se anulan, y se ajustan las dos ventanas del club
 * (antelación del aviso y validez del crédito).
 */
export function Recoveries({ clubId, timeZone }: { clubId: string; timeZone: string }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<StatusFilter>("available");
  const [person, setPerson] = useState<PersonPickerValue<CustomerOption>>(null);
  const [showGrant, setShowGrant] = useState(false);
  const [toVoid, setToVoid] = useState<SchoolCredit | null>(null);
  const customer = person?.kind === "customer" ? person : null;

  const config = useQuery({
    queryKey: schoolRecoveryQK.config(clubId),
    queryFn: () => schoolRecoveryService.config.get(clubId),
  });

  const filters = {
    ...(status === "all" ? {} : { status }),
    ...(customer ? { clubCustomerId: customer.id } : {}),
  };
  const credits = useQuery({
    queryKey: schoolRecoveryQK.credits(clubId, filters),
    queryFn: () => schoolRecoveryService.credits.list(clubId, filters),
  });

  const voidCredit = useMutation({
    mutationFn: (creditId: string) => schoolRecoveryService.credits.void(clubId, creditId),
    onSuccess: () => {
      invalidateSchool(qc, clubId);
      toast.success("Recuperación anulada");
      setToVoid(null);
    },
    onError: (err: unknown) => {
      toast.error(schoolErrorText(err));
      setToVoid(null);
    },
  });

  const list = credits.data ?? [];

  return (
    <section aria-label="Recuperaciones" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="min-w-0 flex-1 basis-64 text-sm text-muted-foreground">
          Las clases que los alumnos pueden recuperar: las que ganan al avisar de que faltan con margen y las que el club
          concede. Se gastan desde la ficha de una clase con hueco.
        </p>
        <Button iconStart={Plus} onClick={() => setShowGrant(true)}>
          Conceder a mano
        </Button>
      </div>

      {config.isLoading ? (
        <Skeleton variant="block" />
      ) : config.isError || !config.data ? (
        <ErrorState title="No se han podido cargar los ajustes" onRetry={() => void config.refetch()} />
      ) : (
        // Con la clave de los valores guardados, el formulario se rehace si cambian en otro sitio
        <ConfigCard key={`${config.data.recoveryNoticeHours}-${config.data.recoveryValidDays}`} clubId={clubId} config={config.data} />
      )}

      <div className="flex flex-wrap items-end gap-x-3">
        <div className="w-full sm:w-48">
          <Field label="Estado">
            <Select value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)} options={STATUS_OPTIONS} />
          </Field>
        </div>
        <div className="min-w-56 max-w-sm flex-1">
          <PersonPicker<CustomerOption>
            label="Cliente"
            value={person}
            onChange={setPerson}
            search={(q) => searchClubCustomers(clubId, q)}
            quickCreate={false}
            placeholder="Todos los clientes"
          />
        </div>
      </div>

      {credits.isLoading ? (
        <Skeleton variant="table" rows={4} />
      ) : credits.isError ? (
        <ErrorState onRetry={() => void credits.refetch()} />
      ) : list.length === 0 ? (
        <Card>
          <EmptyState kind="no-results" icon={RotateCcw} title="No hay recuperaciones con estos filtros" />
        </Card>
      ) : (
        <Card className="p-0">
          <ul className="divide-y divide-border" aria-label="Recuperaciones">
            {list.map((c) => (
              <CreditRow key={c.id} credit={c} timeZone={timeZone} onVoid={setToVoid} />
            ))}
          </ul>
        </Card>
      )}

      {showGrant && <GrantSheet clubId={clubId} onClose={() => setShowGrant(false)} />}

      <ConfirmModal
        open={!!toVoid}
        danger
        title="Anular la recuperación"
        description={`${toVoid?.customerName ?? "El cliente"} pierde esta recuperación: ya no podrá apuntarse a una clase con ella. Si se gastó a la vez en una clase, no se anula.`}
        confirmLabel="Anular recuperación"
        cancelLabel="Volver"
        loading={voidCredit.isPending}
        onClose={() => {
          if (!voidCredit.isPending) setToVoid(null);
        }}
        onConfirm={() => toVoid && voidCredit.mutate(toVoid.id)}
      />
    </section>
  );
}
