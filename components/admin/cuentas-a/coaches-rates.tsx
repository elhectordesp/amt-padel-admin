"use client";

import { useId, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { InlineError } from "@/components/admin/cuentas-a/ledger-form-parts";
import { Banner } from "@/components/ui/banner";
import { Button, IconButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { MoneyInput } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table } from "@/components/ui/table";
import { formatAmountCents } from "@/lib/format";
import { coachesQK, coachesService, type CoachMonth, type CoachRate } from "@/lib/services/coaches";
import { toast } from "@/lib/toast";
import { useLeaveGuard } from "@/lib/use-leave-guard";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import { isDayKey } from "@/lib/utils/ledger";
import { eurosToCents } from "@/lib/utils/payment-methods";
import { formatDayKey } from "@/lib/utils/time-zone";

const LONG_DAY: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };

/**
 * «Tarifas por hora»: una del club para todos, con histórico, y, si se quiere, una
 * propia por entrenador. Cada clase se paga con la vigente el día en que se dio.
 * Guardar con el mismo día actualiza; borrar una tarifa pide confirmar porque
 * cambia lo que se devenga de los meses afectados.
 */
export function CoachRates({
  clubId, coaches, today, onChange,
}: { clubId: string; coaches: CoachMonth[]; today: string; onChange: () => void }) {
  const baseId = useId();
  const [coachId, setCoachId] = useState("");
  const [validFrom, setValidFrom] = useState(today);
  const [price, setPrice] = useState("");
  const [touched, setTouched] = useState(false);
  const [deleting, setDeleting] = useState<CoachRate | null>(null);
  const rates = useQuery({
    queryKey: coachesQK.rates(clubId),
    queryFn: () => coachesService.rates.list(clubId),
  });
  const cents = eurosToCents(price);
  const errors = {
    validFrom: isDayKey(validFrom) ? undefined : "Elige un día válido",
    price: cents !== null && cents <= 100_000 ? undefined : "Escribe una tarifa válida, de 0 a 1.000 € la hora (por ejemplo 12,50)",
  };
  const leaveGuard = useLeaveGuard(price !== "", "La tarifa no se ha guardado.");
  const save = useMutation({
    mutationFn: () =>
      coachesService.rates.save(clubId, { coachStaffId: coachId || null, validFrom, hourlyCents: cents as number }),
    onSuccess: () => {
      toast.success("Tarifa guardada");
      setPrice("");
      setTouched(false);
      onChange();
    },
    onError: (err: unknown) => toast.error(accountsErrorText(err)),
  });
  const remove = useMutation({
    mutationFn: (r: CoachRate) => coachesService.rates.remove(clubId, r.id),
    onSuccess: () => {
      setDeleting(null);
      toast.success("Tarifa borrada");
      onChange();
    },
    onError: (err: unknown) => {
      setDeleting(null);
      toast.error(accountsErrorText(err));
    },
  });

  const submit = () => {
    if (save.isPending) return;
    setTouched(true);
    const first = (["validFrom", "price"] as const).find((k) => errors[k]);
    if (first) {
      document.getElementById(`${baseId}-${first}`)?.focus();
      return;
    }
    save.mutate();
  };
  const shown = touched ? errors : ({} as Partial<typeof errors>);

  const club = (rates.data ?? []).filter((r) => r.coachStaffId === null);
  const own = (rates.data ?? []).filter((r) => r.coachStaffId !== null);
  const missing = coaches.filter((c) => c.missingRate);

  const ratesTable = (list: CoachRate[], label: string, title: string) => (
    <Table label={label} title={title}>
      <Table.Head>
        <Table.Col primary>{title === "Del club" ? "Tarifa" : "Entrenador"}</Table.Col>
        <Table.Col numeric>Por hora</Table.Col>
        <Table.Col actions>Acciones</Table.Col>
      </Table.Head>
      {list.map((r) => (
        <Table.Row key={r.id}>
          <Table.Cell>
            <span className="block text-sm font-semibold">{r.coachName ?? "Todo el club"}</span>
            <span className="block text-xs text-muted-foreground">desde el {formatDayKey(r.validFrom, LONG_DAY)}</span>
          </Table.Cell>
          <Table.Cell>{formatAmountCents(r.hourlyCents)}/h</Table.Cell>
          <Table.Cell>
            <IconButton label={`Borrar la tarifa de ${r.validFrom}`} icon={Trash2} size="sm" onClick={() => setDeleting(r)} />
          </Table.Cell>
        </Table.Row>
      ))}
    </Table>
  );

  return (
    <section aria-label="Tarifas">
      <Card title="Tarifas por hora">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Una del club para todos, con histórico, y, si quieres, una propia por entrenador. Cada clase se paga con la
            tarifa vigente el día en que se dio.
          </p>
          {missing.length > 0 && (
            <Banner tone="warning">
              Falta la tarifa de {missing.map((m) => m.name).join(", ")}: sus clases sin tarifa cuestan 0 hasta que la pongas.
            </Banner>
          )}
          {rates.isPending ? (
            <Skeleton variant="table" rows={2} />
          ) : rates.isError ? (
            <ErrorState title="No se pudieron cargar las tarifas" onRetry={() => void rates.refetch()} />
          ) : (
            <>
              {club.length === 0 ? (
                <p className="text-sm text-muted-foreground">Sin tarifa del club.</p>
              ) : (
                ratesTable(club, "Tarifas del club", "Del club")
              )}
              {own.length > 0 && ratesTable(own, "Tarifas por entrenador", "Por entrenador")}
            </>
          )}
          <form
            noValidate
            className="grid grid-cols-1 gap-3 sm:grid-cols-4 sm:items-start"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <Field label="Para">
              <Select
                value={coachId}
                onChange={(e) => setCoachId(e.target.value)}
                options={[{ value: "", label: "Todo el club" }, ...coaches.map((c) => ({ value: c.coachStaffId, label: c.name }))]}
              />
            </Field>
            <div>
              <DateField
                id={`${baseId}-validFrom`}
                label="Vale desde"
                value={validFrom}
                onChange={setValidFrom}
                aria-describedby={shown.validFrom ? `${baseId}-validFrom-error` : undefined}
              />
              {shown.validFrom && <InlineError id={`${baseId}-validFrom-error`}>{shown.validFrom}</InlineError>}
            </div>
            <Field label="€ por hora" id={`${baseId}-price`} error={shown.price}>
              <MoneyInput value={price} onValueChange={setPrice} />
            </Field>
            <div className="sm:pt-[1.625rem]">
              <Button type="submit" loading={save.isPending} loadingLabel="Guardando…">
                Guardar tarifa
              </Button>
            </div>
          </form>
        </div>
      </Card>
      {leaveGuard}
      <ConfirmModal
        open={!!deleting}
        title="¿Borrar esta tarifa?"
        description={
          deleting
            ? `Se borra la tarifa de ${deleting.coachName ?? "todo el club"} desde el ${formatDayKey(deleting.validFrom, LONG_DAY)}. Las clases que dependían de ella pasan a la tarifa anterior, o a 0 si no hay otra.`
            : ""
        }
        confirmLabel="Borrar tarifa"
        danger
        loading={remove.isPending}
        onClose={() => { if (!remove.isPending) setDeleting(null); }}
        onConfirm={() => { if (deleting) remove.mutate(deleting); }}
      />
    </section>
  );
}
