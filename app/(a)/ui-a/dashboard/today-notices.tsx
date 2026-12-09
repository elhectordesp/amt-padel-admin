"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StatusChip } from "@/components/ui/status-chip";
import { AVISOS_YA_EN_PORTADA } from "@/components/admin/accounts-attention-line";
import { useAmtPlan } from "@/components/admin/club-amt-plan-card";
import { useLaunchSteps } from "@/components/admin/club-today";
import { UNCLOSED_DAYS_WINDOW } from "@/components/admin/unclosed-days-notice";
import { formatAmountCents } from "@/lib/format";
import { cashClosureService, closureQK } from "@/lib/services/cash-closure";
import { clubDebtsQK, clubDebtsService } from "@/lib/services/club-debts";
import { reportsQK, reportsService } from "@/lib/services/club-reports";
import { shopQK, shopService } from "@/lib/services/shop";
import { useAccountsEnabled } from "@/lib/use-accounts-enabled";
import { useClubAccess } from "@/lib/use-club-access";
import { overdueNotice } from "@/lib/utils/amt-plan";
import { debtPill } from "@/lib/utils/club-debts";
import { capitalizeFirst, formatDayKey } from "@/lib/utils/time-zone";

/*
 * Los avisos de Hoy en el tema A, todos con el mismo `Banner` (R0-19). Los mismos
 * datos, con las mismas condiciones, que los del tema actual
 * (club-today.tsx y sus avisos); cambia solo cómo se pintan.
 */

const REFRESH_MS = 5 * 60_000;
const ROW_LINK = "flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 py-1.5 underline-offset-2 hover:underline";

/** La cuota con AMT vencida: solo al propietario (el back se la niega al resto). */
function AmtFeeOverdueBanner({ clubId }: { clubId: string }) {
  const { roles } = useClubAccess();
  const isOwner = !!roles?.includes("OWNER");
  const plan = useAmtPlan(clubId, isOwner);
  const notice = isOwner ? overdueNotice(plan.data) : null;
  if (!notice) return null;
  return <Banner tone="danger">{notice}</Banner>;
}

