"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { clubCustomersQK, type ClubCustomerDetail } from "@/lib/services/club-customers";
import { invalidateClubDebts } from "@/lib/services/club-debts";
import { ledgerQK, ledgerService } from "@/lib/services/ledger";
import { toast } from "@/lib/toast";
import { useAccountsEnabled } from "@/lib/use-accounts-enabled";
import { useClubAccess } from "@/lib/use-club-access";
import { accountsErrorText } from "@/lib/utils/booking-parts";

/**
 * El interruptor «Cuenta abierta» de la ficha del cliente (R2b E8; F8-C2): un
 * entrenador externo o un contrato de pistas que paga cada cierto tiempo. Sus
 * reservas van a deber y sus deudas no caducan. Se aplica al momento, por eso es
 * un `Switch` y no una casilla del formulario, y mientras responde no se puede
 * volver a cambiar. Solo con el módulo «Cuentas» y para quien escribe en
 * «accounts» (propietario y gestor): para el resto, ni sale.
 */
export function CustomerOpenAccount({
  clubId,
  customerId,
  openAccount,
}: {
  clubId: string;
  customerId: string;
  openAccount: boolean;
}) {
  const qc = useQueryClient();
  const accountsEnabled = useAccountsEnabled(clubId);
  const canWrite = useClubAccess().can("accounts", "write");
  const set = useMutation({
    mutationFn: (next: boolean) => ledgerService.openAccounts.set(clubId, customerId, next),
    onSuccess: (r) => {
      toast.success(
        r.openAccount
          ? r.converted > 0
            ? `Cuenta abierta. ${r.converted} ${r.converted === 1 ? "deuda pasa" : "deudas pasan"} a largo plazo`
            : "Cuenta abierta"
          : "Cuenta abierta apagada",
      );
      // La ficha ya enseña el interruptor nuevo sin esperar a la recarga
      qc.setQueryData<ClubCustomerDetail>(clubCustomersQK.detail(clubId, customerId), (old) =>
        old ? { ...old, openAccount: r.openAccount } : old,
      );
      void qc.invalidateQueries({ queryKey: clubCustomersQK.all(clubId) });
      void qc.invalidateQueries({ queryKey: ledgerQK.openAccounts(clubId) });
      invalidateClubDebts(qc, clubId);
    },
    onError: (err: unknown) => toast.error(accountsErrorText(err)),
  });

  if (!accountsEnabled || !canWrite) return null;
  return (
    <Card>
      <Switch
        label="Cuenta abierta"
        description="Para quien paga cada cierto tiempo (un entrenador externo, un contrato de pistas): sus reservas van a deber y sus deudas no caducan."
        // Mientras responde se ve lo que se ha pedido
        checked={set.isPending && set.variables !== undefined ? set.variables : openAccount}
        disabled={set.isPending}
        onCheckedChange={(next) => set.mutate(next)}
      />
    </Card>
  );
}
