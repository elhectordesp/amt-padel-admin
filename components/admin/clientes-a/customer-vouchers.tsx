"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import type { MenuItem } from "@/components/ui/menu";
import { RowActions } from "@/components/ui/row-actions";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { formatAmountCents } from "@/lib/format";
import {
  clubVouchersQK,
  clubVouchersService,
  type ClubVoucher,
  type ClubVoucherUse,
  type VoucherStatus,
} from "@/lib/services/club-vouchers";
import type { StatusTone } from "@/lib/status";
import { toast } from "@/lib/toast";
import { useClubAccess } from "@/lib/use-club-access";
import { useVoucherPayment } from "@/lib/use-voucher-payment";
import { lastManualUse, voucherActions, type VoucherActions } from "@/lib/utils/club-money-actions";
import { isMoneyConflict } from "@/lib/utils/money-conflict";
import { formatDayKey, formatInTimeZone } from "@/lib/utils/time-zone";
import {
  VOUCHER_ARCHIVED_HINT,
  VOUCHER_ARCHIVED_LABEL,
  VOUCHER_KIND_LABEL,
  VOUCHER_STATUS_LABEL,
  expiryLabel,
  voucherPaymentLabel,
  voucherRefundBlock,
} from "@/lib/utils/voucher";
import { CustomerPayDialog } from "./customer-pay-dialog";
import { VoucherCancelDialog } from "./voucher-cancel-dialog";
import { VoucherClassDialog } from "./voucher-class-dialog";

const DAY: Intl.DateTimeFormatOptions = { day: "numeric", month: "numeric", year: "numeric" };
const DAY_TIME: Intl.DateTimeFormatOptions = { ...DAY, hour: "2-digit", minute: "2-digit" };

/** El estado del bono: verde solo es «cobrado», que va en su propia columna. */
const STATUS_TONE: Record<VoucherStatus, StatusTone> = {
  ACTIVE: "neutral",
  EXHAUSTED: "neutral",
  EXPIRED: "warning",
  CANCELLED: "danger",
};

/** Qué cuentan las sesiones gastadas de cada tipo de bono. */
function usesTitle(kind: ClubVoucher["kind"]): string {
  if (kind === "PRIVATE_CLASS") return "Clases privadas cobradas";
  if (kind === "SCHOOL_CLASS") return "Clases gastadas";
  return "Reservas cobradas";
}

/** De qué bono es el cobro, para el aviso: «Bono 10» tal cual; si el nombre no empieza por «bono», «Bono 10 pistas». */
function voucherSubject(name: string): string {
  const trimmed = name.trim();
  return /^bono\b/i.test(trimmed) ? trimmed : `Bono ${trimmed}`;
}

/**
 * Bonos de un cliente del club, en su ficha (R2b, E6): su saldo («Quedan 7 de
 * 10»), su estado, su cobro, su caducidad y a qué reservas o clases se han ido
 * sus sesiones. Con la caja en escritura: «Cobrar» (con la ventana de cobro, la
 * guarda «solo si sigue sin cobrar» y «Deshacer» en el aviso), «Quitar el cobro»,
 * «Cancelar bono» con la devolución que decida el club y, en un bono de clases
 * de la escuela, «Apuntar una clase» y «Quitar la última clase». «Vender bono»
 * no vende aquí: llama a `onSell` y quien monta la sección abre la venta.
 *
 * Sin la caja en lectura (el rol no ve dinero), la sección no sale. Quien solo
 * lee, ve los bonos sin botones. Lo que se puede hacer con cada bono lo decide
 * `voucherActions`, como el back: recepción solo quita el cobro de hoy y un
 * bono archivado (más de 6 años) no se cobra ni se le quita el cobro, tampoco
 * el propietario. Un 409 de las guardas (otro aparato ha tocado el bono) recarga
 * y avisa con el mensaje del back.
 */
