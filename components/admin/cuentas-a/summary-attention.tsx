"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ErrorState } from "@/components/admin/error-state";
import { Card } from "@/components/ui/card";
import { StatusChip } from "@/components/ui/status-chip";
import { formatAmountCents } from "@/lib/format";
import { reportsQK, reportsService, type AttentionItem } from "@/lib/services/club-reports";
import { formatDayKey } from "@/lib/utils/time-zone";

const DAY: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };

/** «Requiere atención»: lo que el back avisa de las cuentas, con su enlace; sin avisos no sale. */
export function SummaryAttention({ clubId }: { clubId: string }) {
  const query = useQuery({
    queryKey: reportsQK.attention(clubId),
    queryFn: () => reportsService.attention(clubId),
  });
  if (query.isError) return <ErrorState title="No se pudieron cargar los avisos" onRetry={() => void query.refetch()} />;
  const items = query.data?.items ?? [];
  if (items.length === 0) return null;
  return (
    <section aria-label="Requiere atención">
      <Card title="Requiere atención">
        <ul className="divide-y divide-border">
          {items.map((item) => (
            <AttentionRow key={item.key} item={item} />
          ))}
        </ul>
      </Card>
    </section>
  );
}

function AttentionRow({ item }: { item: AttentionItem }) {
  return (
    <li className="py-2 first:pt-0 last:pb-0">
      <Link
        href={item.href}
        className="-mx-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-2 py-1.5 text-sm pointer-fine:hover:bg-surface-muted"
      >
        <span className="min-w-0 flex-1 font-medium text-foreground">
          {item.title}
          <span className="ml-2 rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">{item.count}</span>
        </span>
        {item.severity === "high" && <StatusChip tone="danger">Urgente</StatusChip>}
        {item.amountCents !== null && (
          <span className="text-sm text-muted-foreground tabular-nums">{formatAmountCents(item.amountCents)}</span>
        )}
        <span className="text-sm text-muted-foreground">Ver ›</span>
      </Link>
      {item.details.length > 0 && (
        <ul className="mt-0.5 space-y-0.5 text-xs text-muted-foreground">
          {item.details.map((d, i) => (
            <li key={`${d.label}-${i}`} className="flex flex-wrap items-baseline gap-x-3">
              {d.href ? (
                <Link href={d.href} className="underline underline-offset-2 pointer-fine:hover:decoration-2">
                  {d.label}
                </Link>
              ) : (
                <span>{d.label}</span>
              )}
              {d.date && <span>{formatDayKey(d.date, DAY)}</span>}
              {d.amountCents !== undefined && <span className="tabular-nums">{formatAmountCents(d.amountCents)}</span>}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
