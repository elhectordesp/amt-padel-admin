"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, ArchiveRestore, ShoppingBag } from "lucide-react";
import { CustomerDebts } from "@/components/admin/clientes-a/customer-debts";
import { CustomerForm, CustomerFormBar, useCustomerForm } from "@/components/admin/clientes-a/customer-form";
import { CustomerHistory } from "@/components/admin/clientes-a/customer-history";
import { CustomerOpenAccount } from "@/components/admin/clientes-a/customer-open-account";
import { CustomerPrivacy } from "@/components/admin/clientes-a/customer-privacy";
import { CustomerReadOnly } from "@/components/admin/clientes-a/customer-read-only";
import { CustomerVouchers } from "@/components/admin/clientes-a/customer-vouchers";
import { ErrorState } from "@/components/admin/error-state";
import { SaleDialog } from "@/components/admin/sale/sale-dialog";
import type { SaleTab } from "@/components/admin/sale/sale-model";
import { useSaleTabs } from "@/components/admin/sale/use-sale-access";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";
import { Banner } from "@/components/ui/banner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PersonTags } from "@/components/ui/person-name";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api";
import { formatPhone } from "@/lib/format";
import type { NavLink } from "@/lib/nav-config";
import { customerPerson } from "@/lib/person";
import { clubCustomersQK, clubCustomersService, type ClubCustomerDetail } from "@/lib/services/club-customers";
import { toast } from "@/lib/toast";
import { useClubAccess } from "@/lib/use-club-access";
import { useClubTimeZone } from "@/lib/use-club-time-zone";
import { refreshDebtMoney } from "@/lib/use-debt-payment";
import { isClub, useRole } from "@/lib/use-role";
import { GUARDIAN_CONSENT_AGE } from "@/lib/utils/customer-age";

const LIST: NavLink = { label: "Clientes", href: "/mi-club/clientes" };

function Loading() {
  return (
    <PageContainer width="full">
      <PageHeader title="Cliente" breadcrumbs={[LIST]} />
      <Skeleton variant="block" />
    </PageContainer>
  );
}

/**
 * La ficha de un cliente del club en A (R2b E8, T3 ancha): un cliente con o sin
 * la app, con sus datos en un solo formulario, sus bonos, sus deudas, su
 * historial y su privacidad. Quien no es del equipo de un club (AMT) ve el
 * armazón y un aviso; sin permiso de leer clientes, la puerta del armazón
 * (`AccessGate`) ya lo ha parado. Un cliente que no existe o es de otro club
 * (404) se dice con esas palabras, y cualquier otro fallo trae «Reintentar».
 */
export function CustomerDetail({ id }: { id: string }) {
  const { role, clubId } = useRole();
  const enabled = !!clubId && isClub(role);
  const clubTimeZone = useClubTimeZone(clubId, enabled);

  const query = useQuery({
    queryKey: clubCustomersQK.detail(clubId ?? "", id),
    queryFn: () => clubCustomersService.detail(clubId!, id),
    enabled,
  });

  if (role === null) return <Loading />;
  if (!enabled || !clubId) {
    return (
      <PageContainer width="full">
        <PageHeader title="Cliente" breadcrumbs={[LIST]} />
        <EmptyState
          kind="first-use"
          title="Solo para el equipo del club"
          description="Entra con un usuario del club para ver esta pantalla."
        />
      </PageContainer>
    );
  }
  if (query.isLoadingError) {
    const missing = query.error instanceof ApiError && query.error.status === 404;
    return (
      <PageContainer width="full">
        <PageHeader title="Cliente" breadcrumbs={[LIST]} />
        <Card>
          {missing ? (
            <EmptyState
              kind="no-results"
              title="Este cliente no existe o es de otro club"
              action={
                <Link href={LIST.href} data-slot="button" className={buttonVariants({ variant: "secondary", size: "md" })}>
                  Volver a Clientes
                </Link>
              }
            />
          ) : (
            <ErrorState message="No se pudo cargar el cliente." onRetry={() => void query.refetch()} />
          )}
        </Card>
      </PageContainer>
    );
  }
  if (clubTimeZone.isError) {
    return (
      <PageContainer width="full">
        <PageHeader title="Cliente" breadcrumbs={[LIST]} />
        <Card>
          <ErrorState message="No se pudieron cargar los datos del club." onRetry={() => void clubTimeZone.refetch()} />
        </Card>
      </PageContainer>
    );
  }
  // Sin la zona del club no se pinta ninguna fecha ni hora
  if (query.isLoading || !query.data || !clubTimeZone.timeZone) return <Loading />;

  return <CustomerView clubId={clubId} customer={query.data} timeZone={clubTimeZone.timeZone} />;
}