export function CustomerVouchers({
  clubId,
  customerId,
  timeZone,
  onSell,
}: {
  clubId: string;
  customerId: string;
  /** Zona horaria del club: sus fechas, la caducidad y «cobrado hoy» se leen en ella. */
  timeZone: string;
  /** «Vender bono»: abre la venta de bonos de este cliente. Sin permiso de caja en escritura, el botón no sale. */
  onSell: () => void;
}) {
  const { can, known } = useClubAccess();
  const canSeeCash = can("cash", "read");
  const canWrite = can("cash", "write");
  const canAccounts = can("accounts", "write");
  const payment = useVoucherPayment(clubId);

  const vouchers = useQuery({
    queryKey: clubVouchersQK.customer(clubId, customerId),
    queryFn: () => clubVouchersService.customer.list(clubId, customerId),
    // Sin saber aún los roles `can` lo concede todo: Torneos (sin caja) recibiría un 403
    enabled: known && canSeeCash,
  });

  const [collecting, setCollecting] = useState<ClubVoucher | null>(null);
  const [uncollecting, setUncollecting] = useState<ClubVoucher | null>(null);
  const [cancelling, setCancelling] = useState<ClubVoucher | null>(null);
  const [addingClass, setAddingClass] = useState<ClubVoucher | null>(null);

  // Quita el cobro que se veía al abrir la confirmación: si otro aparato lo ha cambiado, 409, se recarga y se cierra
  const unCollect = useMutation({
    mutationFn: (v: ClubVoucher) => payment.removeCollection(v),
    onSuccess: () => {
      toast.success("Cobro quitado: el bono vuelve a estar sin cobrar");
      setUncollecting(null);
    },
    onError: (err: unknown) => {
      payment.onError(err);
      if (isMoneyConflict(err)) setUncollecting(null);
    },
  });

  const removeManual = useMutation({
    mutationFn: ({ voucher, use }: { voucher: ClubVoucher; use: ClubVoucherUse }) =>
      clubVouchersService.manualUse.remove(clubId, voucher.id, use.id),
    onSuccess: () => {
      toast.success("Clase quitada: vuelve al bono");
      payment.refresh();
    },
    onError: (err: unknown) => payment.onError(err),
  });

  // Sin la caja en lectura no hay nada que enseñar (el back también lo rechaza)
  if (!canSeeCash) return null;

  const list = vouchers.data ?? [];
  const clock = { timeZone, now: new Date() };
  const actionsOf = (v: ClubVoucher) => voucherActions(v, can, clock);
  const anyActions = list.some((v) => {
    const a = actionsOf(v);
    return a.collect || a.removeCollection || a.cancel || a.addClass || a.removeLastClass;
  });

  return (
    <section aria-label="Bonos" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold">Bonos</h2>
        {canWrite && (
          <Button variant="secondary" size="md" iconStart={Plus} onClick={onSell}>
            Vender bono
          </Button>
        )}
      </div>

      {vouchers.isError ? (
        <ErrorState title="No se pudieron cargar los bonos del cliente" onRetry={() => void vouchers.refetch()} />
      ) : vouchers.isPending ? (
        <Skeleton variant="table" rows={2} />
      ) : list.length === 0 ? (
        <EmptyState kind="first-use" title="Sin bonos" description="Los bonos que se le vendan saldrán aquí." />
      ) : (
        <Table label="Bonos del cliente">
          <Table.Head>
            <Table.Col primary>Bono</Table.Col>
            <Table.Col>Saldo</Table.Col>
            <Table.Col status>Cobro</Table.Col>
            <Table.Col status>Estado</Table.Col>
            {anyActions && <Table.Col actions>Acciones</Table.Col>}
          </Table.Head>
          {list.map((v) => (
            <VoucherRow
              key={v.id}
              voucher={v}
              timeZone={timeZone}
              actions={actionsOf(v)}
              showActions={anyActions}
              busy={removeManual.isPending}
              onCollect={() => setCollecting(v)}
              onAddClass={() => setAddingClass(v)}
              onRemoveLastClass={(use) => removeManual.mutate({ voucher: v, use })}
              onRemoveCollection={() => setUncollecting(v)}
              onCancel={() => setCancelling(v)}
            />
          ))}
        </Table>
      )}

      {collecting && (
        <CustomerPayDialog
          clubId={clubId}
          customerId={customerId}
          title="Cobrar bono"
          concept={`${collecting.name} · ${formatAmountCents(collecting.priceCents)}`}
          payer={{ id: collecting.id, name: collecting.name, amountCents: collecting.priceCents }}
          subject={voucherSubject(collecting.name)}
          pay={(values) => payment.collect(collecting, values)}
          onConflict={payment.onConflict}
          onClose={() => setCollecting(null)}
        />
      )}
      {addingClass && (
        <VoucherClassDialog
          clubId={clubId}
          voucher={addingClass}
          timeZone={timeZone}
          payment={payment}
          onClose={() => setAddingClass(null)}
        />
      )}
      {cancelling && (
        <VoucherCancelDialog
          voucher={cancelling}
          refundBlock={voucherRefundBlock(cancelling, canAccounts, timeZone)}
          payment={payment}
          onClose={() => setCancelling(null)}
        />
      )}
      <ConfirmModal
        open={uncollecting !== null}
        title="Quitar el cobro del bono"
        description={`«${uncollecting?.name ?? ""}» volverá a estar sin cobrar. Si ya se contó en la caja de un día, ese cobro dejará de salir en ella (la caja se calcula con los cobros apuntados, no se guarda): úsalo solo si lo marcaste por error.`}
        confirmLabel="Quitar el cobro"
        focusCancel
        loading={unCollect.isPending}
        onClose={() => {
          if (!unCollect.isPending) setUncollecting(null);
        }}
        onConfirm={() => uncollecting && unCollect.mutate(uncollecting)}
      />
    </section>
  );
}

