"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/lib/toast";
import { adminService } from "@/lib/services/admin";
import {
  AMT_PLAN_NOTES_MAX_LENGTH,
  amtPlanFormSchema,
  amtPlanFormValues,
  planLabel,
  planUsesCommission,
  planUsesFee,
  toAmtPlanPayload,
  type AmtPlanFormValues,
} from "@/lib/utils/amt-plan";
import { amtPlanQK } from "@/components/admin/club-amt-plan-card";
import { ClubFeePaidUntilField } from "@/components/admin/amt-a/club-fee-paid-until";
import type { ClubAmtPlanInternal } from "@/types";

export const amtPlanInternalQK = (clubId: string) => ["club-amt-plan-internal", clubId] as const;

const PLANS = ["FREE", "SUBSCRIPTION", "COMMISSION", "CUSTOM"] as const;
const PLAN_OPTIONS = PLANS.map((p) => ({ value: p, label: planLabel(p) }));

function Required() {
  return (
    <>
      {" "}
      <span aria-hidden className="text-danger">
        *
      </span>
    </>
  );
}

function AmtPlanForm({ clubId, initial }: { clubId: string; initial: ClubAmtPlanInternal }) {
  const qc = useQueryClient();
  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors, isDirty },
  } = useForm<AmtPlanFormValues>({
    resolver: zodResolver(amtPlanFormSchema),
    defaultValues: amtPlanFormValues(initial),
  });
  const plan = useWatch({ control, name: "bookingPlan" });
  const notes = useWatch({ control, name: "notes" });

  const save = useMutation({
    mutationFn: (values: AmtPlanFormValues) => adminService.clubs.updateAmtPlan(clubId, toAmtPlanPayload(values)),
    onSuccess: (saved) => {
      qc.invalidateQueries({ queryKey: amtPlanQK(clubId) });
      qc.invalidateQueries({ queryKey: amtPlanInternalQK(clubId) });
      // Lo que ha quedado guardado (ya normalizado) pasa a ser lo de partida
      reset(amtPlanFormValues({ ...initial, ...saved }));
      toast.success("Plan de AMT guardado");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    // Sin <form>: va dentro del formulario del club y un <form> anidado no vale
    <div
      className="space-y-4"
      onKeyDown={(e) => {
        // Intro en un campo no debe guardar el club entero
        if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault();
      }}
    >
      <Field label="Plan">
        <Select {...register("bookingPlan")} options={PLAN_OPTIONS} />
      </Field>

      {(planUsesFee(plan) || planUsesCommission(plan)) && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {planUsesFee(plan) && (
            <Field
              label={
                <>
                  Cuota mensual (€)
                  {plan === "SUBSCRIPTION" && <Required />}
                </>
              }
              error={errors.fee?.message}
            >
              <Input {...register("fee")} inputMode="decimal" placeholder="49" />
            </Field>
          )}
          {planUsesCommission(plan) && (
            <Field
              label={
                <>
                  Comisión (%)
                  {plan === "COMMISSION" && <Required />}
                </>
              }
              error={errors.commission?.message}
            >
              <Input {...register("commission")} inputMode="decimal" placeholder="5" />
            </Field>
          )}
        </div>
      )}
      {plan === "FREE" && <p className="text-sm text-muted-foreground">El plan gratuito no lleva cuota ni comisión.</p>}
      {plan === "CUSTOM" && (
        <p className="text-sm text-muted-foreground">En el acuerdo especial la cuota y la comisión son opcionales.</p>
      )}

      <Field
        label="Notas internas de AMT (el club no las ve)"
        hint={`${notes.length}/${AMT_PLAN_NOTES_MAX_LENGTH}`}
        error={errors.notes?.message}
      >
        <Textarea {...register("notes")} rows={3} />
      </Field>

      <div className="flex justify-end">
        <Button
          type="button"
          variant="secondary"
          disabled={save.isPending || !isDirty}
          loading={save.isPending}
          onClick={handleSubmit((values) => save.mutate(values))}
        >
          Guardar plan
        </Button>
      </div>
    </div>
  );
}

/**
 * Solo AMT, en la ficha del club: fija su plan, cuota, comisión y notas
 * internas, y apunta hasta cuándo está pagada la cuota. Lo que ve el club es
 * `ClubAmtPlanCard` (sin las notas). Se guarda aparte del formulario del club,
 * con su propio botón.
 */
export function ClubAmtPlanEditor({ clubId }: { clubId: string }) {
  const {
    data: plan,
    isLoading,
    isError,
  } = useQuery({
    queryKey: amtPlanInternalQK(clubId),
    queryFn: () => adminService.clubs.amtPlanInternal(clubId),
  });

  return (
    <Card title="Plan de AMT" className="space-y-4">
      {isLoading && <Skeleton variant="block" />}
      {isError && <p className="text-sm text-danger">No se pudo cargar el plan del club.</p>}
      {plan && <AmtPlanForm clubId={clubId} initial={plan} />}

      <div className="border-t border-border pt-4">
        <ClubFeePaidUntilField clubId={clubId} />
      </div>
    </Card>
  );
}
