"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ImagePlus } from "lucide-react";
import { toast } from "@/lib/toast";
import { CourtsManager } from "@/components/admin/courts-manager";
import { ClubFiscalCard, useClubFiscalDraft } from "@/components/admin/club-fiscal-card";
import { ClubAmtPlanCard } from "@/components/admin/club-amt-plan-card";
import { ErrorState } from "@/components/admin/error-state";
import { SettingsPage } from "@/components/shell/settings-nav";
import { ActionBar } from "@/components/ui/action-bar";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input, PhoneInput } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCount } from "@/lib/format";
import { adminService } from "@/lib/services/admin";
import { useRole, isClub } from "@/lib/use-role";
import { useClubAccess } from "@/lib/use-club-access";
import { useLeaveGuard } from "@/lib/use-leave-guard";
import { PROVINCES } from "@/lib/constants/spain";
import { DEFAULT_TIME_ZONE, timeZoneOptions, tournamentTimeZone } from "@/lib/utils/time-zone";
import type { Club } from "@/types";

const TITLE = "Datos del club";

// Lo que admite el back (JPEG, PNG o WEBP de hasta 2 MB)
const LOGO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const LOGO_MAX_BYTES = 2 * 1024 * 1024;

type Form = {
  name: string;
  city: string;
  province: string;
  address: string;
  phone: string;
  website: string;
  instagram: string;
  facebook: string;
  tiktok: string;
  contactEmail: string;
  timezone: string;
};

const EMPTY: Form = {
  name: "",
  city: "",
  province: "",
  address: "",
  phone: "",
  website: "",
  instagram: "",
  facebook: "",
  tiktok: "",
  contactEmail: "",
  timezone: DEFAULT_TIME_ZONE,
};

const FORM_KEYS = Object.keys(EMPTY) as (keyof Form)[];

function buildForm(club: Club | undefined): Form {
  if (!club) return EMPTY;
  return {
    name:         club.name ?? "",
    city:         club.city ?? "",
    province:     club.province ?? "",
    address:      club.address ?? "",
    phone:        club.phone ?? "",
    website:      club.website ?? "",
    instagram:    club.instagram ?? "",
    facebook:     club.facebook ?? "",
    tiktok:       club.tiktok ?? "",
    contactEmail: club.contactEmail ?? "",
    timezone:     tournamentTimeZone(club),
  };
}

const PROVINCE_OPTIONS = [{ value: "", label: "Sin especificar" }, ...PROVINCES.map((p) => ({ value: p, label: p }))];

function Loading() {
  return (
    <SettingsPage title={TITLE}>
      <Skeleton variant="block" />
    </SettingsPage>
  );
}

/**
 * /mi-club en el diseño nuevo (R5 E1, T4): los datos del club, sus datos fiscales y
 * su plan con AMT, y las pistas del club. Las mismas peticiones, los mismos permisos y
 * las mismas reglas que la página de siempre (nombre y ciudad obligatorios; el logo se
 * sube al elegirlo, sin esperar al «Guardar»; fiscal y plan, solo propietario y gestor).
 * Lo propio de A: un solo «Guardar» en el pie fijo para los datos del club y los
 * fiscales, aviso al salir con cambios, lo que falta dicho en su campo, y la navegación
 * de sección en lugar del enlace «Ajustes de reservas».
 */