/** Un bono: lo que es, su saldo, su cobro, su estado y lo que se puede hacer con él. */
function VoucherRow({
  voucher: v, timeZone, actions: a, showActions, busy,
  onCollect, onAddClass, onRemoveLastClass, onRemoveCollection, onCancel,
}: {
  voucher:    ClubVoucher;
  timeZone:   string;
  actions:    VoucherActions;
  showActions: boolean;
  busy:       boolean;
  onCollect:          () => void;
  onAddClass:         () => void;
  onRemoveLastClass:  (use: ClubVoucherUse) => void;
  onRemoveCollection: () => void;
  onCancel:           () => void;
}) {
  const isClasses = v.kind === "PRIVATE_CLASS" || v.kind === "SCHOOL_CLASS";
  // Lo más probable según el estado: cobrar lo que falta; si no, apuntar la clase
  const primary = a.collect ? "collect" : a.addClass ? "addClass" : null;
  const lastManual = a.removeLastClass ? lastManualUse(v) : null;

  const items: MenuItem[] = [
    ...(a.addClass && primary !== "addClass" ? [{ label: "Apuntar una clase", onSelect: onAddClass }] : []),
    ...(lastManual ? [{ label: "Quitar la última clase", disabled: busy, onSelect: () => onRemoveLastClass(lastManual) }] : []),
    ...(a.removeCollection ? [{ label: "Quitar el cobro", danger: true, onSelect: onRemoveCollection }] : []),
    ...(a.cancel ? [{ label: "Cancelar bono", danger: true, onSelect: onCancel }] : []),
  ];

  return (
    <Table.Row>
      <Table.Cell>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-sm font-semibold">{v.name}</span>
          {isClasses && <StatusChip tone="neutral">{VOUCHER_KIND_LABEL[v.kind]}</StatusChip>}
          {v.archived && <StatusChip tone="neutral">{VOUCHER_ARCHIVED_LABEL}</StatusChip>}
        </span>
        <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
          Vendido el {formatInTimeZone(v.createdAt, timeZone, DAY)} · {formatAmountCents(v.priceCents)}
        </span>
        {v.archived && <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{VOUCHER_ARCHIVED_HINT}</span>}
        {v.cancelledAt && (
          <span className="mt-0.5 block text-xs font-normal text-danger">
            Cancelado el {formatInTimeZone(v.cancelledAt, timeZone, DAY)} ·{" "}
            {v.refundAmountCents ? `devuelto ${formatAmountCents(v.refundAmountCents)}` : "sin devolución"}
          </span>
        )}
        {v.uses.length > 0 && (
          <details className="mt-1.5 text-xs font-normal">
            <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
              {`${usesTitle(v.kind)} con este bono (${v.uses.length})`}
            </summary>
            <ul className="mt-1 space-y-1">
              {v.uses.map((u) => (
                <li key={u.id}>
                  <UseLine use={u} timeZone={timeZone} />
                </li>
              ))}
            </ul>
          </details>
        )}
      </Table.Cell>
      <Table.Cell>
        <span className="block text-sm font-semibold">{`Quedan ${v.remainingSessions} de ${v.sessions}`}</span>
        <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{expiryLabel(v.expiresAt, timeZone)}</span>
      </Table.Cell>
      <Table.Cell>
        <span className="flex flex-col items-start gap-1">
          <StatusChip tone={v.paid ? "success" : v.archived ? "neutral" : "warning"}>{voucherPaymentLabel(v)}</StatusChip>
          {v.paidAt && (
            <span className="text-xs font-normal text-muted-foreground">El {formatInTimeZone(v.paidAt, timeZone, DAY)}</span>
          )}
          {a.removeLocked && (
            <span className="text-xs font-normal text-muted-foreground">
              Se cobró otro día: quitar el cobro es del propietario o el gestor.
            </span>
          )}
        </span>
      </Table.Cell>
      <Table.Cell>
        <StatusChip tone={STATUS_TONE[v.status]}>{VOUCHER_STATUS_LABEL[v.status]}</StatusChip>
      </Table.Cell>
      {showActions && (
        <Table.Cell>
          {(primary || items.length > 0) && (
            <RowActions
              menuLabel={`Más acciones del bono ${v.name}`}
              primary={
                primary === "collect" ? (
                  <Button variant="secondary" size="sm" aria-label={`Cobrar el bono ${v.name}`} onClick={onCollect}>
                    Cobrar
                  </Button>
                ) : primary === "addClass" ? (
                  <Button variant="secondary" size="sm" aria-label={`Apuntar una clase en el bono ${v.name}`} onClick={onAddClass}>
                    Apuntar una clase
                  </Button>
                ) : undefined
              }
              items={items}
            />
          )}
        </Table.Cell>
      )}
    </Table.Row>
  );
}

/** Una sesión gastada: la reserva (con su enlace), la clase de grupo, la apuntada a mano o la clase privada. */
function UseLine({ use: u, timeZone }: { use: ClubVoucherUse; timeZone: string }) {
  const when = u.startsAt ? formatInTimeZone(u.startsAt, timeZone, DAY_TIME) : "";
  if (u.bookingId) {
    return (
      <Link href={`/mi-club/reservas/bookings/${u.bookingId}`} className="underline underline-offset-2 hover:decoration-2">
        {u.courtName} · {when}
      </Link>
    );
  }
  // Pasó lista: la clase del grupo a la que vino
  if (u.type === "GROUP_CLASS") {
    return (
      <span>
        Clase de grupo{u.groupName ? ` · ${u.groupName}` : ""} · {when}
      </span>
    );
  }
  if (u.type === "MANUAL") {
    return (
      <span>
        A mano · {u.manualDate ? formatDayKey(u.manualDate, DAY) : ""}
        {u.note ? ` · ${u.note}` : ""}
      </span>
    );
  }
  // Una clase privada de la escuela: se ve en Escuela · Clases privadas
  return (
    <span>
      Clase privada{u.courtName ? ` · ${u.courtName}` : ""} · {when}
    </span>
  );
}
