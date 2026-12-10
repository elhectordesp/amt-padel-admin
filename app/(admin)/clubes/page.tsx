"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Building2, Plus, Pencil, Power, PowerOff, Globe, AtSign,
  MapPin, Phone, Mail, Image as ImageIcon, Loader2, Trophy,
  LayoutGrid, X, Navigation, Search, CalendarCheck, Users,
} from "lucide-react";
import { toast } from "@/lib/toast";
import { Header } from "@/components/admin/header";
import { Pagination, usePagination } from "@/components/admin/pagination";
import { paginate } from "@/lib/utils/pagination";
import { matchesSearch } from "@/lib/utils/search";
import { QuickInviteClubModal } from "@/components/admin/quick-invite-modal";
import { CourtsManager } from "@/components/admin/courts-manager";
import { ClubAmtPlanEditor } from "@/components/admin/club-amt-plan-editor";
import { ClubAccountsToggle, ClubTreasuryToggle } from "@/components/admin/club-accounts-toggle";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ClubBookingsActivationModal } from "@/components/admin/club-bookings-activation-modal";
import { ClubAdminsModal } from "@/components/admin/club-admins-modal";
import { EnterSupportButton } from "@/components/admin/support-mode";
import { adminService } from "@/lib/services/admin";
import {
  clubStatus, toggleConfirm, type ClubStatus, type ClubToggle, type ToggleConfirm,
} from "@/lib/utils/club-status";
import { PROVINCES, PROVINCE_TO_CCAA } from "@/lib/constants/spain";
import { DEFAULT_TIME_ZONE, timeZoneOptions, tournamentTimeZone } from "@/lib/utils/time-zone";
import type { Club } from "@/types";

// ── CourtsPanel (modal wrapper sobre <CourtsManager>) ─────────────────────

