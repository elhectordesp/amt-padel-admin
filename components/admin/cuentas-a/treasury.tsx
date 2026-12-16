"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { ArrowLeftRight, ClipboardCheck, Landmark } from "lucide-react";
import { ErrorState } from "@/components/admin/error-state";
import { Banner } from "@/components/ui/banner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PersonName } from "@/components/ui/person-name";
import { RowActions } from "@/components/ui/row-actions";
import { Skeleton } from "@/components/ui/skeleton";
import { Stat } from "@/components/ui/stat";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { formatAmountCents } from "@/lib/format";
import { treasuryQK, treasuryService, type PlaceBalance, type TreasurySummary } from "@/lib/services/treasury";
import { useClubAccess } from "@/lib/use-club-access";
import { formatDayKey } from "@/lib/utils/time-zone";
import { partnerAccountText, pendingSettlements, placeKey } from "@/lib/utils/treasury";
import { CountDialog, SettleDialog, TransferDialog } from "./treasury-dialogs";
import { CountsList, TransfersList } from "./treasury-lists";
import { TreasuryStatement } from "./treasury-statement";

const DAY: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" };

/**
 * «Cuentas» → «Tesorería»: dónde está el dinero del club (caja, banco y lo que
 * guardan los socios), cuánto hay en total, la cuenta de cada socio con el
 * club, «Mover dinero», «Cuadrar» contra lo que hay de verdad, el extracto y
 * los traspasos y cuadres apuntados. Un socio de baja con saldo se salda desde
 * su fila («Saldar ahora»). Se monta solo con la tesorería encendida y con
 * `accounts` (lo decide quien la monta). Los saldos los calcula el back; aquí
 * no se guarda nada aparte.
 */
