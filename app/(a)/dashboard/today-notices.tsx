"use client";

import Link from "next/link";
import { Check } from "lucide-react";
import { Banner } from "@/components/ui/banner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StatusChip } from "@/components/ui/status-chip";
import { useAmtFeeOverdue } from "@/components/admin/club-amt-plan-card";
import { useLaunchSteps } from "@/components/admin/club-today";
import { formatAmountCents } from "@/lib/format";
import { useAccountsAttention, useDebtWarnings, useLowStock, useUnclosedDays } from "@/lib/use-today-notices";
import { debtPill } from "@/lib/utils/club-debts";
import { capitalizeFirst, formatDayKey } from "@/lib/utils/time-zone";

/*
 * Los avisos de Hoy en el tema A, todos con el mismo `Banner` (R0-19). Los datos
 * y quién los ve salen de los mismos hooks que los avisos del tema actual
 * (`lib/use-today-notices.ts` y `useAmtFeeOverdue`); cambia solo cómo se pintan.
 */

const ROW_LINK = "flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 py-1.5 underline-offset-2 hover:underline";
/** La acción de un aviso, como botón `sm` `secondary` (§4.12): 44 px con el dedo, como el resto de botones. */
const NOTICE_ACTION = buttonVariants({ variant: "secondary", size: "sm" });

/** La cuota con AMT vencida: solo al propietario (el back se la niega al resto). */
function AmtFeeOverdueBanner({ clubId }: { clubId: string }) {
  const { visible, notice } = useAmtFeeOverdue(clubId);
  if (!visible) return null;
  return <Banner tone="danger">{notice}</Banner>;
}

/** Días recientes con cobros y sin cierre de caja, o cerrados que han cambiado. */
function UnclosedDaysBanner({ clubId }: { clubId: string }) {
  const { visible, days } = useUnclosedDays(clubId);
  if (!visible) return null;
  return (
    <Banner tone="warning" title="Días sin cerrar">
      <ul>
        {days.map((d) => (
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
  const { failed, visible, warnings, retry } = useDebtWarnings(clubId);
  // Un fallo no se pinta como «no hay avisos»
  if (failed) {
    return (
      <Banner
        tone="danger"
        action={
          <Button variant="secondary" size="sm" onClick={retry}>
            Reintentar
          </Button>
        }
      >
        No se pudieron cargar los avisos de deudas
      </Banner>
    );
  }
  if (!visible) return null;
  return (
    <Banner tone="warning" title="Deudas que avisan hoy">
      <ul>
        {warnings.map((w) => {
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
  const { visible, products: low, canEdit } = useLowStock(clubId);
  if (!visible) return null;
  return (
    <Banner
      tone="warning"
      title="Stock bajo"
      action={
        canEdit ? (
          <Link href="/mi-club/cuentas" data-slot="button" className={NOTICE_ACTION}>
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
  const { visible, count } = useAccountsAttention(clubId);
  if (!visible) return null;
  return (
    <Banner
      tone="warning"
      action={
        <Link href="/mi-club/cuentas?tab=resumen" data-slot="button" className={NOTICE_ACTION}>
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
