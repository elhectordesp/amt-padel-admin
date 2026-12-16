"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ErrorState } from "@/components/admin/error-state";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table } from "@/components/ui/table";
import { accountsQK, accountsService, type ClubPartner } from "@/lib/services/accounts";
import { profitQK, profitService, type PartnerShareSet, type PartnerSharesRead } from "@/lib/services/profit";
import { invalidateTreasury } from "@/lib/services/treasury";
import { toast } from "@/lib/toast";
import { useClubAccess } from "@/lib/use-club-access";
import { useClubTimeZone } from "@/lib/use-club-time-zone";
import { useLeaveGuard } from "@/lib/use-leave-guard";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import {
  bpsToPercentText, defaultSharesMonth, equalShares, monthLabel, partnerLabel, percentTextToBps, sharesMonthProblem, sharesProblem,
} from "@/lib/utils/profit";
import { zonedDayKey } from "@/lib/utils/time-zone";

type Mode = "equal" | "percent";

/**
 * «Reparto entre los socios»: las partes del beneficio de los socios activos, «A
 * partes iguales» o con porcentajes que suman 100 %. Cada juego de partes vale
 * desde un mes («Desde el mes») hasta que otro empieza, así que cambiar las
 * partes no toca los meses ya repartidos: solo se puede empezar después del
 * último mes con repartos. Debajo, los juegos de antes. Con cambios sin guardar,
 * salir pregunta antes.
 */
export function PartnerShares({ clubId }: { clubId: string }) {
  const shares = useQuery({
    queryKey: profitQK.partnerShares(clubId),
    queryFn: () => profitService.partnerShares.get(clubId),
  });
  const partners = useQuery({
    queryKey: accountsQK.partners(clubId),
    queryFn: () => accountsService.partners.list(clubId),
  });
  const { timeZone } = useClubTimeZone(clubId);

  if (shares.isError || partners.isError) {
    return (
      <ErrorState
        title="No se pudieron cargar las partes de los socios"
        onRetry={() => {
          void shares.refetch();
          void partners.refetch();
        }}
      />
    );
  }
  if (!shares.data || !partners.data || !timeZone) return <Skeleton variant="block" />;
  const active = partners.data.filter((p) => p.active);
  const currentMonth = zonedDayKey(new Date(), timeZone).slice(0, 7);
  const setsKey = shares.data.sets.map((s) => `${s.fromMonth}:${s.shares.map((x) => x.shareBps).join("/")}`).join(",");

  return (
    <section id="socios-partes" aria-label="Reparto entre los socios" className="scroll-mt-4 space-y-4">
      <h3 className="text-base font-semibold">Reparto entre los socios</h3>
      {active.length === 0 ? (
        <p className="text-sm text-muted-foreground">Añade al menos un socio activo para repartir el beneficio.</p>
      ) : (
        // Con otros juegos guardados, el formulario vuelve a empezar
        <SharesForm
          key={`${shares.data.lockedUntil ?? "-"}|${setsKey}|${active.map((p) => p.id).join(",")}`}
          clubId={clubId}
          partners={active}
          data={shares.data}
          currentMonth={currentMonth}
        />
      )}
      <PreviousSets sets={shares.data.sets} />
    </section>
  );
}

