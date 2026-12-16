"use client";

import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { MenuItem } from "@/components/ui/menu";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { PersonName } from "@/components/ui/person-name";
import { RowActions } from "@/components/ui/row-actions";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { accountsQK, accountsService, type ClubPartner } from "@/lib/services/accounts";
import { profitQK } from "@/lib/services/profit";
import { treasuryQK, treasuryService } from "@/lib/services/treasury";
import { toast } from "@/lib/toast";
import { useClubAccess } from "@/lib/use-club-access";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import { pendingSentence, pendingSettlements } from "@/lib/utils/treasury";
import { PartnerShares } from "./partner-shares";
import { SettleDialog } from "./treasury-dialogs";

const NAME_MAX = 60;

/**
 * «Socios del club»: las personas a cuyo móvil llega un Bizum (el club no tiene
 * Bizum propio). Al cobrar por Bizum se elige uno o «Club». No se borran: se dan
 * de baja y dejan de ofrecerse, pero lo cobrado sigue a su nombre. Con la
 * tesorería encendida, dar de baja a quien guarda dinero del club (o a quien el
 * club debe) pide confirmación con lo que queda pendiente y ofrece «Saldar
 * ahora», el mismo diálogo que usa Tesorería; las partes del reparto van debajo.
 * Sin permiso de escritura en Cuentas solo se ve la lista.
 */
