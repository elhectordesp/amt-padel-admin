"use client";

import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ErrorState } from "@/components/admin/error-state";
import { Button } from "@/components/ui/button";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { Field } from "@/components/ui/field";
import { Input, MoneyInput } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { formatAmountCents } from "@/lib/format";
import { accountsQK, accountsService } from "@/lib/services/accounts";
import { shopQK, shopService, type ProductPayload, type ShopProduct } from "@/lib/services/shop";
import { toast } from "@/lib/toast";
import { centsToEurosInput, eurosToCents } from "@/lib/utils/payment-methods";
import {
  countDifference, moveLabel, paidWithText, parseCount, purchasePaymentOptions, purchasePaymentPayload,
  purchaseUnits, shopErrorText, signedUnits,
} from "@/lib/utils/shop";
import { formatInTimeZone } from "@/lib/utils/time-zone";

const NAME_MAX = 60;
const NOTES_MIN = 3;
const NOTES_MAX = 200;

/** Cancelar y la acción principal del pie (la principal envía el formulario `formId`). */
function FormFooter({ formId, busy, submit, onCancel }: { formId: string; busy: boolean; submit: string; onCancel: () => void }) {
  return (
    <ModalFooter
      secondary={<Button variant="secondary" size="md" onClick={onCancel} disabled={busy}>Cancelar</Button>}
      primary={
        <Button type="submit" form={formId} size="md" loading={busy} loadingLabel="Guardando…">
          {submit}
        </Button>
      }
    />
  );
}

// ── Producto: alta y edición ─────────────────────────────────────────────────

interface Draft {
  name:        string;
  price:       string;
  cost:        string;
  unitsPerBox: string;
  minStock:    string;
}

const EMPTY: Draft = { name: "", price: "", cost: "", unitsPerBox: "", minStock: "" };

function draftOf(p: ShopProduct): Draft {
  return {
    name: p.name,
    price: centsToEurosInput(p.priceCents),
    cost: p.costCents === null ? "" : centsToEurosInput(p.costCents),
    unitsPerBox: p.unitsPerBox === null ? "" : String(p.unitsPerBox),
    minStock: p.minStock === null ? "" : String(p.minStock),
  };
}

/** Qué campo está mal y el producto que sale del formulario (`null` si algún campo no vale). Lo opcional vacío va como `null`. */
function checkDraft(d: Draft): { errors: Partial<Record<keyof Draft, string>>; payload: ProductPayload | null } {
  const priceCents = eurosToCents(d.price);
  const costCents = d.cost.trim() === "" ? null : eurosToCents(d.cost);
  const unitsPerBox = d.unitsPerBox.trim() === "" ? null : parseCount(d.unitsPerBox);
  const minStock = d.minStock.trim() === "" ? null : parseCount(d.minStock);
  const name = d.name.trim();
  const errors: Partial<Record<keyof Draft, string>> = {};
  if (name === "") errors.name = "Escribe el nombre";
  if (priceCents === null || priceCents < 1) errors.price = "Escribe un precio válido (por ejemplo 6,00)";
  if (d.cost.trim() !== "" && costCents === null) errors.cost = "Escribe un importe válido (por ejemplo 3,75)";
  if (d.unitsPerBox.trim() !== "" && (unitsPerBox === null || unitsPerBox < 1)) errors.unitsPerBox = "Escribe un número entero de 1 o más";
  if (d.minStock.trim() !== "" && minStock === null) errors.minStock = "Escribe un número entero (0 o más)";
  if (Object.keys(errors).length > 0 || priceCents === null) return { errors, payload: null };
  return { errors, payload: { name, priceCents, costCents, unitsPerBox, minStock } };
}

/**
 * «Nuevo producto» o «Editar producto» (si llega `product`): nombre, precio de
 * venta, coste por unidad, unidades por caja y el mínimo del aviso de stock
 * bajo. Lo opcional vacío se manda como `null`; al editar no se toca si está
 * activo (eso es «Activar» y «Desactivar»).
 */