function SharesForm({ clubId, partners, data, currentMonth }: {
  clubId:       string;
  partners:     ClubPartner[];
  data:         PartnerSharesRead;
  currentMonth: string;
}) {
  const qc = useQueryClient();
  const canWrite = useClubAccess().can("accounts", "write");
  // Se parte del juego más reciente: sus porcentajes para los socios que siguen, o «a partes iguales» si no hay ninguno
  const latest = data.sets[data.sets.length - 1];
  const latestBps = new Map(latest?.shares.map((s) => [s.partnerId, s.shareBps]));
  const [initial] = useState(() => ({
    fromMonth: defaultSharesMonth(data.lockedUntil, currentMonth),
    mode: (latest ? "percent" : "equal") as Mode,
    texts: Object.fromEntries(
      partners.map((p) => [p.id, latestBps.has(p.id) ? bpsToPercentText(latestBps.get(p.id) as number) : ""]),
    ) as Record<string, string>,
  }));
  const [fromMonth, setFromMonth] = useState(initial.fromMonth);
  const [mode, setMode] = useState<Mode>(initial.mode);
  const [texts, setTexts] = useState<Record<string, string>>(initial.texts);
  const equal = mode === "equal";

  const monthError = sharesMonthProblem(fromMonth, data.lockedUntil);
  const percentError = equal ? null : sharesProblem(partners.map((p) => texts[p.id] ?? ""));
  const replaces = monthError === null && data.sets.some((s) => s.fromMonth === fromMonth);
  const equalBps = equalShares(partners.length);
  const invalid = monthError !== null || percentError !== null;
  const dirty =
    fromMonth !== initial.fromMonth || mode !== initial.mode || partners.some((p) => (texts[p.id] ?? "") !== (initial.texts[p.id] ?? ""));
  const leaveGuard = useLeaveGuard(dirty, "Si sales ahora, las partes que no hayas guardado se perderán.");

  const save = useMutation({
    mutationFn: () =>
      profitService.partnerShares.set(clubId, {
        fromMonth,
        shares: partners.map((p, i) => ({
          partnerId: p.id,
          shareBps: equal ? equalBps[i] : percentTextToBps(texts[p.id] ?? "") ?? 0,
        })),
      }),
    onSuccess: () => {
      invalidateTreasury(qc, clubId);
      void qc.invalidateQueries({ queryKey: profitQK.partnerShares(clubId) });
      void qc.invalidateQueries({ queryKey: profitQK.current(clubId) });
      toast.success("Partes guardadas");
    },
    onError: (err: unknown) => toast.error(accountsErrorText(err)),
  });

  return (
    <Card>
      {leaveGuard}
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!invalid && canWrite) save.mutate();
        }}
      >
        <div className="max-w-xs">
          <Field
            label="Desde el mes"
            error={monthError ?? undefined}
            hint={data.lockedUntil ? `Ya hay repartos hasta ${monthLabel(data.lockedUntil)}: las partes de esos meses no se pueden cambiar.` : undefined}
          >
            <Input
              type="month"
              placeholder="AAAA-MM"
              min={data.lockedUntil ? defaultSharesMonth(data.lockedUntil, currentMonth) : undefined}
              value={fromMonth}
              disabled={!canWrite}
              onChange={(e) => setFromMonth(e.target.value)}
            />
          </Field>
        </div>
        {replaces && (
          <Banner tone="warning">Ya hay unas partes desde {monthLabel(fromMonth)}: al guardar se sustituyen.</Banner>
        )}

        <ChoiceCards
          label="Cómo se reparte el beneficio"
          value={mode}
          onValueChange={setMode}
          disabled={!canWrite}
          options={[
            {
              value: "equal",
              label: "A partes iguales",
              hint: partners.length > 1 ? equalSharesText(equalBps) : undefined,
            },
            { value: "percent", label: "Con porcentajes" },
          ]}
        />

        {!equal && (
          <Table label="Porcentajes de los socios">
            <Table.Head>
              <Table.Col primary>Socio</Table.Col>
              <Table.Col numeric>Porcentaje</Table.Col>
            </Table.Head>
            {partners.map((p) => (
              <Table.Row key={p.id}>
                <Table.Cell>{p.name}</Table.Cell>
                <Table.Cell>
                  <span className="inline-flex items-center gap-2">
                    <Input
                      type="text"
                      inputMode="decimal"
                      aria-label={`Porcentaje de ${p.name}`}
                      value={texts[p.id] ?? ""}
                      disabled={!canWrite}
                      onChange={(e) => setTexts((t) => ({ ...t, [p.id]: e.target.value }))}
                      className="w-24 text-right tabular-nums"
                    />
                    <span aria-hidden className="text-muted-foreground">%</span>
                  </span>
                </Table.Cell>
              </Table.Row>
            ))}
          </Table>
        )}
        {percentError && <p role="alert" className="text-sm text-danger">{percentError}</p>}
        <p className="text-xs text-muted-foreground">
          Cada mes con beneficio se reparte con las partes vigentes ese mes. Un mes con pérdidas reparte 0 y no se compensa con otros.
        </p>
        {canWrite && (
          <Button type="submit" variant="primary" loading={save.isPending} loadingLabel="Guardando…" disabled={invalid}>
            Guardar partes
          </Button>
        )}
      </form>
    </Card>
  );
}

/** «33,34 %, 33,33 %, 33,33 %» o, si todos valen lo mismo, «50 % cada uno». */
function equalSharesText(bps: number[]): string {
  const first = bps[0];
  if (bps.every((b) => b === first)) return `${bpsToPercentText(first)} % cada uno`;
  return bps.map((b) => `${bpsToPercentText(b)} %`).join(", ");
}

function PreviousSets({ sets }: { sets: PartnerShareSet[] }) {
  if (sets.length === 0) {
    return <p className="text-sm text-muted-foreground">Todavía no hay partes fijadas: sin ellas no se puede repartir.</p>;
  }
  return (
    <section aria-label="Partes anteriores" className="space-y-2">
      <h4 className="text-sm font-semibold text-muted-foreground">Partes fijadas</h4>
      <ul className="divide-y divide-border rounded-lg border border-border bg-card text-sm">
        {/* La más reciente, arriba */}
        {[...sets].reverse().map((s) => (
          <li key={s.fromMonth} className="px-3 py-2">
            <p className="font-semibold capitalize">Desde {monthLabel(s.fromMonth)}</p>
            <p className="text-xs text-muted-foreground">
              {s.shares.map((x) => `${partnerLabel(x)} ${bpsToPercentText(x.shareBps)} %`).join(" · ")}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
