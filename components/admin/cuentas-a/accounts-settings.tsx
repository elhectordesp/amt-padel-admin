"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { Button } from "@/components/ui/button";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { formatAmountCents } from "@/lib/format";
import { accountsConfigQK, accountsConfigService, type AccountsConfig } from "@/lib/services/accounts-config";
import { clubDebtsService, type ExpiryPreview } from "@/lib/services/club-debts";
import { toast } from "@/lib/toast";
import { useClubAccess } from "@/lib/use-club-access";
import { useLeaveGuard } from "@/lib/use-leave-guard";
import {
  bpsToFeeText, DEBT_MAX_DAYS, daysText, feePercentToBps, parseWarnDays, warnDaysText,
} from "@/lib/utils/accounts-config";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import { TreasurySettings } from "./treasury-settings";

type Expiry = "never" | "expires";

/**
 * «Ajustes de cuentas»: cuánto tiempo tiene una deuda para cobrarse, cuándo
 * avisa la portada y la comisión del datáfono (solo para el resumen: no toca la
 * caja). Recepción lo ve; quien escribe en Configuración lo cambia. Con la
 * tesorería encendida y acceso a Cuentas, debajo salen sus ajustes (inicio,
 * colchón y fondo). Al poner o acortar el plazo, se enseña antes cuántas deudas
 * ya vencidas con él pasarían a perdidas.
 */
export function AccountsSettings({ clubId, treasuryOn = false }: {
  clubId: string;
  /** Con la tesorería encendida, salen sus ajustes para quien lleva las cuentas. */
  treasuryOn?: boolean;
}) {
  const access = useClubAccess();
  const config = useQuery({
    queryKey: accountsConfigQK.config(clubId),
    queryFn: () => accountsConfigService.get(clubId),
  });
  const saved = config.data;

  return (
    <section aria-label="Ajustes de cuentas" className="space-y-4">
      <div>
        <h2 className="text-base font-semibold">Ajustes de cuentas</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Cuánto tiempo tiene una deuda para cobrarse, cuándo avisa la portada de las que siguen pendientes y la comisión
          que cobra el banco por el datáfono.
        </p>
      </div>
      {config.isError ? (
        <ErrorState title="No se pudieron cargar los ajustes de cuentas" onRetry={() => void config.refetch()} />
      ) : !saved ? (
        <Skeleton variant="block" />
      ) : (
        <>
          {/* Con los datos guardados nuevos, cada formulario parte de ellos: se vuelve a montar (el uno no pisa lo escrito en el otro) */}
          <DebtSettingsForm
            key={JSON.stringify([saved.debtExpiryDays, saved.debtWarnDays, saved.cardFeeBps])}
            clubId={clubId}
            saved={saved}
            canWrite={access.can("settings", "write")}
          />
          {treasuryOn && access.can("accounts", "read") && (
            <TreasurySettings
              key={JSON.stringify([saved.treasuryStartDate, saved.reserveCents, saved.fundOpeningCents])}
              clubId={clubId}
              saved={saved}
              canWrite={access.can("accounts", "write")}
            />
          )}
        </>
      )}
    </section>
  );
}