function CustomerView({
  clubId,
  customer: c,
  timeZone,
}: {
  clubId: string;
  customer: ClubCustomerDetail;
  timeZone: string;
}) {
  const qc = useQueryClient();
  const { can } = useClubAccess();
  const sellTabs = useSaleTabs(clubId).tabs;
  // Un cliente anonimizado ya no se edita (el back responde 409)
  const anonymized = !!c.anonymized;
  // Quien solo lee los clientes (Torneos) ve la ficha, sin formulario ni botones
  const canWrite = can("customers", "write") && !anonymized;
  // La venta: con qué pestaña se abre (`undefined`, la primera que haya) o `null`, cerrada
  const [sale, setSale] = useState<{ tab: SaleTab | undefined } | null>(null);

  const tagsQuery = useQuery({
    queryKey: clubCustomersQK.tags(clubId),
    queryFn: () => clubCustomersService.tags(clubId),
    enabled: canWrite,
  });
  const form = useCustomerForm({ clubId, customer: c, editable: canWrite });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: clubCustomersQK.all(clubId) });
  };
  const archive = useMutation({
    mutationFn: () => (c.archivedAt ? clubCustomersService.unarchive(clubId, c.id) : clubCustomersService.archive(clubId, c.id)),
    onSuccess: () => {
      toast.success(c.archivedAt ? "Cliente recuperado" : "Cliente archivado");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  // Apuntar o quitar el consentimiento del tutor (el servidor guarda quién y cuándo en el historial)
  const consent = useMutation({
    mutationFn: (give: boolean) =>
      give ? clubCustomersService.markGuardianConsent(clubId, c.id) : clubCustomersService.clearGuardianConsent(clubId, c.id),
    onSuccess: (_data, give) => {
      toast.success(give ? "Consentimiento del tutor apuntado" : "Consentimiento del tutor quitado");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const consentControl = { pending: consent.isPending, set: (give: boolean) => consent.mutate(give) };

  const person = customerPerson(c);
  return (
    <PageContainer width="full">
      <PageHeader
        title={c.name ?? "Sin nombre"}
        breadcrumbs={[LIST]}
        subtitle={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <PersonTags person={person} />
            {c.phone && <span className="tabular-nums">{formatPhone(c.phone)}</span>}
            {c.messagesOptOutAt && <span>No recibe mensajes del club</span>}
          </span>
        }
        primaryAction={sellTabs.length > 0 ? { label: "Vender", icon: ShoppingBag, onSelect: () => setSale({ tab: undefined }) } : undefined}
        menu={
          canWrite
            ? [
                {
                  label: c.archivedAt ? "Recuperar cliente" : "Archivar cliente",
                  icon: c.archivedAt ? ArchiveRestore : Archive,
                  disabled: archive.isPending,
                  onSelect: () => archive.mutate(),
                },
              ]
            : []
        }
      />

      <div className="space-y-4">
        {anonymized && (
          <Banner tone="info" title="Datos anonimizados">
            Se borraron sus datos personales y ya no se puede editar. Se conservan sus reservas, cobros, bonos, cuotas y asistencia.
          </Banner>
        )}

        {c.guardianConsentMissing && (
          <Banner
            tone="warning"
            title="Falta el consentimiento del tutor"
            action={
              canWrite ? (
                <Button variant="secondary" size="sm" disabled={consent.isPending || !c.guardianName} onClick={() => consent.mutate(true)}>
                  Marcar consentimiento
                </Button>
              ) : undefined
            }
          >
            Es menor de {GUARDIAN_CONSENT_AGE} años: hasta que lo apuntes, el club no le enviará mensajes.
            {canWrite && !c.guardianName && " Apunta y guarda antes el nombre del tutor."}
          </Banner>
        )}

        {canWrite ? (
          <CustomerForm
            form={form}
            customer={c}
            timeZone={timeZone}
            suggestions={tagsQuery.data ?? []}
            consent={consentControl}
          />
        ) : (
          <CustomerReadOnly customer={c} timeZone={timeZone} />
        )}

        <CustomerVouchers
          clubId={clubId}
          customerId={c.id}
          timeZone={timeZone}
          onSell={() => setSale({ tab: "vouchers" })}
        />
        <CustomerDebts clubId={clubId} customerId={c.id} timeZone={timeZone} />
        <CustomerOpenAccount clubId={clubId} customerId={c.id} openAccount={c.openAccount === true} />
        <CustomerHistory customer={c} timeZone={timeZone} />
        <CustomerPrivacy clubId={clubId} customerId={c.id} anonymized={anonymized} hasAccount={c.hasAccount} />

        {/* El pie, lo último del contenido: así se pega abajo mientras se desplaza */}
        {canWrite && <CustomerFormBar form={form} />}
      </div>

      <SaleDialog
        open={sale !== null}
        clubId={clubId}
        defaultTab={sale?.tab}
        defaultCustomer={c}
        // Vender «a deber» a este cliente le apunta una deuda: su sección se recarga
        onSold={() => refreshDebtMoney(qc, clubId)}
        onClose={() => setSale(null)}
      />
      {form.leaveGuard}
    </PageContainer>
  );
}