export function ProductDialog({ clubId, product, onClose }: { clubId: string; product: ShopProduct | null; onClose: () => void }) {
  const qc = useQueryClient();
  const formId = useId();
  const [draft, setDraft] = useState<Draft>(product ? draftOf(product) : EMPTY);
  const [touched, setTouched] = useState(false);
  const { errors, payload } = checkDraft(draft);
  const set = (key: keyof Draft) => (value: string) => setDraft((d) => ({ ...d, [key]: value }));

  const save = useMutation({
    mutationFn: (data: ProductPayload) =>
      product ? shopService.products.update(clubId, product.id, data) : shopService.products.create(clubId, data),
    onSuccess: () => {
      toast.success(product ? "Producto guardado" : "Producto añadido");
      void qc.invalidateQueries({ queryKey: shopQK.all(clubId) });
      onClose();
    },
    onError: (err: unknown) => toast.error(shopErrorText(err)),
  });

  const initial = product ? draftOf(product) : EMPTY;
  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={product ? "Editar producto" : "Nuevo producto"}
      size="md"
      busy={save.isPending}
      dirty={(Object.keys(draft) as (keyof Draft)[]).some((k) => draft[k] !== initial[k])}
      footer={<FormFooter formId={formId} busy={save.isPending} submit={product ? "Guardar" : "Añadir producto"} onCancel={onClose} />}
    >
      <form
        id={formId}
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          setTouched(true);
          if (payload && !save.isPending) save.mutate(payload);
        }}
      >
        <Field label="Nombre" error={touched ? errors.name : undefined}>
          <Input value={draft.name} maxLength={NAME_MAX} onChange={(e) => set("name")(e.target.value)} />
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Precio de venta" error={touched ? errors.price : undefined}>
            <MoneyInput value={draft.price} placeholder="6,00" onValueChange={set("price")} />
          </Field>
          <Field label="Coste por unidad" optional error={touched ? errors.cost : undefined}>
            <MoneyInput value={draft.cost} placeholder="3,75" onValueChange={set("cost")} />
          </Field>
          <Field label="Unidades por caja" optional error={touched ? errors.unitsPerBox : undefined}>
            <Input inputMode="numeric" placeholder="24" value={draft.unitsPerBox} onChange={(e) => set("unitsPerBox")(e.target.value)} />
          </Field>
          <Field
            label="Avisar por debajo de"
            optional
            hint="Sin marcar nada, avisa por debajo de una caja."
            error={touched ? errors.minStock : undefined}
          >
            <Input inputMode="numeric" placeholder="Una caja" value={draft.minStock} onChange={(e) => set("minStock")(e.target.value)} />
          </Field>
        </div>
      </form>
    </Modal>
  );
}

// ── Compra de cajas ──────────────────────────────────────────────────────────

type Mode = "boxes" | "units";