function DebtSettingsForm({ clubId, saved, canWrite }: { clubId: string; saved: AccountsConfig; canWrite: boolean }) {
  const qc = useQueryClient();
  const initial = {
    expires: saved.debtExpiryDays !== null,
    days: saved.debtExpiryDays !== null ? String(saved.debtExpiryDays) : "",
    warn: warnDaysText(saved.debtWarnDays),
    fee: bpsToFeeText(saved.cardFeeBps),
  };
  const [expires, setExpires] = useState(initial.expires);
  const [days, setDays] = useState(initial.days);
  const [warn, setWarn] = useState(initial.warn);
  const [fee, setFee] = useState(initial.fee);

  const expiryDays = expires ? (/^\d{1,3}$/.test(days.trim()) ? Number(days) : null) : null;
  const expiryValid = !expires || (expiryDays !== null && expiryDays >= 1 && expiryDays <= DEBT_MAX_DAYS);
  const warnDays = parseWarnDays(warn);
  const warnValid = warnDays !== null && (!expires || !expiryValid || warnDays.every((d) => d <= (expiryDays as number)));
  const feeBps = feePercentToBps(fee);

  const next: AccountsConfig | null =
    expiryValid && warnValid && warnDays !== null && feeBps !== null
      ? { debtExpiryDays: expires ? expiryDays : null, debtWarnDays: warnDays, cardFeeBps: feeBps }
      : null;
  const unchanged =
    !!next &&
    next.debtExpiryDays === saved.debtExpiryDays &&
    next.cardFeeBps === saved.cardFeeBps &&
    next.debtWarnDays.join() === saved.debtWarnDays.join();
  const leaveGuard = useLeaveGuard(
    canWrite && (expires !== initial.expires || days !== initial.days || warn !== initial.warn || fee !== initial.fee),
    "Si sales ahora, los ajustes de cuentas que no hayas guardado se perderán.",
  );

  // Al poner un plazo o acortarlo, las deudas ya vencidas con él pasarían a
  // perdidas: antes de guardar se enseña cuántas son
  const [confirming, setConfirming] = useState<{ next: AccountsConfig; preview: ExpiryPreview } | null>(null);
  const shortens = (input: AccountsConfig) =>
    input.debtExpiryDays !== null && (saved.debtExpiryDays === null || input.debtExpiryDays < saved.debtExpiryDays);

  const save = useMutation({
    mutationFn: (input: AccountsConfig) => accountsConfigService.update(clubId, input),
    onSuccess: () => {
      setConfirming(null);
      toast.success("Ajustes de cuentas guardados");
      void qc.invalidateQueries({ queryKey: accountsConfigQK.config(clubId) });
    },
    onError: (err: unknown) => {
      setConfirming(null);
      toast.error(accountsErrorText(err));
    },
  });
  const preview = useMutation({
    mutationFn: (input: AccountsConfig) =>
      clubDebtsService.expiryPreview(clubId, input.debtExpiryDays as number).then((p) => ({ input, p })),
    onSuccess: ({ input, p }) => {
      if (p.count > 0) setConfirming({ next: input, preview: p });
      else save.mutate(input);
    },
    onError: () => toast.error("No se pudo comprobar cuántas deudas se perderían con ese plazo: no se ha guardado nada"),
  });
  const onSave = (input: AccountsConfig) => (shortens(input) ? preview.mutate(input) : save.mutate(input));

  return (
    <fieldset className="space-y-4" disabled={!canWrite}>
      <legend className="sr-only">Plazo, avisos y comisión</legend>
      <ChoiceCards<Expiry>
        label="Plazo de las deudas"
        value={expires ? "expires" : "never"}
        onValueChange={(v) => setExpires(v === "expires")}
        options={[
          { value: "never", label: "No caducan" },
          { value: "expires", label: "Caducan pasados unos días" },
        ]}
        hint="Los días se cuentan desde el de la pista o la venta; pasados, la deuda se da por perdida."
        disabled={!canWrite}
      />
      {expires && (
        <Field label="Días para que caduque una deuda" error={expiryValid ? undefined : `Un número entero de 1 a ${DEBT_MAX_DAYS}`}>
          <Input inputMode="numeric" className="max-w-32" value={days} onChange={(e) => setDays(e.target.value)} />
        </Field>
      )}
      <Field
        label="Días de aviso de las deudas"
        hint={warnDays !== null && warnValid ? "La portada avisa de la deuda cuando lleva esos días. Vacío = sin avisos." : undefined}
        error={
          warnDays === null
            ? `Números enteros de 1 a ${DEBT_MAX_DAYS}, separados por comas`
            : !warnValid
              ? `Ningún aviso puede pasar del plazo de la deuda (${daysText(expiryDays as number)})`
              : undefined
        }
      >
        <Input className="max-w-xs" placeholder="Por ejemplo: 5, 7, 9, 10" value={warn} onChange={(e) => setWarn(e.target.value)} />
      </Field>
      <Field
        label="Comisión del datáfono (%)"
        hint={feeBps !== null ? "Solo para el resumen de cuentas: no cambia lo que dice la caja." : undefined}
        error={feeBps === null ? "Un porcentaje de 0 a 10 (por ejemplo 1,5)" : undefined}
      >
        <Input inputMode="decimal" className="max-w-32" value={fee} onChange={(e) => setFee(e.target.value)} />
      </Field>
      {canWrite && (
        <Button
          variant="primary"
          size="md"
          loading={save.isPending || preview.isPending}
          loadingLabel="Guardando…"
          disabled={!next || unchanged}
          onClick={() => next && onSave(next)}
        >
          Guardar ajustes
        </Button>
      )}
      {leaveGuard}
      <ConfirmModal
        open={confirming !== null}
        danger
        title="Algunas deudas se perderían ya"
        description={
          confirming
            ? `Con un plazo de ${daysText(confirming.next.debtExpiryDays as number)}, ${confirming.preview.count} ${
                confirming.preview.count === 1 ? "deuda abierta" : "deudas abiertas"
              } (${formatAmountCents(confirming.preview.totalCents)}) pasarían a perdidas hoy, en la próxima hora. Las de largo plazo no. Un propietario o gestor puede reabrirlas después.`
            : ""
        }
        confirmLabel="Guardar el plazo"
        loading={save.isPending}
        onClose={() => {
          if (!save.isPending) setConfirming(null);
        }}
        onConfirm={() => confirming && save.mutate(confirming.next)}
      />
    </fieldset>
  );
}