/** Días recientes con cobros y sin cierre de caja, o cerrados que han cambiado. */
function UnclosedDaysBanner({ clubId }: { clubId: string }) {
  const accountsEnabled = useAccountsEnabled(clubId);
  const canSeeCash = useClubAccess().can("cash", "read");
  const query = useQuery({
    queryKey: closureQK.unclosed(clubId, UNCLOSED_DAYS_WINDOW),
    queryFn: () => cashClosureService.unclosed(clubId, UNCLOSED_DAYS_WINDOW),
    enabled: accountsEnabled && canSeeCash,
  });
  if (!accountsEnabled || !canSeeCash || !query.data || query.data.length === 0) return null;
  return (
    <Banner tone="warning" title="Días sin cerrar">
      <ul>
        {query.data.map((d) => (
          <li key={d.date}>
            <Link href={`/caja?dia=${d.date}`} className={ROW_LINK}>
              <span className="font-medium">
                {capitalizeFirst(formatDayKey(d.date, { weekday: "long", day: "numeric", month: "long" }))}
              </span>
              <span className="text-muted-foreground">{formatAmountCents(d.totalCents)} cobrados</span>
              {d.changedSinceClose && <StatusChip tone="warning">Cerrado, pero ha cambiado</StatusChip>}
              <span>{d.changedSinceClose ? "Revisar" : "Cerrar"}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Banner>
  );
}

/** Deudas abiertas en un día de aviso o en su último día. */
function DebtWarningsBanner({ clubId }: { clubId: string }) {
  const accountsEnabled = useAccountsEnabled(clubId);
  const canSeeCash = useClubAccess().can("cash", "read");
  const query = useQuery({
    queryKey: clubDebtsQK.warnings(clubId),
    queryFn: () => clubDebtsService.warnings(clubId),
    enabled: accountsEnabled && canSeeCash,
    refetchInterval: REFRESH_MS,
  });
  if (!accountsEnabled || !canSeeCash) return null;
  // Un fallo no se pinta como «no hay avisos»
  if (query.isError) {
    return (
      <Banner
        tone="danger"
        action={
          <Button variant="secondary" size="sm" onClick={() => query.refetch()}>
            Reintentar
          </Button>
        }
      >
        No se pudieron cargar los avisos de deudas
      </Banner>
    );
  }
  if (!query.data || query.data.length === 0) return null;
  return (
    <Banner tone="warning" title="Deudas que avisan hoy">
      <ul>
        {query.data.map((w) => {
          const pill = debtPill({ dayNumber: w.dayNumber, expiryDays: null, lastDay: w.lastDay, longTerm: false });
          return (
            <li key={w.id}>
              <Link href="/caja" className={ROW_LINK}>
                <span className="min-w-0">
                  <span className="font-medium">{w.name}</span>
                  <span className="text-muted-foreground"> · {w.concept}</span>
                </span>
                <StatusChip tone={pill.urgent ? "danger" : "neutral"}>{pill.label}</StatusChip>
                <span className="font-semibold tabular-nums">{formatAmountCents(w.amountCents)}</span>
                <span>Cobrar</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Banner>
  );
}

/** Productos activos de la tienda por debajo de su aviso. */
function LowStockBanner({ clubId }: { clubId: string }) {
  const accountsOn = useAccountsEnabled(clubId);
  const { can } = useClubAccess();
  const allowed = accountsOn && can("settings", "read");
  const query = useQuery({
    queryKey: shopQK.products(clubId),
    queryFn: () => shopService.products.list(clubId),
    enabled: allowed,
  });
  const low = (query.data ?? []).filter((p) => p.active && p.stockTracked && p.stock !== null && p.lowStock);
  if (!allowed || low.length === 0) return null;
  return (
    <Banner
      tone="warning"
      title="Stock bajo"
      action={
        can("settings", "write") ? (
          <Link href="/mi-club/cuentas" className="text-sm font-medium underline underline-offset-2">
            Apuntar una compra en Cuentas
          </Link>
        ) : undefined
      }
    >
      <ul className="flex flex-wrap gap-x-6 gap-y-1">
        {low.map((p) => (
          <li key={p.id}>
            {p.name}: <span className="font-semibold">{(p.stock ?? 0) <= 0 ? "agotado" : `quedan ${p.stock}`}</span>
          </li>
        ))}
      </ul>
    </Banner>
  );
}

/** «Cuentas: N avisos», sin repetir los que Hoy ya enseña. Propietario y gestor. */
function AccountsAttentionBanner({ clubId }: { clubId: string }) {
  const accountsEnabled = useAccountsEnabled(clubId);
  const canSeeAccounts = useClubAccess().can("accounts", "read");
  const enabled = accountsEnabled && canSeeAccounts;
  const query = useQuery({
    queryKey: reportsQK.attention(clubId),
    queryFn: () => reportsService.attention(clubId),
    enabled,
    refetchInterval: REFRESH_MS,
  });
  if (!enabled || !query.data) return null;
  const count = query.data.items.filter((i) => !AVISOS_YA_EN_PORTADA.includes(i.key)).length;
  if (count === 0) return null;
  return (
    <Banner
      tone="warning"
      action={
        <Link href="/mi-club/cuentas?tab=resumen" className="text-sm font-medium underline underline-offset-2">
          Ver el resumen
        </Link>
      }
    >
      Cuentas: {count} {count === 1 ? "aviso" : "avisos"}
    </Banner>
  );
}

/** Los avisos de Hoy, en el mismo orden que en el tema actual. */
export function TodayNotices({ clubId }: { clubId: string }) {
  return (
    <div data-slot="today-notices" className="space-y-3 empty:hidden">
      <AmtFeeOverdueBanner clubId={clubId} />
      <UnclosedDaysBanner clubId={clubId} />
      <DebtWarningsBanner clubId={clubId} />
      <LowStockBanner clubId={clubId} />
      <AccountsAttentionBanner clubId={clubId} />
    </div>
  );
}

/** «Para arrancar las reservas»: los pasos de un club a medio configurar. Nada si ya está. */
export function LaunchChecklist({ clubId }: { clubId: string }) {
  const { steps, pending } = useLaunchSteps(clubId);
  if (!steps || !pending) return null;
  const done = steps.filter((s) => s.ok).length;
  return (
    <Card title="Para arrancar las reservas" actions={<span className="text-sm text-muted-foreground">{done} de {steps.length} listos</span>}>
      <ul className="divide-y divide-border">
        {steps.map((s) => (
          <li key={s.key}>
            <Link href={s.href} className="flex min-h-(--row-h) items-center gap-3 py-2 pointer-fine:hover:bg-surface-muted">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-foreground">{s.label}</span>
                {!s.ok && <span className="block text-sm text-muted-foreground">{s.hint}</span>}
              </span>
              {/* El verde es solo de lo cobrado: lo hecho va en neutro, con su marca */}
              {s.ok ? (
                <StatusChip tone="neutral" icon={Check}>Listo</StatusChip>
              ) : (
                <StatusChip tone="warning">Por hacer</StatusChip>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
