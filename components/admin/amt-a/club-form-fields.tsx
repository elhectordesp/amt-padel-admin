"use client";

import { MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, PhoneInput } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { PROVINCES, PROVINCE_TO_CCAA } from "@/lib/constants/spain";
import { timeZoneOptions } from "@/lib/utils/time-zone";
import type { GeocodeLogEntry } from "@/components/admin/amt-a/club-geocode";
import type { ClubFormState } from "@/components/admin/amt-a/club-form-state";

const PROVINCE_OPTIONS = PROVINCES.map((p) => ({ value: p, label: p }));

/** Los datos del club, en tres bloques: datos, ubicación y contacto. */
export function ClubFormFields({
  form,
  set,
  geocoding,
  geocodeLog,
  onGeocode,
}: {
  form: ClubFormState;
  set: (key: keyof ClubFormState, value: string | boolean) => void;
  geocoding: boolean;
  geocodeLog: readonly GeocodeLogEntry[];
  onGeocode: () => void;
}) {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Nombre">
          <Input value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="Club Padel Pozuelo" />
        </Field>
        <Field label="Ciudad">
          <Input value={form.city} onChange={(e) => set("city", e.target.value)} placeholder="Madrid" />
        </Field>
        <Field label="Provincia" optional>
          <Select value={form.province} onChange={(e) => set("province", e.target.value)} options={PROVINCE_OPTIONS}>
            <option value="">Sin especificar</option>
          </Select>
        </Field>
        <Field label="Comunidad autónoma" hint="Se rellena sola con la provincia.">
          <Input readOnly value={form.province ? (PROVINCE_TO_CCAA[form.province] ?? "—") : "—"} />
        </Field>
      </div>

      <Field label="Zona horaria" hint="La de sus torneos nuevos: sus horas se interpretan en esta zona.">
        <Select value={form.timezone} onChange={(e) => set("timezone", e.target.value)} options={timeZoneOptions(form.timezone)} />
      </Field>

      <Field label="Dirección" optional>
        <Input value={form.address} onChange={(e) => set("address", e.target.value)} placeholder="Calle Ejemplo 12, 28001 Madrid" />
      </Field>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium">
            Coordenadas GPS <span className="font-normal text-muted-foreground">(opcional)</span>
          </p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            iconStart={MapPin}
            loading={geocoding}
            loadingLabel="Geocodificando…"
            onClick={onGeocode}
          >
            Geocodificar
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Latitud">
            <Input value={form.lat} onChange={(e) => set("lat", e.target.value)} placeholder="40.4168" inputMode="decimal" />
          </Field>
          <Field label="Longitud">
            <Input value={form.lng} onChange={(e) => set("lng", e.target.value)} placeholder="-3.7038" inputMode="decimal" />
          </Field>
        </div>
        <p className="text-xs text-muted-foreground">
          Busca primero por nombre y ciudad, luego por dirección y ciudad, y por último solo por ciudad.
        </p>
        {geocodeLog.length > 0 && (
          <ul aria-label="Intentos de geocodificación" className="space-y-1 rounded-lg border border-border bg-surface-muted p-2 text-xs">
            {geocodeLog.map((entry, i) => (
              <li key={i}>
                <span className="text-muted-foreground">↳ «{entry.query}»</span>
                {entry.found ? (
                  <span className="ml-1 font-medium text-success">Encontrado: {entry.found}</span>
                ) : (
                  <span className="ml-1 font-medium text-danger">Sin resultado</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Teléfono" optional>
          <PhoneInput value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="+34 600 000 000" />
        </Field>
        <Field label="Email de contacto" optional>
          <Input type="email" value={form.contactEmail} onChange={(e) => set("contactEmail", e.target.value)} placeholder="info@clubejemplo.com" />
        </Field>
        <Field label="Web" optional>
          <Input value={form.website} onChange={(e) => set("website", e.target.value)} placeholder="https://clubejemplo.com" />
        </Field>
        <Field label="Instagram" optional>
          <Input value={form.instagram} onChange={(e) => set("instagram", e.target.value)} placeholder="@clubejemplo" />
        </Field>
      </div>

      <Field label="URL del logo" optional>
        <Input value={form.logoUrl} onChange={(e) => set("logoUrl", e.target.value)} placeholder="https://..." />
      </Field>

      <Switch label="Club asociado AMT" checked={form.isAmtPartner} onCheckedChange={(next) => set("isAmtPartner", next)} />
    </div>
  );
}