export function Treasury({ clubId }: { clubId: string }) {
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

/** Sin fecha de inicio: qué es la tesorería y dónde se pone. */
function NotStarted() {
  return (
    <EmptyState
      kind="first-use"
      icon={Landmark}
      title="Todavía no llevas la tesorería"
      description={
        <>
          La tesorería dice dónde está el dinero del club: cuánto hay en la caja, cuánto en el banco y cuánto guarda cada
          socio. Parte de lo que ya cuenta el panel (cobros, apuntes, compras de la tienda y cierres de caja) y de los
          traspasos y cuadres que apuntes tú. Para empezar, pon el día desde el que quieres llevarla en Ajustes: ese día
          cuadrarás la caja y el banco con lo que hay de verdad.
        </>
      }
      action={
        <Link href="/mi-club/cuentas?tab=ajustes" className={buttonVariants({ variant: "primary", size: "md" })}>
          Ir a Ajustes
        </Link>
      }
    />
  );
}

type Dialog = { kind: "transfer" } | { kind: "count"; key: string } | { kind: "settle"; partnerId: string };

function Started({ clubId, summary }: { clubId: string; summary: TreasurySummary }) {
  const canWrite = useClubAccess().can("accounts", "write");
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [statementKey, setStatementKey] = useState("CASH");
  const activePartners = new Set(summary.partners.filter((p) => p.active).map((p) => p.partnerId));
  // Las tarjetas de «lo que guarda cada socio»: los de baja solo si aún guardan algo (y se pueden cuadrar para saldarlo)
  const held = summary.places.filter(
    (p) => p.place === "PARTNER_HELD" && (p.balanceCents !== 0 || activePartners.has(p.partnerId ?? "")),
  );
  const cash = summary.places.find((p) => p.place === "CASH");
  const bank = summary.places.find((p) => p.place === "BANK");
  const partners = summary.partners.filter((p) => p.active || p.accountCents !== 0 || p.heldCents !== 0);

  const openStatement = (key: string) => {
    setStatementKey(key);
    document.getElementById("tesoreria-extracto")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const openCount = (key: string) => setDialog({ kind: "count", key });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Desde el {formatDayKey(summary.startDate, { ...DAY, year: "numeric" })}. Saldos a hoy.
        </p>
        {canWrite && (
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" iconStart={ArrowLeftRight} onClick={() => setDialog({ kind: "transfer" })}>
              Mover dinero
            </Button>
            <Button variant="secondary" iconStart={ClipboardCheck} onClick={() => openCount("CASH")}>
              Cuadrar
            </Button>
          </div>
        )}
      </div>

      {summary.unplaced.count > 0 && (
        <Banner tone="warning" title="Dinero sin lugar">
          Hay {summary.unplaced.count} {summary.unplaced.count === 1 ? "movimiento" : "movimientos"} sin lugar
          ({formatAmountCents(summary.unplaced.cents)}) que no suman en ninguna parte: cobros con «Otro», apuntes con la
          forma de pago sin saber o compras de la tienda sin «Pagado con». Se ven en «Requiere atención», en Resumen.
        </Banner>
      )}

      <section aria-label="Saldos" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {cash && <PlaceCard place={cash} warnUncounted canWrite={canWrite} onCount={openCount} onStatement={openStatement} />}
        {bank && <PlaceCard place={bank} warnUncounted canWrite={canWrite} onCount={openCount} onStatement={openStatement} />}
        {held.map((p) => (
          <PlaceCard key={placeKey(p)} place={p} canWrite={canWrite} onCount={openCount} onStatement={openStatement} />
        ))}
        <Stat
          label="Fondo (no se reparte)"
          value={formatAmountCents(summary.fundCents)}
          hint="Está dentro de la caja y el banco, pero no se reparte entre los socios. Se marca en las categorías de Ajustes."
        />
        <Stat
          tone="primary"
          label="Total del club"
          value={formatAmountCents(summary.totalCents)}
          hint="Caja, banco y lo que guardan los socios. La cuenta de cada socio va aparte."
        />
      </section>

      {partners.length > 0 && (
        <section aria-label="Cuentas de los socios" className="space-y-3">
          <h3 className="text-base font-semibold">Cuentas de los socios</h3>
          <Table label="Cuentas de los socios">
            <Table.Head>
              <Table.Col primary>Socio</Table.Col>
              <Table.Col>Su cuenta con el club</Table.Col>
              <Table.Col actions>Acciones</Table.Col>
            </Table.Head>
            {partners.map((p) => {
              const key = placeKey({ place: "PARTNER_ACCOUNT", partnerId: p.partnerId });
              // De baja con saldo: se puede saldar y, si su cuenta no está a cero, cuadrar
              const toSettle = p.active ? [] : pendingSettlements(p);
              const canCount = canWrite && (p.active || p.accountCents !== 0);
              const statement = (
                <Button size="sm" variant="secondary" aria-label={`Extracto de ${p.name}`} onClick={() => openStatement(key)}>
                  Extracto
                </Button>
              );
              const count = { label: "Cuadrar", icon: ClipboardCheck, onSelect: () => openCount(key) };
              return (
                <Table.Row key={p.partnerId}>
                  <Table.Cell>
                    <span className="flex flex-wrap items-center gap-2">
                      <PersonName person={{ name: p.name, inactive: !p.active }} show={["inactive"]} />
                      {toSettle.length > 0 && <StatusChip tone="warning">Pendiente de saldar</StatusChip>}
                    </span>
                  </Table.Cell>
                  <Table.Cell>
                    {toSettle.length > 0 ? toSettle.map((i) => i.text).join(" · ") : partnerAccountText(p.accountCents)}
                  </Table.Cell>
                  <Table.Cell>
                    {canWrite && toSettle.length > 0 ? (
                      <RowActions
                        menuLabel={`Más acciones de ${p.name}`}
                        primary={
                          <Button
                            size="sm"
                            variant="secondary"
                            aria-label={`Saldar ahora a ${p.name}`}
                            onClick={() => setDialog({ kind: "settle", partnerId: p.partnerId })}
                          >
                            Saldar ahora
                          </Button>
                        }
                        items={[
                          { label: "Extracto", onSelect: () => openStatement(key) },
                          ...(canCount ? [count] : []),
                        ]}
                      />
                    ) : (
                      <RowActions
                        menuLabel={`Más acciones de ${p.name}`}
                        primary={statement}
                        items={canCount ? [count] : []}
                      />
                    )}
                  </Table.Cell>
                </Table.Row>
              );
            })}
          </Table>
        </section>
      )}

      <div id="tesoreria-extracto" className="scroll-mt-4">
        <TreasuryStatement clubId={clubId} summary={summary} placeKeyValue={statementKey} onPlaceChange={setStatementKey} />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <TransfersList clubId={clubId} canWrite={canWrite} />
        <CountsList clubId={clubId} canWrite={canWrite} />
      </div>

      {dialog?.kind === "transfer" && <TransferDialog clubId={clubId} summary={summary} onClose={() => setDialog(null)} />}
      {dialog?.kind === "count" && (
        <CountDialog clubId={clubId} summary={summary} initialKey={dialog.key} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === "settle" && (
        <SettleDialog clubId={clubId} summary={summary} partnerId={dialog.partnerId} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}

function PlaceCard({ place, warnUncounted = false, canWrite, onCount, onStatement }: {
  place:          PlaceBalance;
  /** Caja y banco: sin ningún cuadre, se avisa. */
  warnUncounted?: boolean;
  canWrite:       boolean;
  onCount:        (key: string) => void;
  onStatement:    (key: string) => void;
}) {
  const key = placeKey(place);
  const last = place.lastCount;
  return (
    <Card
      className="flex flex-col"
      footer={
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" aria-label={`Extracto de ${place.label}`} onClick={() => onStatement(key)}>
            Extracto
          </Button>
          {canWrite && (
            <Button size="sm" variant="secondary" aria-label={`Cuadrar ${place.label}`} onClick={() => onCount(key)}>
              Cuadrar
            </Button>
          )}
        </div>
      }
    >
      <p className="text-sm font-medium text-muted-foreground">{place.label}</p>
      <p className={`mt-1 text-2xl font-bold tracking-[-0.02em] tabular-nums ${place.balanceCents < 0 ? "text-danger" : ""}`}>
        {formatAmountCents(place.balanceCents)}
      </p>
      <p className={`mt-1 text-xs ${!last && warnUncounted ? "text-warning" : "text-muted-foreground"}`}>
        {last
          ? `Último cuadre: hasta el ${formatDayKey(last.upTo, DAY)}, ${formatAmountCents(last.countedCents)}`
          : warnUncounted ? "Sin cuadrar: cuenta lo que hay de verdad" : "Sin cuadrar"}
      </p>
    </Card>
  );
}
