"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { ErrorState } from "@/components/admin/error-state";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { adminService } from "@/lib/services/admin";
import { useClubAccess } from "@/lib/use-club-access";
import { feeText, overdueNotice, paidUntilText, planLabel } from "@/lib/utils/amt-plan";

export const amtPlanQK = (clubId: string) => ["club-amt-plan", clubId] as const;

/** Plan del club con AMT; solo lo abren propietario, gestor y AMT (el back lo niega al resto). */
export function useAmtPlan(clubId: string, enabled = true) {
  return useQuery({
    queryKey: amtPlanQK(clubId),
    queryFn: () => adminService.clubs.amtPlan(clubId),
    enabled,
    staleTime: 60_000,
  });
}

/**
 * El aviso de la cuota con AMT vencida de la portada «Hoy», en los dos temas:
 * solo al propietario (el back niega el plan al resto). Sin nada que avisar,
 * `notice` es null.
 */
export function useAmtFeeOverdue(clubId: string) {
  const { roles } = useClubAccess();
  const isOwner = !!roles?.includes("OWNER");
  const plan = useAmtPlan(clubId, isOwner);
  const notice = isOwner ? overdueNotice(plan.data) : null;
  return { visible: !!notice, notice };
}

/** Línea roja de cuota vencida; no sale si el plan está al día. */
export function AmtFeeOverdueNotice({ notice }: { notice: string | null }) {
  if (!notice) return null;
  return (
    <p role="alert" className="flex items-center gap-2 text-sm text-red-500">
      <AlertTriangle size={14} className="shrink-0" />
      {notice}
    </p>
  );
}

/**
 * «Tu plan en AMT»: plan, cuota y hasta cuándo está pagada. AMT lo apunta a
 * mano; no hay facturas desde la plataforma.
 */
export function ClubAmtPlanCard({ clubId }: { clubId: string }) {
  const { data: plan, isLoading, isError, refetch } = useAmtPlan(clubId);

  return (
    <Card title="Tu plan en AMT" padding="lg">
      {isLoading && <Skeleton variant="block" />}
      {isError && <ErrorState message="No se pudo cargar tu plan." onRetry={() => void refetch()} />}

      {plan && (
        <div className="space-y-3">
          <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-sm font-medium text-muted-foreground">Plan</dt>
              <dd className="mt-0.5 text-foreground">{planLabel(plan.bookingPlan)}</dd>
            </div>
            <div>
              <dt className="text-sm font-medium text-muted-foreground">Cuota</dt>
              <dd className="mt-0.5 text-foreground">{feeText(plan) ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-sm font-medium text-muted-foreground">Pagado hasta</dt>
              <dd className="mt-0.5 text-foreground">{paidUntilText(plan.feePaidUntil) ?? "—"}</dd>
            </div>
          </dl>
          <AmtFeeOverdueNotice notice={overdueNotice(plan)} />
        </div>
      )}
    </Card>
  );
}