export function ClubDataPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const { role, clubId } = useRole();
  const formRef = useRef<HTMLFormElement>(null);
  const focusFirstError = useRef(false);

  // Solo CLUB users tienen acceso real a esta página. ADMIN no debería
  // entrar aquí (sería el listado /clubes el suyo). Redirigimos.
  useEffect(() => {
    // role==null = aún cargando del JWT, no hacer nada todavía.
    if (role !== null && !isClub(role)) router.replace("/clubes");
  }, [role, router]);

  const enabled = !!clubId && isClub(role);

  // Los datos fiscales los abren propietario y gestor; sin saber los roles, el back decide
  const { roles, can } = useClubAccess();
  const canSeeFiscal = roles === null || roles.includes("OWNER") || roles.includes("MANAGER");
  // Quien solo lee la configuración ve los datos del club, sin guardar ni cambiar el logo
  const canWrite = can("settings", "write");

  const clubQuery = useQuery({
    queryKey: ["my-club", clubId],
    queryFn: () => adminService.clubs.findOne(clubId!),
    enabled,
    staleTime: 30_000,
  });
  const club = clubQuery.data;
  const fiscal = useClubFiscalDraft(clubId ?? "", enabled && canSeeFiscal);

  // Lo guardado, y lo que se lleva escrito encima (null: nada tocado)
  const saved = club ? buildForm(club) : null;
  const [draft, setDraft] = useState<Form | null>(null);
  const form = draft ?? saved;
  const [attempts, setAttempts] = useState(0);
  const [serverError, setServerError] = useState<string | null>(null);

  const clubChanges = form && saved ? FORM_KEYS.filter((key) => form[key] !== saved[key]).length : 0;
  const changes = clubChanges + (canWrite ? fiscal.changes : 0);
  const dirty = canWrite && changes > 0;
  const leaveGuard = useLeaveGuard(dirty);
  // Lo que falta solo se dice cuando se guardan los datos del club (con solo lo fiscal tocado no se exige)
  const checkClub = attempts > 0 && clubChanges > 0;
  const issues = {
    name: checkClub && form && !form.name.trim() ? "El nombre es obligatorio" : undefined,
    city: checkClub && form && !form.city.trim() ? "La ciudad es obligatoria" : undefined,
  };

  const save = useMutation({
    mutationFn: (values: Form) => {
      if (!clubId) throw new Error("Sin clubId");
      // Mandamos solo los campos rellenados — null para los que el user
      // explícitamente vacía, undefined para los que no toca.
      const payload: Record<string, string | null> = {
        name: values.name.trim(),
        city: values.city.trim(),
        province: values.province || null,
        address: values.address.trim() || null,
        phone: values.phone.trim() || null,
        website: values.website.trim() || null,
        instagram: values.instagram.trim() || null,
        facebook: values.facebook.trim() || null,
        tiktok: values.tiktok.trim() || null,
        contactEmail: values.contactEmail.trim() || null,
        // El logo no va aquí: se sube aparte y se guarda al subirlo
        // La heredan los torneos nuevos del club
        timezone: values.timezone,
      };
      return adminService.clubs.update(clubId, payload);
    },
    onSuccess: async (updated) => {
      // Se espera a lo guardado antes de soltar el borrador: no hay un parpadeo con lo viejo
      await qc.invalidateQueries({ queryKey: ["my-club", clubId] });
      setDraft(null);
      // Si el club acaba de activarse (era stub → ahora real), celebramos.
      if (updated.active && club && !club.active) {
        toast.success("¡Tu club está activo! Ya aparece en la app.");
      } else {
        toast.success("Datos guardados");
      }
    },
    onError: (e: Error) => setServerError(e.message || "No se han podido guardar los datos del club."),
  });

  useEffect(() => {
    if (!focusFirstError.current) return;
    const target = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (!target) return;
    focusFirstError.current = false;
    target.scrollIntoView?.({ block: "center" });
    target.focus({ preventScroll: true });
  });

  // Logo: se sube al elegir el fichero (no espera a «Guardar»)
  const logoInput = useRef<HTMLInputElement>(null);
  const uploadLogo = useMutation({
    mutationFn: (file: File) => {
      if (!clubId) throw new Error("Sin clubId");
      return adminService.clubs.uploadLogo(clubId, file);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["my-club", clubId] });
      toast.success("Logo actualizado");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const handleLogoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Se vacía para poder elegir otra vez el mismo fichero
    e.target.value = "";
    if (!file) return;
    if (!LOGO_TYPES.includes(file.type)) {
      toast.error("El logo tiene que ser JPEG, PNG o WEBP");
      return;
    }
    if (file.size > LOGO_MAX_BYTES) {
      toast.error("El logo no puede superar 2 MB");
      return;
    }
    uploadLogo.mutate(file);
  };

  if (role === null) return <Loading />;
  // ADMIN ya redirige; aquí solo se ve mientras la navegación está en curso
  if (!enabled) return null;

  if (!form) {
    if (!clubQuery.isError) return <Loading />;
    return (
      <SettingsPage title={TITLE}>
        <ErrorState message="No se pudieron cargar los datos del club." onRetry={() => void clubQuery.refetch()} />
      </SettingsPage>
    );
  }

  const set = (patch: Partial<Form>) => setDraft((current) => ({ ...(current ?? form), ...patch }));

  const discard = () => {
    setDraft(null);
    fiscal.discard();
    setAttempts(0);
    setServerError(null);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dirty || save.isPending || fiscal.isSaving) return;
    setAttempts((n) => n + 1);
    // Nombre y ciudad solo se exigen si se guardan los datos del club: con solo lo fiscal tocado no bloquean
    if (clubChanges > 0 && (!form.name.trim() || !form.city.trim())) {
      focusFirstError.current = true;
      return;
    }
    setServerError(null);
    if (clubChanges > 0) save.mutate(form);
    if (fiscal.changes > 0) fiscal.save((e2) => setServerError(e2.message || "No se han podido guardar los datos fiscales."));
  };

  return (
    <SettingsPage title={TITLE}>
      <div className="space-y-5">
        {/* Banner "pendiente de configurar" cuando active=false */}
        {club && !club.active && (
          <Banner tone="warning" title="Tu club está pendiente de configurar">
            Mientras no rellenes el nombre y la ciudad reales, tu club no aparecerá en la app pública de jugadores.
            Al guardar con datos válidos se activará automáticamente.
          </Banner>
        )}
        {club && club.active && (
          <Banner tone="success">
            Tu club está <strong>activo</strong> y visible en la app.
          </Banner>
        )}
        {!canWrite && (
          <Banner tone="info">Puedes ver los datos del club, pero tu rol no permite cambiarlos.</Banner>
        )}

        <form id="datos-club" ref={formRef} noValidate onSubmit={submit} aria-busy={save.isPending || undefined} className="space-y-5">
          <fieldset disabled={!canWrite} className="min-w-0 space-y-5">
            <Card title="Datos del club" padding="lg">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Nombre del club" error={issues.name}>
                  <Input value={form.name} onChange={(e) => set({ name: e.target.value })} />
                </Field>
                <Field label="Ciudad" error={issues.city}>
                  <Input value={form.city} onChange={(e) => set({ city: e.target.value })} />
                </Field>
                <Field label="Provincia" optional>
                  <Select value={form.province} onChange={(e) => set({ province: e.target.value })} options={PROVINCE_OPTIONS} />
                </Field>
                <Field
                  label="Zona horaria"
                  hint="La de todo el club: reservas, caja, escuela y ligas, también lo ya creado. Los torneos nuevos la copian al crearse."
                >
                  <Select
                    value={form.timezone}
                    onChange={(e) => set({ timezone: e.target.value })}
                    options={timeZoneOptions(form.timezone)}
                  />
                </Field>
                <Field label="Teléfono" optional>
                  <PhoneInput value={form.phone} onChange={(e) => set({ phone: e.target.value })} />
                </Field>
                <Field label="Email de contacto" optional>
                  <Input type="email" value={form.contactEmail} onChange={(e) => set({ contactEmail: e.target.value })} />
                </Field>
                <Field label="Dirección" optional className="sm:col-span-2">
                  <Input
                    value={form.address}
                    onChange={(e) => set({ address: e.target.value })}
                    placeholder="Calle, número, código postal..."
                  />
                </Field>
                <Field label="Web" optional>
                  <Input
                    inputMode="url"
                    value={form.website}
                    onChange={(e) => set({ website: e.target.value })}
                    placeholder="https://..."
                  />
                </Field>
                <Field label="Instagram (sin @)" optional>
                  <Input value={form.instagram} onChange={(e) => set({ instagram: e.target.value })} placeholder="miclub" />
                </Field>
                <Field label="Facebook" optional>
                  <Input
                    value={form.facebook}
                    onChange={(e) => set({ facebook: e.target.value })}
                    placeholder="miclub o https://facebook.com/miclub"
                  />
                </Field>
                <Field label="TikTok (sin @)" optional>
                  <Input value={form.tiktok} onChange={(e) => set({ tiktok: e.target.value })} placeholder="miclub" />
                </Field>
              </div>
            </Card>
          </fieldset>

          {/* Datos fiscales: solo propietario y gestor (el back los niega al resto) */}
          {clubId && canSeeFiscal && <ClubFiscalCard draft={fiscal} disabled={!canWrite} />}
        </form>

        {/* El logo se sube al elegirlo: no es del «Guardar», así que va fuera del formulario */}
        <Card title="Logo" padding="lg">
          <div className="flex items-center gap-4">
            <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-surface-muted">
              {club?.logoUrl ? (
                <Image
                  src={club.logoUrl}
                  alt="Logo de tu club"
                  width={80}
                  height={80}
                  unoptimized
                  className="size-full object-contain"
                />
              ) : (
                <ImagePlus aria-hidden className="size-6 text-muted-foreground" />
              )}
            </div>
            {canWrite && (
              <div className="space-y-1.5">
                <input
                  ref={logoInput}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleLogoFile}
                  className="hidden"
                  aria-label="Elegir logo"
                />
                <Button
                  variant="secondary"
                  iconStart={ImagePlus}
                  loading={uploadLogo.isPending}
                  onClick={() => logoInput.current?.click()}
                >
                  {club?.logoUrl ? "Cambiar logo" : "Subir logo"}
                </Button>
                <p className="text-sm text-muted-foreground">JPEG, PNG o WEBP de hasta 2 MB. Se guarda al subirlo.</p>
              </div>
            )}
          </div>
        </Card>

        {/* Plan con AMT: propietario y gestor (el back lo niega al resto) */}
        {clubId && canSeeFiscal && <ClubAmtPlanCard clubId={clubId} />}

        {/* Pistas del club: alta, orden y bloqueos. Los atributos de reserva y las duraciones, en «Pistas» */}
        {clubId && (
          <Card title="Pistas" padding="lg">
            <p className="mb-4 text-sm text-muted-foreground">
              Gestiona las pistas de tu club y sus bloqueos puntuales. Al crear un torneo, las pistas activas estarán
              disponibles para programar partidos.
            </p>
            <CourtsManager clubId={clubId} />
          </Card>
        )}

        {serverError && <Banner tone="danger">{serverError}</Banner>}

        <ActionBar
          visible={dirty}
          status={formatCount(changes, "cambio sin guardar", "cambios sin guardar")}
          secondary={
            <Button type="button" variant="secondary" size="md" disabled={save.isPending || fiscal.isSaving} onClick={discard}>
              Descartar
            </Button>
          }
          primary={
            <Button type="submit" form="datos-club" size="lg" loading={save.isPending || fiscal.isSaving} loadingLabel="Guardando…">
              Guardar
            </Button>
          }
        />
      </div>
      {leaveGuard}
    </SettingsPage>
  );
}