/** «Compra de cajas»: cuántas cajas (o unidades sueltas), lo pagado y con qué, y una nota. */
export function PurchaseDialog({ clubId, product, onClose }: { clubId: string; product: ShopProduct; onClose: () => void }) {
  const qc = useQueryClient();
  const formId = useId();
  const hasBox = product.unitsPerBox !== null;
  const [mode, setMode] = useState<Mode>(hasBox ? "boxes" : "units");
  const [amount, setAmount] = useState("");
  const [cost, setCost] = useState("");
  const [notes, setNotes] = useState("");
  const [paidWith, setPaidWith] = useState("");
  const [touched, setTouched] = useState(false);

  const partners = useQuery({
    queryKey: accountsQK.partners(clubId),
    queryFn: () => accountsService.partners.list(clubId),
  });
  const paymentOptions = purchasePaymentOptions((partners.data ?? []).filter((p) => p.active));

  const count = parseCount(amount);
  const units = count === null ? null : purchaseUnits(mode, count, product.unitsPerBox);
  const costCents = cost.trim() === "" ? undefined : eurosToCents(cost);
  // Con coste, el dinero sale de algún sitio: sin decir cuál, la tesorería lo dejaría «sin lugar»
  const needsPaidWith = costCents !== undefined && costCents !== null;
  const errors = {
    amount: units === null ? (mode === "boxes" ? "Escribe cuántas cajas (un número entero)" : "Escribe cuántas unidades (un número entero)") : undefined,
    cost: costCents === null ? "Escribe un importe válido (por ejemplo 90,00)" : undefined,
    paidWith: needsPaidWith && paidWith === "" ? "Elige de dónde salió el dinero" : undefined,
  };
  const invalid = Object.values(errors).some(Boolean);

  const save = useMutation({
    mutationFn: () =>
      shopService.products.addStock(clubId, product.id, {
        kind: "PURCHASE",
        ...(mode === "boxes" ? { boxes: count as number } : { units: count as number }),
        ...(needsPaidWith ? { costCents, ...purchasePaymentPayload(paidWith) } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      }),
    onSuccess: () => {
      toast.success("Compra apuntada");
      void qc.invalidateQueries({ queryKey: shopQK.all(clubId) });
      onClose();
    },
    onError: (err: unknown) => toast.error(shopErrorText(err)),
  });

  const paidHint =
    paidWith === ""
      ? "Elige de dónde salió el dinero."
      : paidWith === "CASH"
        ? "Baja el efectivo de la caja."
        : paidWith.startsWith("PARTNER:")
          ? "Lo puso el socio de su bolsillo: el club se lo debe."
          : "Sale del banco.";

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Compra de cajas"
      description={product.stock === null ? `${product.name} · el stock aún no se controla` : `${product.name} · stock ahora ${product.stock}`}
      size="md"
      busy={save.isPending}
      dirty={amount !== "" || cost !== "" || notes !== ""}
      footer={<FormFooter formId={formId} busy={save.isPending} submit="Apuntar compra" onCancel={onClose} />}
    >
      <form
        id={formId}
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          setTouched(true);
          if (!invalid && !save.isPending) save.mutate();
        }}
      >
        {hasBox && (
          <Segmented<Mode>
            label="Qué se compra"
            value={mode}
            onValueChange={setMode}
            items={[
              { value: "boxes", label: `Cajas de ${product.unitsPerBox}` },
              { value: "units", label: "Unidades sueltas" },
            ]}
          />
        )}
        <Field label={mode === "boxes" ? "Cajas compradas" : "Unidades compradas"} error={touched ? errors.amount : undefined}>
          <Input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        {units !== null && (
          <p role="status" className="rounded-lg bg-muted px-3 py-2 text-sm">
            Entran {units} unidades: {product.stock === null ? "desde ahora se controla el stock" : `el stock pasa a ${product.stock + units}`}.
          </p>
        )}
        <Field label="Lo pagado en total" optional error={errors.cost}>
          <MoneyInput value={cost} placeholder="90,00" onValueChange={setCost} />
        </Field>
        {needsPaidWith && (
          <ChoiceCards
            label="Pagado con"
            value={paidWith === "" ? null : paidWith}
            onValueChange={setPaidWith}
            options={paymentOptions.map((o) => ({ value: o.value, label: o.label }))}
            hint={paidHint}
            error={touched ? errors.paidWith : undefined}
          />
        )}
        <Field label="Nota de la compra" optional>
          <Input value={notes} maxLength={NOTES_MAX} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </form>
    </Modal>
  );
}

// ── Recuento ─────────────────────────────────────────────────────────────────

