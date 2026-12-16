"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { accountsConfigQK, accountsConfigService, type AccountsConfig } from "@/lib/services/accounts-config";
import { ledgerQK } from "@/lib/services/ledger";
import { toast } from "@/lib/toast";
import { useLeaveGuard } from "@/lib/use-leave-guard";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import { isDayKey } from "@/lib/utils/ledger";

/** «Avisar de gastos sin justificante desde…»: una fecha, o apagado. */
export function LedgerReceiptsSetting({ clubId }: { clubId: string }) {
  const config = useQuery({
    queryKey: accountsConfigQK.config(clubId),
    queryFn: () => accountsConfigService.get(clubId),
  });
  if (!config.data) return null;
  // Con la clave, tras guardar el formulario parte de lo guardado sin copiarlo con un efecto
  return <ReceiptsForm key={config.data.receiptsRequiredFrom ?? "off"} clubId={clubId} config={config.data} />;
}

function ReceiptsForm({ clubId, config }: { clubId: string; config: AccountsConfig }) {
  const qc = useQueryClient();
  const saved = config.receiptsRequiredFrom ?? null;
  const [on, setOn] = useState(saved !== null);
  const [day, setDay] = useState(saved ?? "");
  const next = on ? day : null;
  const valid = !on || isDayKey(day);
  const dirty = next !== saved;
  const leaveGuard = useLeaveGuard(dirty, "El aviso de justificantes no se ha guardado.");

  const save = useMutation({
    mutationFn: () => accountsConfigService.update(clubId, { ...config, receiptsRequiredFrom: next }),
    onSuccess: () => {
      toast.success("Aviso de justificantes guardado");
      qc.invalidateQueries({ queryKey: accountsConfigQK.config(clubId) });
      qc.invalidateQueries({ queryKey: ledgerQK.all(clubId) });
    },
    onError: (err: unknown) => toast.error(accountsErrorText(err)),
  });

  return (
    <Card title="Avisar de gastos sin justificante">
      <form
        noValidate
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && dirty && !save.isPending) save.mutate();
        }}
      >
        <Checkbox label="Avisar de los gastos sin justificante" checked={on} onCheckedChange={setOn} />
        {on && (
          <div className="max-w-xs">
            <DateField label="Avisar desde el día" value={day} onChange={setDay} />
            {!valid && <p role="alert" className="mt-1.5 text-sm text-danger">Elige un día válido</p>}
          </div>
        )}
        <p className="text-sm text-muted-foreground">Los fijos no necesitan justificante.</p>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={save.isPending} loadingLabel="Guardando…" disabled={!valid || !dirty}>
            Guardar
          </Button>
          {dirty && (
            <Button
              type="button"
              variant="secondary"
              disabled={save.isPending}
              onClick={() => {
                setOn(saved !== null);
                setDay(saved ?? "");
              }}
            >
              Descartar
            </Button>
          )}
        </div>
      </form>
      {leaveGuard}
    </Card>
  );
}
