"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { MoneyInput } from "@/components/ui/input";
import { accountsConfigQK, accountsConfigService, type AccountsConfig } from "@/lib/services/accounts-config";
import { treasuryQK } from "@/lib/services/treasury";
import { toast } from "@/lib/toast";
import { useClubTimeZone } from "@/lib/use-club-time-zone";
import { useLeaveGuard } from "@/lib/use-leave-guard";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import { isDayKey, ledgerRetentionMinDay } from "@/lib/utils/ledger";
import { centsToEurosInput, eurosToCents } from "@/lib/utils/payment-methods";
import { TREASURY_MAX_CENTS } from "@/lib/utils/treasury";
import { zonedDayKey } from "@/lib/utils/time-zone";

const AMOUNT_ERROR = "Escribe un importe de 0 a 100.000 € (por ejemplo 1500,00)";

/**
 * Ajustes de la tesorería (dentro de «Ajustes de cuentas», solo con ella
 * encendida): el día en que empieza, el colchón y el saldo inicial del fondo.
 * Solo propietario y gestor la ven; sin permiso de escritura, se lee sin botón.
 * Se guarda solo lo que ha cambiado (el back exige los tres campos de las
 * deudas: van como estaban). Con cambios sin guardar, salir pregunta antes.
 * Es un formulario con los datos guardados de partida: al guardarse y llegar los
 * nuevos, quien lo monta lo vuelve a montar con `key`.
 */
export function TreasurySettings({ clubId, saved, canWrite }: {
  clubId:   string;
  saved:    AccountsConfig;
  canWrite: boolean;
}) {
  const qc = useQueryClient();
  const { timeZone } = useClubTimeZone(clubId);
  const today = timeZone ? zonedDayKey(new Date(), timeZone) : null;

  const initial = {
    start: saved.treasuryStartDate ?? "",
    reserve: centsToEurosInput(saved.reserveCents ?? 0),
    fund: centsToEurosInput(saved.fundOpeningCents ?? 0),
  };
  const [start, setStart] = useState(initial.start);
  const [reserve, setReserve] = useState(initial.reserve);
  const [fund, setFund] = useState(initial.fund);

  const reserveCents = eurosToCents(reserve);
  const fundCents = eurosToCents(fund);
  const startError =
    start !== "" && !isDayKey(start) ? "Elige un día válido"
    : start !== "" && today && start > today ? "El inicio no puede ser futuro"
    : undefined;
  // Un importe de 0 a 100.000 €
  const reserveInvalid = reserveCents === null || reserveCents > TREASURY_MAX_CENTS;
  const fundInvalid = fundCents === null || fundCents > TREASURY_MAX_CENTS;
  const invalid = !!startError || reserveInvalid || fundInvalid;

  const changes: Pick<AccountsConfig, "treasuryStartDate" | "reserveCents" | "fundOpeningCents"> = {
    ...(start !== (saved.treasuryStartDate ?? "") ? { treasuryStartDate: start === "" ? null : start } : {}),
    ...(reserveCents !== null && reserveCents !== (saved.reserveCents ?? 0) ? { reserveCents } : {}),
    ...(fundCents !== null && fundCents !== (saved.fundOpeningCents ?? 0) ? { fundOpeningCents: fundCents } : {}),
  };
  const unchanged = Object.keys(changes).length === 0;
  const leaveGuard = useLeaveGuard(
    canWrite && (start !== initial.start || reserve !== initial.reserve || fund !== initial.fund),
    "Si sales ahora, los ajustes de la tesorería que no hayas guardado se perderán.",
  );

  const save = useMutation({
    mutationFn: () =>
      // El back exige los tres campos de las deudas: van como estaban
      accountsConfigService.update(clubId, {
        debtExpiryDays: saved.debtExpiryDays,
        debtWarnDays: saved.debtWarnDays,
        cardFeeBps: saved.cardFeeBps,
        ...changes,
      }),
    onSuccess: () => {
      toast.success("Ajustes de tesorería guardados");
      void qc.invalidateQueries({ queryKey: accountsConfigQK.config(clubId) });
      void qc.invalidateQueries({ queryKey: treasuryQK.all(clubId) });
    },
    onError: (err: unknown) => toast.error(accountsErrorText(err)),
  });

  return (
    <fieldset className="space-y-3 border-t border-border pt-4" disabled={!canWrite}>
      <legend className="mb-1 text-sm font-semibold">Tesorería</legend>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <DateField
            label="Inicio de la tesorería"
            value={start}
            onChange={setStart}
            min={today ? ledgerRetentionMinDay(today) : undefined}
            max={today ?? undefined}
          />
          {startError && <p role="alert" className="mt-1.5 text-sm text-danger">{startError}</p>}
        </div>
        <Field label="Colchón" error={reserveInvalid ? AMOUNT_ERROR : undefined}>
          <MoneyInput value={reserve} onValueChange={setReserve} />
        </Field>
        <Field label="Saldo inicial del fondo" error={fundInvalid ? AMOUNT_ERROR : undefined}>
          <MoneyInput value={fund} onValueChange={setFund} />
        </Field>
      </div>
      <p className="text-xs text-muted-foreground">
        La tesorería cuenta desde el día de inicio: ese día cuadras la caja y el banco con lo que hay de verdad. Sin
        fecha, no se puede apuntar nada. No puede quedar después de un traspaso o un cuadre ya apuntado. El colchón es
        el dinero que nunca se reparte; el saldo inicial del fondo, lo que había apartado en él el día de inicio.
      </p>
      {canWrite && (
        <Button variant="secondary" size="md" loading={save.isPending} loadingLabel="Guardando…" disabled={invalid || unchanged} onClick={() => save.mutate()}>
          Guardar tesorería
        </Button>
      )}
      {leaveGuard}
    </fieldset>
  );
}