function CourtsPanel({
  club,
  onClose,
}: {
  club: Club;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-md max-h-[85vh] flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border shrink-0">
          <div className="flex items-center gap-2">
            <LayoutGrid size={16} className="text-[#D4AF37]" />
            <h2 className="font-heading text-base">Pistas — {club.name}</h2>
          </div>
          <button
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground text-xl leading-none"
          >
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4">
          <CourtsManager clubId={club.id} />
        </div>
      </div>
    </div>
  );
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ── ClubModal ──────────────────────────────────────────────────────────────

const EMPTY_FORM = {
  name: "", city: "", province: "", address: "", phone: "", website: "",
  instagram: "", logoUrl: "", contactEmail: "", isAmtPartner: true,
  lat: "", lng: "", timezone: DEFAULT_TIME_ZONE,
};
type FormState = typeof EMPTY_FORM & { isAmtPartner: boolean };

function ClubModal({
  club, onClose,
}: {
  club?: Club;
  onClose: () => void;
}) {
  const qc        = useQueryClient();
  const isEditing = !!club;

  const [form,         setForm]         = useState<FormState>(() =>
    club
      ? {
          name:         club.name,
          city:         club.city,
          province:     club.province     ?? "",
          address:      club.address      ?? "",
          phone:        club.phone        ?? "",
          website:      club.website      ?? "",
          instagram:    club.instagram    ?? "",
          logoUrl:      club.logoUrl      ?? "",
          contactEmail: club.contactEmail ?? "",
          isAmtPartner: club.isAmtPartner ?? true,
          lat:          club.lat != null ? String(club.lat) : "",
          lng:          club.lng != null ? String(club.lng) : "",
          timezone:     tournamentTimeZone(club),
        }
      : { ...EMPTY_FORM }
  );
  // Alta de un club nuevo en dos pasos: datos del club y email de su primer
  // propietario. El club se crea inactivo y se activa al salir la invitación;
  // si falla, queda oculto y se reintenta solo la invitación.
  const [step,         setStep]         = useState<1 | 2>(1);
  const [ownerEmail,   setOwnerEmail]   = useState("");
  const [created,      setCreated]      = useState<Club | null>(null);
  const [inviteError,  setInviteError]  = useState<string | null>(null);
  const [geocoding, setGeocoding] = useState(false);
  const [geocodeLog, setGeoLog]   = useState<{ query: string; found: string | null }[]>([]);

  const set = (k: keyof FormState, v: string | boolean) =>
    setForm((f) => ({ ...f, [k]: v }));

  const geocode = async () => {
    if (!form.city && !form.address && !form.name) {
      toast.error("El club necesita al menos nombre o ciudad");
      return;
    }
    setGeocoding(true);
    setGeoLog([]);

    type NomResult = { lat: string; lon: string; display_name: string };
    const tryFetch = async (q: string): Promise<NomResult[]> => {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=es&q=${encodeURIComponent(q)}`,
        { headers: { "Accept-Language": "es" } },
      );
      return res.json();
    };

    // Estrategias en orden: nombre+ciudad, dirección+ciudad, solo ciudad
    const strategies = [
      [form.name, form.city].filter(Boolean).join(", "),
      [form.address, form.city].filter(Boolean).join(", "),
      form.city,
    ].filter((q, i, arr) => q && arr.indexOf(q) === i); // únicas y no vacías

    try {
      for (const q of strategies) {
        const data = await tryFetch(q);
        const found = data[0]?.display_name ?? null;
        setGeoLog((prev) => [...prev, { query: q, found }]);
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
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
          <h2 className="font-heading text-lg">
            {isEditing ? "Editar club" : step === 1 ? "Nuevo club · 1 de 2" : "Nuevo club · 2 de 2"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground text-xl leading-none"
          >
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {club && <ClubStatusNote club={club} />}
          {!isEditing && step === 2 && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                {created
                  ? <>El club <strong className="text-foreground">{created.name}</strong> ya está creado.</>
                  : <>Se creará <strong className="text-foreground">{form.name.trim()}</strong> y se invitará a su primer propietario.</>}
                {" "}Recibirá un email para entrar y activar el club.
              </p>
              <label className="space-y-1.5 block">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                  Email del propietario <span className="text-destructive">*</span>
                </span>
                <input
                  type="email"
                  autoFocus
                  value={ownerEmail}
                  onChange={(e) => setOwnerEmail(e.target.value)}
                  placeholder="propietario@clubejemplo.com"
                  className="w-full h-9 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                />
              </label>
              {inviteError && (
                <p role="alert" className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
                  El club se ha creado, pero no se ha podido enviar la invitación: {inviteError}. Revisa el email y reintenta.
                </p>
              )}
            </div>
          )}
          <div className={!isEditing && step === 2 ? "hidden" : "space-y-4"}>
          {/* Name + City */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Nombre <span className="text-destructive">*</span>
              </span>
              <input
                value={form.name}
                onChange={(e) => set("name", e.target.value)}
                placeholder="Club Padel Pozuelo"
                className="w-full h-9 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Ciudad <span className="text-destructive">*</span>
              </span>
              <input
                value={form.city}
                onChange={(e) => set("city", e.target.value)}
                placeholder="Madrid"
                className="w-full h-9 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
              />
            </label>
          </div>

          {/* Province + CCAA (derived) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Provincia</span>
              <select
                value={form.province}
                onChange={(e) => set("province", e.target.value)}
                className="w-full h-9 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
              >
                <option value="">— Sin especificar —</option>
                {PROVINCES.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </label>
            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide block">
                Comunidad Autónoma <span className="opacity-50">(auto)</span>
              </span>
              <div className="h-9 rounded-md border border-border bg-secondary/50 px-3 flex items-center text-sm text-muted-foreground">
                {form.province ? (PROVINCE_TO_CCAA[form.province] ?? "—") : "—"}
              </div>
            </div>
          </div>

          {/* Zona horaria: la heredan sus torneos nuevos */}
          <label className="space-y-1.5 block">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Zona horaria</span>
            <select
              value={form.timezone}
              onChange={(e) => set("timezone", e.target.value)}
              className="w-full h-9 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
            >
              {timeZoneOptions(form.timezone).map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
            <span className="text-xs text-muted-foreground block">
              La de sus torneos nuevos: sus horas se interpretan en esta zona.
            </span>
          </label>

          {/* Address */}
          <label className="space-y-1.5 block">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
              <MapPin size={11} /> Dirección
            </span>
            <input
              value={form.address}
              onChange={(e) => set("address", e.target.value)}
              placeholder="Calle Ejemplo 12, 28001 Madrid"
              className="w-full h-9 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
            />
          </label>

          {/* Coordenadas GPS */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
                <Navigation size={11} /> Coordenadas GPS
              </span>
              <button
                type="button"
                onClick={geocode}
                disabled={geocoding}
                className="flex items-center gap-1.5 px-3 py-1 text-xs rounded-md border border-[#D4AF37]/50 bg-[#D4AF37]/10 text-[#D4AF37] hover:bg-[#D4AF37]/20 disabled:opacity-50 transition-colors"
              >
                {geocoding ? <Loader2 size={11} className="animate-spin" /> : <MapPin size={11} />}
                {geocoding ? "Geocodificando…" : "Geocodificar"}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                value={form.lat}
                onChange={(e) => set("lat", e.target.value)}
                placeholder="40.4168 (latitud)"
                className="h-9 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
              />
              <input
                value={form.lng}
                onChange={(e) => set("lng", e.target.value)}
                placeholder="-3.7038 (longitud)"
                className="h-9 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
              />
            </div>
            <p className="text-[11px] text-muted-foreground">
              Busca primero por nombre+ciudad, luego dirección+ciudad, luego solo ciudad.
            </p>
            {geocodeLog.length > 0 && (
              <div className="mt-1 space-y-0.5 rounded-md border border-border bg-secondary/40 p-2">
                {geocodeLog.map((entry, i) => (
                  <div key={i} className="text-[10px] font-mono leading-4">
                    <span className="text-muted-foreground">↳ &quot;{entry.query}&quot;</span>
                    {entry.found
                      ? <span className="text-green-500 ml-1">✓ {entry.found}</span>
                      : <span className="text-destructive ml-1">✗ sin resultado</span>
                    }
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Phone + Email */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
                <Phone size={11} /> Teléfono
              </span>
              <input
                value={form.phone}
                onChange={(e) => set("phone", e.target.value)}
                placeholder="+34 600 000 000"
                className="w-full h-9 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
                <Mail size={11} /> Email contacto
              </span>
              <input
                type="email"
                value={form.contactEmail}
                onChange={(e) => set("contactEmail", e.target.value)}
                placeholder="info@clubejemplo.com"
                className="w-full h-9 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
              />
            </label>
          </div>

          {/* Website + Instagram */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
                <Globe size={11} /> Web
              </span>
              <input
                value={form.website}
                onChange={(e) => set("website", e.target.value)}
                placeholder="https://clubejemplo.com"
                className="w-full h-9 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
                <AtSign size={11} /> Instagram
              </span>
              <input
                value={form.instagram}
                onChange={(e) => set("instagram", e.target.value)}
                placeholder="@clubejemplo"
                className="w-full h-9 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
              />
            </label>
          </div>

          {/* Logo URL */}
          <label className="space-y-1.5 block">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
              <ImageIcon size={11} /> URL del logo
            </span>
            <input
              value={form.logoUrl}
              onChange={(e) => set("logoUrl", e.target.value)}
              placeholder="https://..."
              className="w-full h-9 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
            />
          </label>

          {/* Partner toggle */}
          <label className="flex items-center gap-3 cursor-pointer">
            <div
              className={`relative w-10 h-5 rounded-full transition-colors ${form.isAmtPartner ? "bg-[#D4AF37]" : "bg-secondary"}`}
              onClick={() => set("isAmtPartner", !form.isAmtPartner)}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${form.isAmtPartner ? "translate-x-5" : "translate-x-0"}`}
              />
            </div>
            <span className="text-sm text-foreground">Club asociado AMT</span>
          </label>

          {/* Solo AMT, y con el club ya creado: se guarda aparte con su botón */}
          {club && <ClubAmtPlanEditor clubId={club.id} />}

          </div>

          <div className="flex justify-end gap-3 pt-2">
            {!isEditing && step === 2 && !created ? (
              <button
                type="button"
                onClick={() => setStep(1)}
                className="px-4 py-2 text-sm rounded-md border border-border text-muted-foreground hover:text-foreground"
              >
                Atrás
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm rounded-md border border-border text-muted-foreground hover:text-foreground"
              >
                {created ? "Cerrar" : "Cancelar"}
              </button>
            )}
            <button
              type="submit"
              disabled={save.isPending}
              className="px-5 py-2 text-sm rounded-md bg-[#D4AF37] text-[#0C0C0C] font-semibold hover:bg-[#C9A227] disabled:opacity-50 flex items-center gap-2"
            >
              {save.isPending && <Loader2 size={14} className="animate-spin" />}
              {isEditing
                ? "Guardar cambios"
                : step === 1 ? "Siguiente" : created ? "Reintentar invitación" : "Crear club e invitar"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── ClubCard ───────────────────────────────────────────────────────────────

/** Etiqueta del estado de un club inactivo (en la tarjeta y en la ficha). */
function ClubStatusBadge({ status }: { status: ClubStatus }) {
  if (status === "deactivated")
    return (
      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-destructive/10 border border-destructive/30 text-destructive whitespace-nowrap">
        Desactivado
      </span>
    );
  if (status === "pending")
    return (
      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-500 whitespace-nowrap">
        Por configurar
      </span>
    );
  return null;
}

/** En la ficha: por qué está inactivo (se cambia desde la tarjeta). */
function ClubStatusNote({ club }: { club: Club }) {
  const status = clubStatus(club);
  if (status === "deactivated" && club.deactivatedAt)
    return (
      <div className="flex items-start gap-2 rounded-md border border-border bg-secondary/40 p-3 text-xs text-muted-foreground">
        <ClubStatusBadge status={status} />
        <p>
          {`AMT lo desactivó el ${new Date(club.deactivatedAt).toLocaleDateString("es-ES")}: no sale en la app y su admin no puede entrar al panel. Se reactiva desde la tarjeta.`}
        </p>
      </div>
    );
  if (status === "pending")
    return (
      <div className="flex items-start gap-2 rounded-md border border-border bg-secondary/40 p-3 text-xs text-muted-foreground">
        <ClubStatusBadge status={status} />
        {club.pendingSetup === false ? (
          <p>Ya tiene sus datos, pero sigue sin activar y no sale en la app. Actívalo con «Activar club» en su tarjeta.</p>
        ) : (
          <p>Tiene el nombre o la ciudad de relleno. Se activará y saldrá en la app en cuanto se guarden su nombre y su ciudad reales (también si lo haces tú aquí).</p>
        )}
      </div>
    );
  return null;
}

/** El botón refleja cómo está el club: encendido solo si está activo. */
function PowerIcon({ active }: { active: boolean }) {
  return active
    ? <Power size={13} className="text-green-400" />
    : <PowerOff size={13} className="text-destructive" />;
}

function ClubCard({
  club, onEdit, onCourts, onBookings, onAdmins,
}: {
  club: Club;
  onEdit: (c: Club) => void;
  onCourts: (c: Club) => void;
  onBookings: (c: Club) => void;
  onAdmins: (c: Club) => void;
}) {
  const qc = useQueryClient();
  const status = clubStatus(club);
  const button = toggleConfirm(club);
  // La confirmación se queda como era al abrirla: un refresco de la lista no la cambia
  const [confirm, setConfirm] = useState<ToggleConfirm | null>(null);

  // El club y la acción van en las variables. El modal sigue en carga hasta
  // que la lista vuelve a pedirse (se espera al invalidateQueries)
  const toggle = useMutation({
    mutationFn: ({ id, action }: { id: string; action: ClubToggle }): Promise<Club | undefined> =>
      action === "deactivate"
        ? adminService.clubs.deactivate(id)
        : adminService.clubs.update(id, { active: true }),
    onSuccess: async (updated, { action }) => {
      await qc.invalidateQueries({ queryKey: ["admin-clubs"] });
      setConfirm(null);
      if (action === "deactivate") toast.success("Club desactivado");
      // Reactivado pero aún por configurar: no sale en la app todavía
      else if (updated?.status === "pending")
        toast.success("Club reactivado. Sigue por configurar: saldrá en la app cuando su admin ponga sus datos.");
      else toast.success(action === "reactivate" ? "Club reactivado" : "Club activado");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <>
    {/* Fuera de la tarjeta: la opacidad del club inactivo no le llega */}
    {confirm && (
      <ConfirmModal
        open
        title={confirm.title}
        description={confirm.description}
        confirmLabel={confirm.label}
        danger={confirm.danger}
        loading={toggle.isPending}
        onClose={() => { if (!toggle.isPending) setConfirm(null); }}
        onConfirm={() => toggle.mutate({ id: club.id, action: confirm.action })}
      />
    )}
    <div className={`bg-card border rounded-lg p-5 space-y-3 transition-opacity ${status !== "active" ? "opacity-60" : ""}`}>
      {/* Header row: el nombre se lleva el ancho; la etiqueta de estado, debajo */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          {club.logoUrl ? (
            <Image
              src={club.logoUrl}
              alt={club.name}
              width={40}
              height={40}
              unoptimized
              className="rounded-lg object-contain bg-secondary border border-border p-1 shrink-0"
            />
          ) : (
            <div className="w-10 h-10 rounded-lg bg-secondary border border-border flex items-center justify-center shrink-0">
              <Building2 size={18} className="text-muted-foreground" />
            </div>
          )}
          <div className="min-w-0">
            {/* Hasta dos líneas: en la rejilla de 3 columnas el nombre no se queda en nada */}
            <p className="font-semibold text-sm line-clamp-2 break-words" title={club.name}>{club.name}</p>
            <p className="text-xs text-muted-foreground flex items-center gap-1 min-w-0">
              <MapPin size={10} className="shrink-0" />
              <span className="truncate">{club.city}{club.autonomousCommunity ? ` · ${club.autonomousCommunity}` : ""}</span>
            </p>
            {/* Las etiquetas, debajo del nombre: a la derecha solo los botones */}
            {(status === "deactivated" || status === "pending" || club.isAmtPartner || club.hasOwner === false) && (
              <div className="mt-1 flex flex-wrap items-center gap-1">
                <ClubStatusBadge status={status} />
                {club.hasOwner === false && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-destructive/10 border border-destructive/30 text-destructive whitespace-nowrap">
                    Sin propietario
                  </span>
                )}
                {club.isAmtPartner && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[rgba(212,175,55,0.12)] border border-[rgba(212,175,55,0.3)] text-[#D4AF37]">
                    AMT
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            onClick={() => onCourts(club)}
            className="p-2 sm:p-1.5 rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground"
            title="Gestionar pistas"
            aria-label="Gestionar pistas"
          >
            <LayoutGrid size={13} />
          </button>
          <button
            onClick={() => onBookings(club)}
            className="p-2 sm:p-1.5 rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground"
            title="Reservas del club"
            aria-label="Reservas del club"
          >
            <CalendarCheck size={13} />
          </button>
          <button
            onClick={() => onAdmins(club)}
            className="p-2 sm:p-1.5 rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground"
            title="Administradores del club"
            aria-label="Administradores del club"
          >
            <Users size={13} />
          </button>
          <EnterSupportButton clubId={club.id} clubName={club.name} />
          <button
            onClick={() => onEdit(club)}
            className="p-2 sm:p-1.5 rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground"
            title="Editar club"
            aria-label="Editar club"
          >
            <Pencil size={13} />
          </button>
          <button
            onClick={() => setConfirm(button)}
            disabled={toggle.isPending}
            className="p-2 sm:p-1.5 rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground"
            title={button.label}
            aria-label={`${button.label} club`}
          >
            {toggle.isPending
              ? <Loader2 size={13} className="animate-spin" />
              : <PowerIcon active={status === "active"} />
            }
          </button>
        </div>
      </div>

      {/* Un club por configurar: lo que falta, a la vista */}
      {status === "pending" && (club.pendingSetup === false || club.hasOwner === false) && (
        <div className="flex flex-wrap gap-2">
          {club.pendingSetup === false && (
            <button
              onClick={() => toggle.mutate({ id: club.id, action: "activate" })}
              disabled={toggle.isPending}
              className="px-3 py-1.5 text-xs rounded-md bg-[#D4AF37] text-[#0C0C0C] font-semibold hover:bg-[#C9A227] disabled:opacity-50"
            >
              Activar club
            </button>
          )}
          {club.hasOwner === false && (
            <button
              onClick={() => onAdmins(club)}
              className="px-3 py-1.5 text-xs rounded-md border border-[rgba(212,175,55,0.4)] text-[#D4AF37] font-semibold hover:bg-[rgba(212,175,55,0.08)]"
            >
              Invitar al propietario
            </button>
          )}
        </div>
      )}

      {/* Details */}
      <div className="space-y-1 text-xs text-muted-foreground">
        {club.address && (
          <p className="flex items-center gap-1.5 truncate">
            <MapPin size={10} className="shrink-0" /> {club.address}
          </p>
        )}
        {club.phone && (
          <p className="flex items-center gap-1.5">
            <Phone size={10} className="shrink-0" /> {club.phone}
          </p>
        )}
        {(club.website || club.instagram) && (
          <div className="flex items-center gap-3">
            {club.website && (
              <a href={club.website} target="_blank" rel="noreferrer" className="flex items-center gap-1 hover:text-foreground">
                <Globe size={10} /> Web
              </a>
            )}
            {club.instagram && (
              <a href={`https://instagram.com/${club.instagram.replace("@", "")}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 hover:text-foreground">
                <AtSign size={10} /> {club.instagram}
              </a>
            )}
          </div>
        )}
      </div>

      {/* Módulo Cuentas: lo enciende AMT a mano, club a club */}
      <ClubAccountsToggle clubId={club.id} enabled={club.accountsEnabled === true} />
      {/* Socios y tesorería: sobre Cuentas, también a mano de AMT */}
      <ClubTreasuryToggle
        clubId={club.id}
        enabled={club.treasuryEnabled === true}
        accountsEnabled={club.accountsEnabled === true}
      />

      {/* Tournament count */}
      {(club.tournamentCount ?? 0) > 0 && (
        <p className="text-[10px] text-muted-foreground flex items-center gap-1 pt-1 border-t border-border">
          <Trophy size={9} /> {club.tournamentCount} torneo{club.tournamentCount !== 1 ? "s" : ""}
        </p>
      )}
    </div>
    </>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────

export default function ClubesPage() {
  const qc = useQueryClient();
  const [modal,        setModal]        = useState<{ open: boolean; club?: Club }>({ open: false });
  const [quickInvite,  setQuickInvite]  = useState(false);
  const [courtsClub,   setCourtsClub]   = useState<Club | null>(null);
  const [bookingsClub, setBookingsClub] = useState<Club | null>(null);
  const [adminsClub,   setAdminsClub]   = useState<Club | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const [search,       setSearch]       = useState("");
  const { page, setPage, pageSize, setPageSize } = usePagination();

  const { data: clubs = [], isLoading } = useQuery({
    queryKey:  ["admin-clubs", "all"],
    queryFn:   () => adminService.clubs.list(true),
  });

  // Los «por configurar» (el alta con la invitación fallida, por ejemplo) se
  // ven siempre: tienen cosas pendientes (activar, invitar al propietario)
  const active   = clubs.filter((c) => c.active !== false);
  const pending  = clubs.filter((c) => clubStatus(c) === "pending");
  const inactive = clubs.filter((c) => c.active === false && clubStatus(c) !== "pending");
  const displayed = showInactive ? clubs : [...active, ...pending];
  const noCoords  = displayed.filter((c) => c.lat == null || c.lng == null);
  // Por nombre, ciudad o provincia, sin tildes
  const found = displayed.filter((c) => matchesSearch(search, c.name, c.city, c.province));
  const pageClubs = paginate(found, page, pageSize);

  const batchGeocode = useMutation({
    mutationFn: () => adminService.clubs.geocodeBatch(),
    onSuccess:  (r) => {
      qc.invalidateQueries({ queryKey: ["admin-clubs"] });
      const errPart = r.errors.length > 0 ? `, ${r.errors.length} error${r.errors.length !== 1 ? "es" : ""}` : "";
      toast.success(`Geocodificado: ${r.updated} actualizado${r.updated !== 1 ? "s" : ""}, ${r.skipped} sin resultado${errPart}`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <>
      {modal.open && (
        <ClubModal
          club={modal.club}
          onClose={() => setModal({ open: false })}
        />
      )}
      <QuickInviteClubModal
        open={quickInvite}
        onClose={() => setQuickInvite(false)}
      />
      {courtsClub && (
        <CourtsPanel
          club={courtsClub}
          onClose={() => setCourtsClub(null)}
        />
      )}
      {bookingsClub && (
        <ClubBookingsActivationModal
          club={bookingsClub}
          onClose={() => setBookingsClub(null)}
        />
      )}
      {adminsClub && (
        <ClubAdminsModal
          club={adminsClub}
          onClose={() => setAdminsClub(null)}
        />
      )}

      <Header title="Clubes" />

      <div className="p-4 sm:p-6 space-y-5 sm:space-y-6 max-w-5xl mx-auto">
        {/* Toolbar */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <p className="text-sm text-muted-foreground">
              {active.length} club{active.length !== 1 ? "s" : ""} activo{active.length !== 1 ? "s" : ""}
              {pending.length > 0 && ` · ${pending.length} por configurar`}
              {inactive.length > 0 && ` · ${inactive.length} desactivado${inactive.length !== 1 ? "s" : ""}`}
            </p>
            {inactive.length > 0 && <button
              onClick={() => { setShowInactive((v) => !v); setPage(1); }}
              className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-2"
            >
              {showInactive ? "Ocultar inactivos" : "Ver inactivos"}
            </button>}
          </div>
          <div className="flex items-center gap-2">
            {noCoords.length > 0 && (
              <button
                onClick={() => batchGeocode.mutate()}
                disabled={batchGeocode.isPending}
                title={`Geocodificar ${noCoords.length} club${noCoords.length !== 1 ? "s" : ""} sin coordenadas GPS`}
                className="flex items-center gap-1.5 px-3 py-2 text-sm rounded-md border border-border bg-card hover:bg-muted text-muted-foreground disabled:opacity-50"
              >
                {batchGeocode.isPending
                  ? <Loader2 size={14} className="animate-spin" />
                  : <Navigation size={14} />
                }
                <span className="hidden sm:inline">GPS ({noCoords.length})</span>
              </button>
            )}
            <button
              onClick={() => setQuickInvite(true)}
              className="flex items-center gap-2 px-4 py-2 text-sm rounded-md border border-[rgba(212,175,55,0.4)] text-[#D4AF37] font-semibold hover:bg-[rgba(212,175,55,0.08)]"
              title="Crea un club stub + envía invitación al admin en un solo paso"
            >
              <Plus size={15} /> Invitar admin
            </button>
            <button
              onClick={() => setModal({ open: true })}
              className="flex items-center gap-2 px-4 py-2 text-sm rounded-md bg-[#D4AF37] text-[#0C0C0C] font-semibold hover:bg-[#C9A227]"
            >
              <Plus size={15} /> Nuevo club
            </button>
          </div>
        </div>

        {displayed.length > 0 && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-md bg-secondary border border-border">
            <Search size={14} className="text-muted-foreground shrink-0" />
            <input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Buscar club, ciudad o provincia..."
              className="bg-transparent text-sm text-foreground placeholder:text-muted-foreground outline-none w-full"
            />
          </div>
        )}

        {/* Grid */}
        {isLoading ? (
          <div className="flex justify-center py-16">
            <Loader2 size={24} className="animate-spin text-muted-foreground" />
          </div>
        ) : displayed.length === 0 ? (
          <div className="text-center py-16 space-y-3">
            <Building2 size={36} className="mx-auto text-muted-foreground/40" />
            <p className="text-muted-foreground text-sm">No hay clubes registrados todavía.</p>
            <button
              onClick={() => setModal({ open: true })}
              className="text-[#D4AF37] text-sm hover:underline"
            >
              Crear el primero
            </button>
          </div>
        ) : found.length === 0 ? (
          <p className="text-center py-12 text-sm text-muted-foreground">
            Ningún club coincide con «{search}».
          </p>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {pageClubs.map((club) => (
                <ClubCard
                  key={club.id}
                  club={club}
                  onEdit={(c) => setModal({ open: true, club: c })}
                  onCourts={(c) => setCourtsClub(c)}
                  onBookings={(c) => setBookingsClub(c)}
                  onAdmins={(c) => setAdminsClub(c)}
                />
              ))}
            </div>
            <Pagination
              page={page}
              pageSize={pageSize}
              total={found.length}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
              itemLabel="clubes"
            />
          </>
        )}
      </div>
    </>
  );
}
