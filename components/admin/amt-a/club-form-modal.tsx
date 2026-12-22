"use client";

import { useId, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { toast } from "@/lib/toast";
import { adminService } from "@/lib/services/admin";
import { ClubAmtPlanEditor } from "@/components/admin/amt-a/club-amt-plan-editor";
import { ClubFormFields } from "@/components/admin/amt-a/club-form-fields";
import { EMAIL_RE, clubFormFrom, type ClubFormState } from "@/components/admin/amt-a/club-form-state";
import { geocodeStrategies, searchNominatim, type GeocodeLogEntry } from "@/components/admin/amt-a/club-geocode";
import { ClubStatusNote } from "@/components/admin/amt-a/club-status";
import type { Club } from "@/types";

/**
 * Alta y edición de un club. El alta es en dos pasos: los datos del club y el
 * email de su primer propietario. El club se crea inactivo y se activa al salir
 * la invitación; si falla, queda oculto y se reintenta solo la invitación.
 */
export function ClubFormModal({ club, onClose }: { club?: Club; onClose: () => void }) {
  const qc = useQueryClient();
  const formId = useId();
  const isEditing = !!club;

  // Lo que traía el formulario al abrirlo, para saber si hay cambios sin guardar
  const [initial] = useState(() => clubFormFrom(club));
  const [form, setForm] = useState<ClubFormState>(initial);
  const [step, setStep] = useState<1 | 2>(1);
  const [ownerEmail, setOwnerEmail] = useState("");
  const [created, setCreated] = useState<Club | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [geocoding, setGeocoding] = useState(false);
  const [geocodeLog, setGeoLog] = useState<GeocodeLogEntry[]>([]);

  const set = (key: keyof ClubFormState, value: string | boolean) => setForm((f) => ({ ...f, [key]: value }));

  const geocode = async () => {
    if (!form.city && !form.address && !form.name) {
      toast.error("El club necesita al menos nombre o ciudad");
      return;
    }
    setGeocoding(true);
    setGeoLog([]);
    try {
      for (const query of geocodeStrategies(form)) {
        const data = await searchNominatim(query);
        const found = data[0]?.display_name ?? null;
        setGeoLog((prev) => [...prev, { query, found }]);
        if (data.length > 0) {
          setForm((f) => ({ ...f, lat: data[0].lat, lng: data[0].lon }));
          toast.success(`Encontrado: ${found}`);
          return;
        }
      }
      toast.error("Sin resultados. Revisa el log y ajusta el nombre o dirección.");
    } catch {
      toast.error("Error de red al geocodificar.");
    } finally {
      setGeocoding(false);
    }
  };

  const inviteFailed = useRef(false);
  const createAndInvite = async (payload: Parameters<typeof adminService.clubs.create>[0]): Promise<Club> => {
    inviteFailed.current = false;
    setInviteError(null);
    let target = created;
    if (!target) {
      // Nace «por configurar» (fuera de la app): solo se activa cuando la
      // invitación al propietario ha salido, para no dejar un club vacío visible
      target = await adminService.clubs.create({ ...payload, active: false });
      setCreated(target);
      qc.invalidateQueries({ queryKey: ["admin-clubs"] });
    }
    try {
      await adminService.clubs.inviteStaff(target.id, ownerEmail.trim(), ["OWNER"]);
      target = await adminService.clubs.update(target.id, { active: true });
      setCreated(target);
    } catch (e) {
      inviteFailed.current = true;
      setInviteError(e instanceof Error ? e.message : "No se pudo enviar la invitación");
    }
    return target;
  };

  const save = useMutation({
    mutationFn: () => {
      const latN = form.lat.trim() !== "" ? Number(form.lat) : undefined;
      const lngN = form.lng.trim() !== "" ? Number(form.lng) : undefined;
      // Al editar, vaciar un campo manda null (el back lo borra); undefined no cambiaría nada
      const empty = isEditing ? null : undefined;
      const payload = {
        name:         form.name.trim(),
        city:         form.city.trim(),
        province:     form.province.trim()     || empty,
        address:      form.address.trim()      || empty,
        phone:        form.phone.trim()        || empty,
        website:      form.website.trim()      || empty,
        instagram:    form.instagram.trim()    || empty,
        logoUrl:      form.logoUrl.trim()      || empty,
        contactEmail: form.contactEmail.trim() || empty,
        isAmtPartner: form.isAmtPartner,
        lat:          latN != null && !isNaN(latN) ? latN : undefined,
        lng:          lngN != null && !isNaN(lngN) ? lngN : undefined,
        // La heredan los torneos nuevos del club
        timezone:     form.timezone,
      };
      if (isEditing) return adminService.clubs.update(club!.id, payload);
      return createAndInvite(payload);
    },
    onSuccess: (saved: Club | undefined) => {
      qc.invalidateQueries({ queryKey: ["admin-clubs"] });
      // Alta con la invitación fallida: el club queda creado y se queda el
      // diálogo abierto para reintentar
      if (!isEditing && inviteFailed.current) return;
      // Un club por configurar se activa solo al guardar sus datos reales
      if (isEditing && club?.active === false && saved?.active === true)
        toast.success("Club actualizado y publicado en la app");
      else toast.success(isEditing ? "Club actualizado" : "Club creado");
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.city.trim()) {
      toast.error("Nombre y ciudad son obligatorios");
      return;
    }
    const email = form.contactEmail.trim();
    if (email && !EMAIL_RE.test(email)) {
      toast.error("El email de contacto no parece válido");
      return;
    }
    if (!isEditing && step === 1) {
      setStep(2);
      return;
    }
    if (!isEditing && !EMAIL_RE.test(ownerEmail.trim())) {
      toast.error("Escribe un email válido para el propietario");
      return;
    }
    save.mutate();
  };

  const onOwnerStep = !isEditing && step === 2;
  const dirty = !created && (ownerEmail !== "" || JSON.stringify(form) !== JSON.stringify(initial));
  const title = isEditing ? "Editar club" : step === 1 ? "Nuevo club · 1 de 2" : "Nuevo club · 2 de 2";
  const submitLabel = isEditing
    ? "Guardar cambios"
    : step === 1 ? "Siguiente" : created ? "Reintentar invitación" : "Crear club e invitar";

  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose()}
      title={title}
      size="lg"
      busy={save.isPending}
      dirty={dirty}
      footer={
        <ModalFooter
          secondary={
            onOwnerStep && !created ? (
              <Button variant="secondary" onClick={() => setStep(1)} disabled={save.isPending}>
                Atrás
              </Button>
            ) : (
              <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
                {created ? "Cerrar" : "Cancelar"}
              </Button>
            )
          }
          primary={
            <Button type="submit" form={formId} variant="primary" loading={save.isPending}>
              {submitLabel}
            </Button>
          }
        />
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="space-y-5">
        {club && <ClubStatusNote club={club} />}
        {onOwnerStep ? (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              {created ? (
                <>El club <strong className="text-foreground">{created.name}</strong> ya está creado.</>
              ) : (
                <>Se creará <strong className="text-foreground">{form.name.trim()}</strong> y se invitará a su primer propietario.</>
              )}{" "}
              Recibirá un email para entrar y activar el club.
            </p>
            <Field label="Email del propietario">
              <Input
                type="email"
                autoFocus
                value={ownerEmail}
                onChange={(e) => setOwnerEmail(e.target.value)}
                placeholder="propietario@clubejemplo.com"
              />
            </Field>
            {inviteError && (
              <Banner tone="danger">
                El club se ha creado, pero no se ha podido enviar la invitación: {inviteError}. Revisa el email y reintenta.
              </Banner>
            )}
          </div>
        ) : (
          <>
            <ClubFormFields form={form} set={set} geocoding={geocoding} geocodeLog={geocodeLog} onGeocode={geocode} />
            {/* Solo AMT, y con el club ya creado: se guarda aparte con su botón */}
            {club && <ClubAmtPlanEditor clubId={club.id} />}
          </>
        )}
      </form>
    </Modal>
  );
}
