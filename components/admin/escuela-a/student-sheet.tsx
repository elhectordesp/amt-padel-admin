"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FeePaymentDialog } from "@/components/admin/escuela-a/fee-payment-dialog";
import { feeToCollect, type FeeToCollect } from "@/components/admin/escuela-a/fees-model";
import { schoolErrorText } from "@/components/admin/escuela-a/school-errors";
import { PersonPicker, type PersonPickerValue } from "@/components/admin/person-picker";
import { SchoolGuardianLine } from "@/components/admin/school-minor-info";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { customerQuickCreate, searchClubCustomers, type CustomerOption } from "@/lib/customer-search";
import { formatAmountCents } from "@/lib/format";
import { invalidateSchool, schoolService } from "@/lib/services/school";
import { schoolBillingService } from "@/lib/services/school-billing";
import { toast } from "@/lib/toast";
import { currentMonth } from "@/lib/utils/school-billing";
import type { SchoolGroupDetail } from "@/types/school";

/** Lo que el alta hace tras apuntar al alumno: nada, o preparar y cobrar su primera cuota. */
type Phase = { kind: "form" } | { kind: "collect"; fee: FeeToCollect };

/**
 * La primera cuota del alumno que acaba de entrar: se genera la cuota de este
 * mes de ese alumno en el grupo, solo la suya (idempotente: no duplica ni toca
 * las que ya existen, y la de quien entra a mitad de mes sale prorrateada) y se
 * busca. `null` si no le toca cuota este mes (paga con bono, grupo sin cuota) o
 * ya está cobrada.
 */
async function firstFeeOf(
  clubId: string,
  groupId: string,
  clubCustomerId: string,
  timeZone: string,
): Promise<FeeToCollect | null> {
  const month = currentMonth(new Date(), timeZone);
  await schoolBillingService.fees.generate(clubId, month, groupId, clubCustomerId);
  const fees = await schoolBillingService.fees.list(clubId, { month, groupId, clubCustomerId });
  const due = fees.find((f) => f.status !== "CANCELLED" && f.status !== "ARCHIVED" && f.pendingCents > 0);
  return due ? feeToCollect(due) : null;
}

/**
 * Apuntar a un alumno a un grupo en A (R4 E1). El alumno es un cliente del club:
 * se busca con el selector de persona (nombre o teléfono) y, si no está, se da de
 * alta ahí mismo con su teléfono y su fecha de nacimiento. Si es menor, se dice con
 * quién avisar (su tutor) o que falta apuntarlo en su ficha de cliente.
 *
 * «Cobrar primera cuota» (solo si el grupo tiene cuota mensual): tras apuntarlo, se
 * prepara la cuota de este mes (prorrateada si el grupo ya ha empezado el mes) y se
 * abre su cobro (`FeePaymentDialog`). Si al alumno no le toca cuota este mes, se
 * dice y ya está apuntado.
 *
 * **Montarla es abrirla.** `onClose` se llama al acabar, con o sin cobro.
 */
export function StudentSheet({
  clubId,
  group,
  timeZone,
  onClose,
}: {
  clubId: string;
  group: SchoolGroupDetail;
  timeZone: string;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [person, setPerson] = useState<PersonPickerValue<CustomerOption>>(null);
  const [collectFirst, setCollectFirst] = useState(false);
  const [phase, setPhase] = useState<Phase>({ kind: "form" });
  const picked = person?.kind === "customer" ? person : null;
  const customer = picked?.customer ?? null;
  const hasFee = group.monthlyFeeCents !== null;
  const inGroup = new Set(group.members.filter((m) => m.leftAt === null).map((m) => m.clubCustomerId));

  const add = useMutation({
    mutationFn: async (picked: CustomerOption) => {
      const member = await schoolService.members.add(clubId, group.id, picked.id);
      // El alumno ya está apuntado pase lo que pase con su cuota: un fallo aquí no lo deshace
      let fee: FeeToCollect | null = null;
      let feeError: string | null = null;
      if (collectFirst) {
        try {
          fee = await firstFeeOf(clubId, group.id, picked.id, timeZone);
        } catch (err) {
          feeError = schoolErrorText(err);
        }
      }
      return { member, fee, feeError, asked: collectFirst };
    },
    onSuccess: ({ member, fee, feeError, asked }) => {
      invalidateSchool(qc, clubId);
      toast.success(`${member.name ?? "El alumno"} se ha apuntado al grupo`);
      if (feeError) toast.error(`No se ha podido preparar su primera cuota: ${feeError}`);
      else if (asked && !fee) toast.info("No hay primera cuota que cobrar: este mes no le toca cuota.");
      if (fee) setPhase({ kind: "collect", fee });
      else onClose();
    },
    onError: (err: unknown) => toast.error(schoolErrorText(err)),
  });

  // El cobro es autónomo (cobra, avisa y recarga): la hoja ya está hecha
  if (phase.kind === "collect") return <FeePaymentDialog clubId={clubId} fee={phase.fee} onClose={onClose} />;

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Apuntar alumno"
      description={`Al grupo ${group.name}`}
      variant="panel"
      busy={add.isPending}
      dirty={picked !== null}
      footer={
        <ModalFooter
          secondary={
            <Button variant="secondary" onClick={onClose} disabled={add.isPending}>
              Cancelar
            </Button>
          }
          primary={
            <Button
              disabled={!picked}
              loading={add.isPending}
              loadingLabel="Apuntando…"
              onClick={() => picked && add.mutate(picked)}
            >
              Apuntar alumno
            </Button>
          }
        />
      }
    >
      <form
        noValidate
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (picked && !add.isPending) add.mutate(picked);
        }}
      >
        <PersonPicker<CustomerOption>
          label="Alumno"
          required
          value={person}
          onChange={setPerson}
          search={(q) => searchClubCustomers(clubId, q)}
          getDisabledReason={(p) => (inGroup.has(p.id) ? "Ya está en el grupo" : p.disabledReason ?? null)}
          quickCreate={customerQuickCreate(clubId, ["phone", "birthDate"])}
          placeholder="Busca por nombre o teléfono"
        />

        {customer?.isMinor && (
          <div className="space-y-1 rounded-lg bg-info-soft p-3 text-sm">
            <p className="font-medium text-foreground">Es menor de edad. Avisa a su tutor para las clases.</p>
            <SchoolGuardianLine student={customer} />
          </div>
        )}

        {hasFee && (
          <div className="space-y-1">
            <Checkbox label="Cobrar primera cuota" checked={collectFirst} onCheckedChange={setCollectFirst} />
            <p className="pl-[30px] text-xs text-muted-foreground">
              La cuota de este mes ({formatAmountCents(group.monthlyFeeCents!)} al mes; menos si el grupo ya ha empezado
              el mes). Al apuntarlo se abre el cobro.
            </p>
          </div>
        )}
      </form>
    </Modal>
  );
}
