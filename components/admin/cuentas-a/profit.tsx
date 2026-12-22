"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { Trash2, Users } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { Banner } from "@/components/ui/banner";
import { Button, IconButton, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { PersonName } from "@/components/ui/person-name";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table } from "@/components/ui/table";
import { formatAmountCents } from "@/lib/format";
import {
  profitQK, profitService, type ProfitMonth, type ProfitShareRow, type ProfitSummary,
} from "@/lib/services/profit";
import { invalidateTreasury, treasuryQK, treasuryService, type PartnerTreasury, type TreasurySummary } from "@/lib/services/treasury";
import { toast } from "@/lib/toast";
import { useClubAccess } from "@/lib/use-club-access";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import { availableRows, canShare, monthLabel, monthPartners, partnerLabel, profitYears } from "@/lib/utils/profit";
import { formatDayKey } from "@/lib/utils/time-zone";
import { LIST_PREVIEW, partnerAccountText, placeKey, signedCents } from "@/lib/utils/treasury";
import { Partners } from "./partners";
import { ProfitShareDialog } from "./profit-share-dialog";
import { TransferDialog } from "./treasury-dialogs";
import { ShowMore } from "./treasury-lists";
import { TreasuryStatement } from "./treasury-statement";

const DAY: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };

/**
 * «Cuentas» → «Socios y reparto»: cada socio con lo que guarda y su cuenta con
 * el club, el dinero que se puede repartir con cada resta a la vista, el
 * beneficio de cada mes con la parte, lo repartido y lo pendiente de cada
 * socio, «Repartir» en los meses acabados, la lista de repartos con borrar y,
 * debajo, los socios del club (alta, baja y partes del reparto). Se monta solo
 * con la tesorería encendida y con `accounts`. Todo lo calcula el back.
 */
export function Profit({ clubId }: { clubId: string }) {
  const summary = useQuery({
    queryKey: treasuryQK.summary(clubId),
    queryFn: () => treasuryService.summary(clubId),
  });

  if (summary.isError) {
    return <ErrorState title="No se pudo cargar la tesorería" onRetry={() => void summary.refetch()} />;
  }
  if (!summary.data) return <Skeleton variant="block" />;
  if (!summary.data.started) return <NotStarted />;
  return <Started clubId={clubId} summary={summary.data} />;
}

/** Sin fecha de inicio de la tesorería no hay beneficio que repartir. */
function NotStarted() {
  return (
    <EmptyState
      kind="first-use"
      icon={Users}
      title="Todavía no hay nada que repartir"
      description="Aquí se reparte entre los socios el beneficio de cada mes. Para empezar, pon en Ajustes el día desde el que quieres llevar la tesorería: sin ese día no se sabe cuánto dinero hay."
      action={
        <Link href="/mi-club/cuentas?tab=ajustes" className={buttonVariants({ variant: "primary", size: "md" })}>
          Ir a Ajustes
        </Link>
      }
    />
  );
}

type Dialog = { kind: "move"; partnerId: string } | { kind: "share"; month: ProfitMonth };

