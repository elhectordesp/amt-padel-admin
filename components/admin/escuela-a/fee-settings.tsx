"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ErrorState } from "@/components/admin/error-state";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { schoolRecoveryQK, schoolRecoveryService } from "@/lib/services/school-recovery";
import { toast } from "@/lib/toast";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import { FEE_DUE_DAY_MAX, FEE_DUE_DAY_MIN, checkFeeSettings, feeSettingsOf } from "@/lib/utils/school-billing";
import type { SchoolConfig } from "@/types/school-recovery";

/**
 * Los ajustes de las cuotas de la escuela (R4, E2): el día del mes hasta el que se
 * pueden pagar sin estar «atrasadas» y si se generan solas cada mes (el sistema
 * crea cada hora las que falten del mes en curso, prorrateadas si el alumno
 * entró a mitad de mes; nunca repite ni cambia una que ya existe). Sin permiso
 * de escritura, se ven pero no se cambian.
 */
export function FeeSettings({ clubId, canWrite }: { clubId: string; canWrite: boolean }) {
  const config = useQuery({
    queryKey: schoolRecoveryQK.config(clubId),
    queryFn: () => schoolRecoveryService.config.get(clubId),
  });
  if (config.isLoading) return <Skeleton variant="block" />;
  if (config.isError || !config.data) {
    return <ErrorState title="No se han podido cargar los ajustes de las cuotas" onRetry={() => void config.refetch()} />;
  }
  // Con la clave de los valores guardados, el formulario se rehace si cambian en otro sitio
  return (
    <SettingsForm
      key={`${config.data.feeDueDay}-${config.data.autoGenerateFees}`}
      clubId={clubId}
      config={config.data}
      canWrite={canWrite}
    />
  );
}

function SettingsForm({ clubId, config, canWrite }: { clubId: string; config: SchoolConfig; canWrite: boolean }) {
  const qc = useQueryClient();
  const initial = feeSettingsOf(config);
  const [form, setForm] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const dirty = form.feeDueDay !== initial.feeDueDay || form.autoGenerateFees !== initial.autoGenerateFees;

  const save = useMutation({
    mutationFn: (value: Pick<SchoolConfig, "feeDueDay" | "autoGenerateFees">) => schoolRecoveryService.config.update(clubId, value),
    onSuccess: (saved) => {
      qc.setQueryData(schoolRecoveryQK.config(clubId), saved);
      // La fecha límite cambia qué cuotas están atrasadas
      void qc.invalidateQueries({ queryKey: ["school-billing", clubId] });
      toast.success("Ajustes de las cuotas guardados");
    },
    onError: (err: unknown) => toast.error(accountsErrorText(err)),
  });

  const submit = () => {
    const checked = checkFeeSettings(form);
    if (!checked.ok) {
      setError(checked.message);
      return;
    }
    setError(null);
    save.mutate(checked.value);
  };

  return (
    <Card title="Ajustes de las cuotas">
      <form
        aria-label="Ajustes de las cuotas"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="space-y-3"
      >
        <Field
          label="Día límite de pago"
          hint="Pasado ese día del mes, la cuota sin cobrar sale «atrasada»."
          error={error}
          className="max-w-xs"
        >
          <Input
            type="number"
            inputMode="numeric"
            min={FEE_DUE_DAY_MIN}
            max={FEE_DUE_DAY_MAX}
            value={form.feeDueDay}
            onChange={(e) => {
              setForm({ ...form, feeDueDay: e.target.value });
              setError(null);
            }}
            disabled={!canWrite || save.isPending}
          />
        </Field>
        <Checkbox
          label="Generar las cuotas solas cada mes"
          checked={form.autoGenerateFees}
          onCheckedChange={(checked) => setForm({ ...form, autoGenerateFees: checked })}
          disabled={!canWrite || save.isPending}
        />
        {canWrite && (
          <Button type="submit" variant="secondary" disabled={!dirty} loading={save.isPending} loadingLabel="Guardando…">
            Guardar ajustes
          </Button>
        )}
      </form>
    </Card>
  );
}