export function Partners({ clubId, treasuryOn = false }: {
  clubId:      string;
  /** Con la tesorería encendida: las partes del reparto, el aviso del saldo al dar de baja y «Saldar ahora». */
  treasuryOn?: boolean;
}) {
  const qc = useQueryClient();
  const canWrite = useClubAccess().can("accounts", "write");
  const renameFormId = useId();
  const [newName, setNewName] = useState("");
  const [renaming, setRenaming] = useState<{ id: string; name: string; original: string } | null>(null);
  // Un socio con saldo al que se va a dar de baja, con lo pendiente tal como estaba al pulsar
  const [confirming, setConfirming] = useState<{ id: string; name: string; pending: string } | null>(null);
  // El socio que acaba de pasar a baja con algo pendiente: el aviso con «Saldar ahora»
  const [justLeft, setJustLeft] = useState<{ id: string; name: string } | null>(null);
  const [settlingId, setSettlingId] = useState<string | null>(null);

  const query = useQuery({
    queryKey: accountsQK.partners(clubId),
    queryFn: () => accountsService.partners.list(clubId),
  });
  // Lo que guarda o le debe a cada socio sale del resumen de Tesorería (la misma consulta que esa pestaña)
  const treasury = useQuery({
    queryKey: treasuryQK.summary(clubId),
    queryFn: () => treasuryService.summary(clubId),
    enabled: treasuryOn,
  });
  const summary = treasury.data?.started ? treasury.data : null;
  // Un socio nuevo o dado de baja cambia a quién se reparte (las partes se vuelven a pedir) y qué puede hacer en Tesorería
  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: accountsQK.partners(clubId) }),
    qc.invalidateQueries({ queryKey: treasuryQK.all(clubId) }),
    qc.invalidateQueries({ queryKey: profitQK.current(clubId) }),
    qc.invalidateQueries({ queryKey: profitQK.partnerShares(clubId) }),
  ]);

  const create = useMutation({
    mutationFn: (name: string) => accountsService.partners.create(clubId, name),
    onSuccess: () => {
      setNewName("");
      toast.success("Socio añadido");
      return refresh();
    },
    onError: (err: unknown) => toast.error(accountsErrorText(err)),
  });
  const update = useMutation({
    mutationFn: (v: { id: string; data: { name?: string; active?: boolean } }) =>
      accountsService.partners.update(clubId, v.id, v.data),
    onSuccess: () => {
      setRenaming(null);
      return refresh();
    },
    onError: (err: unknown) => toast.error(accountsErrorText(err)),
  });
  const busy = create.isPending || update.isPending;
  // Hasta saber su saldo, no se da de baja a nadie: el aviso depende de él. Si la carga falla tampoco se sabe: sin el
  // aviso se daría de baja a quien guarda dinero del club sin decirlo (con datos de una carga anterior, vale lo último que se vio)
  const balanceUnknown = treasuryOn && treasury.data === undefined;
  const balanceFailed = balanceUnknown && treasury.isError;

  const pendingOf = (id: string) => {
    const balance = summary?.partners.find((t) => t.partnerId === id);
    return balance ? pendingSettlements(balance) : [];
  };

  const leave = (p: ClubPartner) => {
    const pending = pendingOf(p.id);
    if (pending.length > 0) setConfirming({ id: p.id, name: p.name, pending: pendingSentence(p.name, pending) });
    else update.mutate({ id: p.id, data: { active: false } });
  };
  const confirmLeave = () => {
    if (!confirming) return;
    const { id, name } = confirming;
    update.mutate(
      { id, data: { active: false } },
      {
        onSuccess: () => setJustLeft({ id, name }),
        onSettled: () => setConfirming(null),
      },
    );
  };

  const name = newName.trim();
  const renamed = renaming?.name.trim() ?? "";
  const leftItems = justLeft ? pendingOf(justLeft.id) : [];

  return (
    <section aria-label="Socios del club" className="space-y-4">
      <div>
        <h3 className="text-base font-semibold">Socios del club</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Son las personas a cuyo móvil llega un Bizum. Al cobrar por Bizum eliges si llegó a uno de ellos o al club.
          Si dejas de usar a alguien, dalo de baja: lo ya cobrado sigue a su nombre.
        </p>
      </div>

      {justLeft && leftItems.length > 0 && (
        <Banner
          tone="warning"
          title={`${justLeft.name} está de baja`}
          onDismiss={() => setJustLeft(null)}
          action={canWrite && summary ? (
            <Button size="sm" variant="secondary" onClick={() => setSettlingId(justLeft.id)}>Saldar ahora</Button>
          ) : undefined}
        >
          Queda pendiente: {pendingSentence(justLeft.name, leftItems)}.
        </Banner>
      )}

      {balanceFailed && (
        <Banner
          tone="warning"
          title="No se pudo cargar lo que guarda cada socio"
          action={<Button size="sm" variant="secondary" onClick={() => void treasury.refetch()}>Reintentar</Button>}
        >
          Hasta tenerlo no se puede dar de baja a nadie: el aviso del saldo pendiente depende de ello.
        </Banner>
      )}

      {query.isError ? (
        <ErrorState title="No se pudieron cargar los socios" onRetry={() => void query.refetch()} />
      ) : !query.data ? (
        <Skeleton variant="table" rows={3} />
      ) : query.data.length === 0 ? (
        <EmptyState
          kind="first-use"
          title="Todavía no hay ningún socio"
          description="Añade el primero aquí abajo."
        />
      ) : (
        <Table label="Socios del club">
          <Table.Head>
            <Table.Col primary>Socio</Table.Col>
            {canWrite && <Table.Col actions>Acciones</Table.Col>}
          </Table.Head>
          {query.data.map((p: ClubPartner) => {
            const pending = p.active ? [] : pendingOf(p.id);
            const rename: MenuItem = {
              label: "Cambiar el nombre",
              onSelect: () => setRenaming({ id: p.id, name: p.name, original: p.name }),
              disabled: busy,
            };
            const reactivate: MenuItem = {
              label: "Reactivar",
              onSelect: () => update.mutate({ id: p.id, data: { active: true } }),
              disabled: busy,
            };
            return (
              <Table.Row key={p.id}>
                <Table.Cell>
                  <span className="flex flex-col gap-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <PersonName person={{ name: p.name, inactive: !p.active }} show={["inactive"]} />
                      {pending.length > 0 && <StatusChip tone="warning">Pendiente de saldar</StatusChip>}
                    </span>
                    {pending.length > 0 && (
                      <span className="text-sm font-normal text-muted-foreground">{pending.map((i) => i.text).join(" · ")}</span>
                    )}
                  </span>
                </Table.Cell>
                {canWrite && (
                  <Table.Cell>
                    {p.active ? (
                      <RowActions
                        menuLabel={`Más acciones de ${p.name}`}
                        primary={
                          <Button
                            size="sm"
                            variant="secondary"
                            aria-label={`Dar de baja a ${p.name}`}
                            disabled={busy || balanceUnknown}
                            onClick={() => leave(p)}
                          >
                            Dar de baja
                          </Button>
                        }
                        items={[rename]}
                      />
                    ) : pending.length > 0 && summary ? (
                      <RowActions
                        menuLabel={`Más acciones de ${p.name}`}
                        primary={
                          <Button size="sm" variant="secondary" aria-label={`Saldar ahora a ${p.name}`} onClick={() => setSettlingId(p.id)}>
                            Saldar ahora
                          </Button>
                        }
                        items={[reactivate, rename]}
                      />
                    ) : (
                      <RowActions
                        menuLabel={`Más acciones de ${p.name}`}
                        primary={
                          <Button
                            size="sm"
                            variant="secondary"
                            aria-label={`Reactivar a ${p.name}`}
                            disabled={busy}
                            onClick={() => update.mutate({ id: p.id, data: { active: true } })}
                          >
                            Reactivar
                          </Button>
                        }
                        items={[rename]}
                      />
                    )}
                  </Table.Cell>
                )}
              </Table.Row>
            );
          })}
        </Table>
      )}

      {canWrite && (
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (name !== "") create.mutate(name);
          }}
        >
          <div className="w-full max-w-xs">
            <Field label="Nombre del nuevo socio">
              <Input value={newName} maxLength={NAME_MAX} placeholder="Nombre del socio" onChange={(e) => setNewName(e.target.value)} />
            </Field>
          </div>
          <Button type="submit" variant="primary" iconStart={Plus} loading={create.isPending} disabled={busy || name === ""}>
            Añadir socio
          </Button>
        </form>
      )}

      {treasuryOn && <PartnerShares clubId={clubId} />}

      <Modal
        open={renaming !== null}
        onOpenChange={(open) => {
          if (!open) setRenaming(null);
        }}
        title="Cambiar el nombre"
        size="sm"
        busy={update.isPending}
        dirty={renaming !== null && renaming.name !== renaming.original}
        footer={
          <ModalFooter
            secondary={<Button variant="secondary" size="md" onClick={() => setRenaming(null)} disabled={update.isPending}>Cancelar</Button>}
            primary={
              <Button type="submit" form={renameFormId} size="md" loading={update.isPending} loadingLabel="Guardando…" disabled={renamed === ""}>
                Guardar el nombre
              </Button>
            }
          />
        }
      >
        <form
          id={renameFormId}
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (renaming && renamed !== "" && !update.isPending) update.mutate({ id: renaming.id, data: { name: renamed } });
          }}
        >
          <Field label="Nombre del socio">
            <Input
              value={renaming?.name ?? ""}
              maxLength={NAME_MAX}
              onChange={(e) => setRenaming((r) => (r ? { ...r, name: e.target.value } : r))}
            />
          </Field>
        </form>
      </Modal>

      <ConfirmModal
        open={confirming !== null}
        title={confirming ? `¿Dar de baja a ${confirming.name}?` : ""}
        description="Dejará de ofrecerse al cobrar por Bizum y al repartir el beneficio. Lo ya cobrado sigue a su nombre y puedes reactivarlo cuando quieras."
        consequences={confirming ? [`${confirming.pending}. Podrás saldarlo después.`] : undefined}
        confirmLabel="Dar de baja"
        focusCancel
        loading={update.isPending}
        onClose={() => setConfirming(null)}
        onConfirm={confirmLeave}
      />

      {settlingId && summary && (
        <SettleDialog clubId={clubId} summary={summary} partnerId={settlingId} onClose={() => setSettlingId(null)} />
      )}
    </section>
  );
}