function Started({ clubId, summary }: { clubId: string; summary: TreasurySummary }) {
  const canWrite = useClubAccess().can("accounts", "write");
  const years = profitYears(summary.startDate, summary.today);
  const [year, setYear] = useState(summary.today.slice(0, 4));
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const activeIds = new Set(summary.partners.filter((p) => p.active).map((p) => p.partnerId));
  const partners = summary.partners.filter((p) => p.active || p.accountCents !== 0 || p.heldCents !== 0);
  const [statementKey, setStatementKey] = useState(
    placeKey({ place: "PARTNER_ACCOUNT", partnerId: partners[0]?.partnerId ?? null }),
  );

  const profit = useQuery({
    queryKey: profitQK.summary(clubId, year),
    queryFn: () => profitService.summary(clubId, year),
  });
  const shares = useQuery({
    queryKey: profitQK.shares(clubId, year),
    queryFn: () => profitService.shares.list(clubId, year),
  });
  const sharesRows = shares.data?.started ? shares.data.shares : [];

  const openStatement = (key: string) => {
    setStatementKey(key);
    document.getElementById("socios-extracto")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const goToShares = () => document.getElementById("socios-partes")?.scrollIntoView({ behavior: "smooth", block: "start" });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Desde el {formatDayKey(summary.startDate, DAY)}. Los meses se reparten cuando acaban.
        </p>
        {years.length > 1 && (
          <div className="w-32">
            <Field label="Año">
              <Select value={year} onChange={(e) => setYear(e.target.value)} options={years.map((y) => ({ value: y, label: y }))} />
            </Field>
          </div>
        )}
      </div>

      {profit.isError ? (
        <ErrorState title="No se pudo cargar el reparto" onRetry={() => void profit.refetch()} />
      ) : !profit.data ? (
        <Skeleton variant="table" rows={4} />
      ) : !profit.data.started ? (
        <NotStarted />
      ) : (
        <>
          {profit.data.warnings.length > 0 && (
            <Banner
              tone="warning"
              action={!profit.data.sharesValid ? (
                <Button size="sm" variant="secondary" onClick={goToShares}>Fijar las partes</Button>
              ) : undefined}
            >
              <div className="space-y-1">
                {profit.data.warnings.map((w) => <p key={w}>{w}</p>)}
              </div>
            </Banner>
          )}

          <PartnerCards
            partners={partners}
            canWrite={canWrite}
            activeIds={activeIds}
            shares={sharesRows}
            year={year}
            onStatement={openStatement}
            onMove={(partnerId) => setDialog({ kind: "move", partnerId })}
          />
          <Available data={profit.data} />
          <MonthsTable
            data={profit.data}
            canWrite={canWrite}
            onShare={(month) => setDialog({ kind: "share", month })}
          />
        </>
      )}

      <SharesList
        clubId={clubId}
        rows={sharesRows}
        canWrite={canWrite}
        isPending={shares.isPending}
        isError={shares.isError}
        onRetry={() => void shares.refetch()}
      />

      <Partners clubId={clubId} treasuryOn />

      {partners.length > 0 && (
        <div id="socios-extracto" className="scroll-mt-4">
          <TreasuryStatement clubId={clubId} summary={summary} placeKeyValue={statementKey} onPlaceChange={setStatementKey} />
        </div>
      )}

      {dialog?.kind === "move" && (
        <TransferDialog clubId={clubId} summary={summary} partnerId={dialog.partnerId} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === "share" && profit.data?.started && (
        <ProfitShareDialog
          clubId={clubId}
          summary={summary}
          month={dialog.month}
          availableCents={profit.data.available.availableCents}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}

function PartnerCards({ partners, canWrite, activeIds, shares, year, onStatement, onMove }: {
  partners:    PartnerTreasury[];
  canWrite:    boolean;
  activeIds:   ReadonlySet<string>;
  shares:      ProfitShareRow[];
  year:        string;
  onStatement: (key: string) => void;
  onMove:      (partnerId: string) => void;
}) {
  if (partners.length === 0) {
    return (
      <EmptyState
        kind="first-use"
        icon={Users}
        title="Todavía no hay socios"
        description="Añádelos más abajo, en «Socios del club»."
      />
    );
  }
  return (
    <section aria-label="Socios" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {partners.map((p) => {
        const shared = shares.filter((s) => s.partnerId === p.partnerId).reduce((t, s) => t + s.amountCents, 0);
        return (
          <div key={p.partnerId} role="group" aria-label={p.name}>
            <Card
              className="h-full"
              footer={
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    aria-label={`Extracto de ${p.name}`}
                    onClick={() => onStatement(placeKey({ place: "PARTNER_ACCOUNT", partnerId: p.partnerId }))}
                  >
                    Extracto
                  </Button>
                  {canWrite && activeIds.has(p.partnerId) && (
                    <Button size="sm" variant="secondary" aria-label={`Mover dinero de ${p.name}`} onClick={() => onMove(p.partnerId)}>
                      Mover dinero
                    </Button>
                  )}
                </div>
              }
            >
              <PersonName person={{ name: p.name, inactive: !activeIds.has(p.partnerId) }} show={["inactive"]} />
              <p className="mt-2 text-2xl font-bold tracking-[-0.02em] tabular-nums">{formatAmountCents(p.heldCents)}</p>
              <p className="text-xs text-muted-foreground">Efectivo del club que guarda</p>
              <p className="mt-2 text-sm">{partnerAccountText(p.accountCents)}</p>
              <p className="text-xs text-muted-foreground">Repartido en {year}: {formatAmountCents(shared)}</p>
            </Card>
          </div>
        );
      })}
    </section>
  );
}

function Available({ data }: { data: ProfitSummary }) {
  const a = data.available;
  return (
    <section aria-label="Dinero disponible" className="space-y-3">
      <h3 className="text-base font-semibold">Dinero disponible para repartir</h3>
      <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
        {availableRows(a).map((r) => (
          <li key={r.key} className="flex items-start justify-between gap-3 px-4 py-2.5 text-sm">
            <span>
              {r.label}
              {r.hint && <span className="block text-xs text-muted-foreground">{r.hint}</span>}
            </span>
            <span className={`tabular-nums ${r.cents < 0 ? "text-muted-foreground" : ""}`}>{signedCents(r.cents)}</span>
          </li>
        ))}
        <li className="flex items-center justify-between gap-3 bg-primary-soft px-4 py-3 font-semibold text-primary-strong">
          <span>Disponible</span>
          <span className={`text-lg tabular-nums ${a.availableCents < 0 ? "text-danger" : ""}`}>{formatAmountCents(a.availableCents)}</span>
        </li>
      </ul>
    </section>
  );
}

function MonthsTable({ data, canWrite, onShare }: {
  data:     ProfitSummary;
  canWrite: boolean;
  onShare:  (month: ProfitMonth) => void;
}) {
  const people = monthPartners(data.months);
  // El mes más reciente, arriba
  const months = [...data.months].reverse();
  const blocked = !data.sharesValid || data.available.availableCents <= 0;
  if (months.length === 0) {
    return <p className="text-sm text-muted-foreground">Este año no tiene meses con la tesorería empezada.</p>;
  }
  return (
    <section aria-label="Beneficio por meses" className="space-y-3">
      <h3 className="text-base font-semibold">Beneficio por meses</h3>
      <Table label="Beneficio por meses">
        <Table.Head>
          <Table.Col primary>Mes</Table.Col>
          <Table.Col numeric>Resultado</Table.Col>
          {people.map((p) => <Table.Col key={p.partnerId}>{partnerLabel(p)}</Table.Col>)}
          {canWrite && <Table.Col actions>Repartir</Table.Col>}
        </Table.Head>
        {months.map((m) => (
          <Table.Row key={m.period}>
            <Table.Cell>
              <span className="font-semibold capitalize">{monthLabel(m.period)}</span>
              {!m.ended && <span className="block text-xs font-normal text-muted-foreground">En curso</span>}
            </Table.Cell>
            <Table.Cell>
              <span className={m.resultCents < 0 ? "text-danger" : ""}>{signedCents(m.resultCents)}</span>
            </Table.Cell>
            {people.map((p) => {
              const part = m.parts.find((x) => x.partnerId === p.partnerId);
              if (!part) return <Table.Cell key={p.partnerId}>—</Table.Cell>;
              return (
                <Table.Cell key={p.partnerId}>
                  <span className="block font-semibold tabular-nums">{formatAmountCents(part.pendingCents)}</span>
                  <span className="block text-xs text-muted-foreground tabular-nums">
                    de {formatAmountCents(part.partCents)} · repartido {formatAmountCents(part.sharedCents)}
                  </span>
                  {part.overSharedCents > 0 && (
                    <span className="block text-xs text-warning tabular-nums">
                      Repartido de más: {formatAmountCents(part.overSharedCents)}
                    </span>
                  )}
                </Table.Cell>
              );
            })}
            {canWrite && (
              <Table.Cell>
                {canShare(m) && (
                  <Button
                    size="sm"
                    variant="secondary"
                    aria-label={`Repartir ${monthLabel(m.period)}`}
                    disabled={blocked}
                    onClick={() => onShare(m)}
                  >
                    Repartir
                  </Button>
                )}
              </Table.Cell>
            )}
          </Table.Row>
        ))}
      </Table>
      <p className="text-xs text-muted-foreground">
        En cada socio: lo que le queda por cobrar del mes, de lo que le toca, y lo ya repartido. Un mes con pérdidas reparte 0 y no se compensa con otros.
      </p>
    </section>
  );
}

function SharesList({ clubId, rows, canWrite, isPending, isError, onRetry }: {
  clubId:    string;
  rows:      ProfitShareRow[];
  canWrite:  boolean;
  isPending: boolean;
  isError:   boolean;
  onRetry:   () => void;
}) {
  const qc = useQueryClient();
  const [all, setAll] = useState(false);
  const [deleting, setDeleting] = useState<ProfitShareRow | null>(null);
  const remove = useMutation({
    mutationFn: (r: ProfitShareRow) => profitService.shares.remove(clubId, r.id),
    onSuccess: () => {
      setDeleting(null);
      toast.success("Reparto borrado");
      invalidateTreasury(qc, clubId);
    },
    onError: (err: unknown) => {
      setDeleting(null);
      toast.error(accountsErrorText(err));
    },
  });
  const shown = all ? rows : rows.slice(0, LIST_PREVIEW);

  return (
    <section aria-label="Repartos" className="space-y-3">
      <h3 className="text-base font-semibold">Repartos apuntados</h3>
      {isError ? (
        <ErrorState title="No se pudieron cargar los repartos" onRetry={onRetry} />
      ) : isPending ? (
        <Skeleton variant="table" rows={3} />
      ) : rows.length === 0 ? (
        <EmptyState
          kind="first-use"
          title="Todavía no hay repartos este año"
          description="Cuando un mes acabe con beneficio, pulsa «Repartir» en su fila."
        />
      ) : (
        <Table label="Repartos apuntados">
          <Table.Head>
            <Table.Col primary>Socio</Table.Col>
            <Table.Col numeric>Importe</Table.Col>
            <Table.Col>Reparto de</Table.Col>
            <Table.Col priority={2}>Día</Table.Col>
            <Table.Col priority={2}>Sale de</Table.Col>
            <Table.Col priority={3}>Apuntado por</Table.Col>
            {canWrite && <Table.Col actions>Acciones</Table.Col>}
          </Table.Head>
          {shown.map((r) => (
            <Table.Row key={r.id}>
              <Table.Cell>
                <span className="font-semibold">{r.partnerName}</span>
                {r.note && <span className="block text-xs font-normal text-muted-foreground">{r.note}</span>}
              </Table.Cell>
              <Table.Cell>{formatAmountCents(r.amountCents)}</Table.Cell>
              <Table.Cell><span className="capitalize">{monthLabel(r.period)}</span></Table.Cell>
              <Table.Cell>{formatDayKey(r.date, DAY)}</Table.Cell>
              <Table.Cell>{r.fromPlace === "BANK" ? "Banco" : "Caja"}</Table.Cell>
              <Table.Cell>{r.createdByName}</Table.Cell>
              {canWrite && (
                <Table.Cell>
                  <IconButton
                    label={`Borrar el reparto de ${formatAmountCents(r.amountCents)} a ${r.partnerName} del ${formatDayKey(r.date, DAY)}`}
                    icon={Trash2}
                    size="sm"
                    onClick={() => setDeleting(r)}
                  />
                </Table.Cell>
              )}
            </Table.Row>
          ))}
        </Table>
      )}
      <ShowMore total={rows.length} all={all} onToggle={() => setAll((v) => !v)} />
      <ConfirmModal
        open={deleting !== null}
        danger
        title="Borrar el reparto"
        description={
          deleting
            ? `Se borra el reparto de ${formatAmountCents(deleting.amountCents)} a ${deleting.partnerName} (${monthLabel(deleting.period)}). Ese importe vuelve a quedar pendiente y el dinero vuelve a ${deleting.fromPlace === "BANK" ? "el banco" : "la caja"}.`
            : ""
        }
        confirmLabel="Borrar reparto"
        loading={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </section>
  );
}