/** «Recuento»: lo que hay contado; se guarda la diferencia con el stock, con una nota obligatoria. */
export function CountDialog({ clubId, product, onClose }: { clubId: string; product: ShopProduct; onClose: () => void }) {
  const qc = useQueryClient();
  const formId = useId();
  const [counted, setCounted] = useState("");
  const [notes, setNotes] = useState("");
  const [touched, setTouched] = useState(false);
  const count = parseCount(counted);
  // Sin control de stock no hay cifra con la que comparar: el recuento es el punto de partida
  const untracked = product.stock === null;
  const diff = count === null || product.stock === null ? null : countDifference(count, product.stock);
  const text = notes.trim();
  const errors = {
    counted:
      count === null
        ? "Escribe las unidades contadas (un número entero)"
        : diff === 0
          ? "Coincide con el stock: no hay nada que guardar"
          : undefined,
    notes: text.length < NOTES_MIN ? `Escribe una nota de al menos ${NOTES_MIN} letras` : undefined,
  };
  const invalid = Object.values(errors).some(Boolean);

  const save = useMutation({
    mutationFn: () =>
      shopService.products.addStock(clubId, product.id, { kind: "ADJUSTMENT", countedUnits: count as number, notes: text }),
    onSuccess: () => {
      toast.success("Recuento guardado");
      void qc.invalidateQueries({ queryKey: shopQK.all(clubId) });
      onClose();
    },
    onError: (err: unknown) => toast.error(shopErrorText(err)),
  });

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Recuento"
      description={untracked ? `${product.name} · el stock aún no se controla` : `${product.name} · el stock dice ${product.stock}`}
      size="md"
      busy={save.isPending}
      dirty={counted !== "" || notes !== ""}
      footer={<FormFooter formId={formId} busy={save.isPending} submit="Guardar recuento" onCancel={onClose} />}
    >
      <form
        id={formId}
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          setTouched(true);
          if (!invalid && !save.isPending) save.mutate();
        }}
      >
        <Field label="Unidades contadas" error={touched ? errors.counted : undefined}>
          <Input inputMode="numeric" value={counted} onChange={(e) => setCounted(e.target.value)} />
        </Field>
        {untracked && count !== null && (
          <p role="status" className="rounded-lg bg-muted px-3 py-2 text-sm">
            Al guardar, se empieza a controlar el stock de {product.name} con {count} unidades (menos lo ya vendido sin recuento).
          </p>
        )}
        {diff !== null && (
          <p role="status" className="rounded-lg bg-muted px-3 py-2 text-sm">
            {diff === 0 ? "Coincide con el stock: no hay nada que ajustar." : `Se guarda una diferencia de ${signedUnits(diff)} unidades.`}
          </p>
        )}
        <Field label="Nota del recuento" hint="Obligatoria: de qué recuento se trata." error={touched ? errors.notes : undefined}>
          <Input placeholder="Recuento de noviembre" value={notes} maxLength={NOTES_MAX} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </form>
    </Modal>
  );
}

// ── Historial ────────────────────────────────────────────────────────────────

/** El historial de un producto: compras, recuentos y ventas, lo último primero y por páginas. */
export function HistoryDialog({ clubId, product, timeZone, onClose }: {
  clubId: string;
  product: ShopProduct;
  timeZone: string;
  onClose: () => void;
}) {
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: shopQK.moves(clubId, product.id, page),
    queryFn: () => shopService.products.moves(clubId, product.id, page),
    placeholderData: (prev) => prev,
  });
  const data = query.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Historial"
      description={product.name}
      size="md"
      footer={
        <ModalFooter
          secondary={pages > 1 ? (
            <Button variant="secondary" size="md" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Anteriores</Button>
          ) : undefined}
          primary={pages > 1 ? (
            <Button variant="secondary" size="md" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Siguientes</Button>
          ) : undefined}
        />
      }
    >
      {query.isError ? (
        <ErrorState title="No se pudo cargar el historial" onRetry={() => void query.refetch()} />
      ) : !data ? (
        <Skeleton variant="table" rows={4} />
      ) : data.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Todavía no hay movimientos.</p>
      ) : (
        <>
          <ul className="divide-y divide-border">
            {data.items.map((m) => (
              <li key={`${m.kind}-${m.id}`} className="flex items-center gap-3 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <p className={m.cancelled ? "text-muted-foreground line-through" : "font-medium text-foreground"}>{moveLabel(m)}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatInTimeZone(m.at, timeZone, { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })} · {m.byName}
                    {m.costCents !== null ? ` · pagado ${formatAmountCents(m.costCents)}${paidWithText(m) ? ` con ${paidWithText(m)}` : ""}` : ""}
                    {m.amountCents !== null ? ` · ${formatAmountCents(m.amountCents)}` : ""}
                    {m.notes ? ` · ${m.notes}` : ""}
                  </p>
                </div>
                <span className={`font-semibold tabular-nums ${m.cancelled ? "text-muted-foreground" : m.units < 0 ? "text-danger" : "text-success"}`}>
                  {signedUnits(m.units)}
                </span>
              </li>
            ))}
          </ul>
          {pages > 1 && <p className="text-center text-sm text-muted-foreground">Página {page} de {pages}</p>}
        </>
      )}
    </Modal>
  );
}
