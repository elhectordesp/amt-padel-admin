"use client";

import { useQuery } from "@tanstack/react-query";
import { cashClosureService, closureQK } from "@/lib/services/cash-closure";
import { clubDebtsQK, clubDebtsService } from "@/lib/services/club-debts";
import { reportsQK, reportsService, type AttentionKey } from "@/lib/services/club-reports";
import { shopQK, shopService } from "@/lib/services/shop";
import { useAccountsEnabled } from "@/lib/use-accounts-enabled";
import { useClubAccess } from "@/lib/use-club-access";

/*
 * Los datos de los avisos de la portada «Hoy»: qué se pide y quién lo ve; la
 * pantalla solo pinta (spec R1 §2.9). La cuota con AMT vencida es
 * `useAmtFeeOverdue`, junto a `useAmtPlan` (`club-amt-plan-card.tsx`).
 *
 * Nada se pide hasta saber qué puede quien mira (`known`): mientras no, `can`
 * lo concede todo y un rol limitado recibiría un 403 por cada aviso.
 */

const REFRESH_MS = 5 * 60_000;

/** Cuántos días hacia atrás mira el aviso de días sin cerrar. */
export const UNCLOSED_DAYS_WINDOW = 14;

/** Los avisos de Cuentas que la portada ya enseña con su propio bloque: «Cuentas: N avisos» no los repite. */
export const AVISOS_YA_EN_PORTADA: readonly AttentionKey[] = ["DEBTS_WARN", "UNCLOSED_DAYS", "LOW_STOCK"];

/**
 * «Días sin cerrar»: los días recientes con cobros y sin cierre de caja, y los
 * cerrados que han cambiado después del cierre. Solo con el módulo «Cuentas» y
 * para quien lee la caja; sin días pendientes, no se ve.
 */
export function useUnclosedDays(clubId: string) {
  const accountsEnabled = useAccountsEnabled(clubId);
  const { can, known } = useClubAccess();
  const allowed = accountsEnabled && known && can("cash", "read");
  const query = useQuery({
    queryKey: closureQK.unclosed(clubId, UNCLOSED_DAYS_WINDOW),
    queryFn: () => cashClosureService.unclosed(clubId, UNCLOSED_DAYS_WINDOW),
    enabled: allowed,
  });
  const days = query.data ?? [];
  return { visible: allowed && days.length > 0, days };
}

/**
 * «Deudas que avisan hoy»: las deudas abiertas en un día de aviso o en su
 * último día. Solo con el módulo «Cuentas» y para quien lee la caja. Un fallo no
 * se pinta como «no hay avisos»: `failed`, con `retry`.
 */
export function useDebtWarnings(clubId: string) {
  const accountsEnabled = useAccountsEnabled(clubId);
  const { can, known } = useClubAccess();
  const allowed = accountsEnabled && known && can("cash", "read");
  const query = useQuery({
    queryKey: clubDebtsQK.warnings(clubId),
    queryFn: () => clubDebtsService.warnings(clubId),
    enabled: allowed,
    refetchInterval: REFRESH_MS,
  });
  const warnings = query.data ?? [];
  return {
    failed: allowed && query.isError,
    visible: allowed && !query.isError && warnings.length > 0,
    warnings,
    retry: () => query.refetch(),
  };
}

/**
 * «Stock bajo»: los productos activos de la tienda por debajo de su aviso (el
 * mínimo o, sin él, una caja). Solo con el módulo «Cuentas» y para quien lee el
 * catálogo; `canEdit`, si puede apuntar una compra.
 */
export function useLowStock(clubId: string) {
  const accountsOn = useAccountsEnabled(clubId);
  const { can, known } = useClubAccess();
  const allowed = accountsOn && known && can("settings", "read");
  const query = useQuery({
    queryKey: shopQK.products(clubId),
    queryFn: () => shopService.products.list(clubId),
    enabled: allowed,
  });
  const products = (query.data ?? []).filter((p) => p.active && p.stockTracked && p.stock !== null && p.lowStock);
  return { visible: allowed && products.length > 0, products, canEdit: can("settings", "write") };
}

/**
 * «Cuentas: N avisos»: cuántas cosas piden atención en las cuentas del club,
 * sin las que la portada ya enseña. Solo con el módulo «Cuentas» y para
 * propietario y gestor; sin avisos, no se ve.
 */
export function useAccountsAttention(clubId: string) {
  const accountsEnabled = useAccountsEnabled(clubId);
  const { can, known } = useClubAccess();
  const enabled = accountsEnabled && known && can("accounts", "read");
  const query = useQuery({
    queryKey: reportsQK.attention(clubId),
    queryFn: () => reportsService.attention(clubId),
    enabled,
    refetchInterval: REFRESH_MS,
  });
  const count =
    enabled && query.data ? query.data.items.filter((i) => !AVISOS_YA_EN_PORTADA.includes(i.key)).length : 0;
  return { visible: count > 0, count };
}
