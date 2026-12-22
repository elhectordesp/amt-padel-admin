import { IMAGE_URL_MESSAGE, isWebUrl, WEB_URL_MESSAGE } from "@/lib/utils/web-url";
import type { Sponsor, SponsorScope } from "@/types";

/** Lo que se escribe en la ventana de crear o editar un patrocinador. */
export interface SponsorForm {
  name: string;
  imageUrl: string;
  websiteUrl: string;
  tagline: string;
  scope: SponsorScope;
  tournamentId: string;
  autonomousCommunity: string;
  /** Tal cual se escribe: se comprueba al guardar. */
  displayOrder: string;
  active: boolean;
  /** `AAAA-MM-DD`, o vacío. */
  validFrom: string;
  validUntil: string;
}

export type SponsorFormErrors = Partial<Record<"name" | "tournamentId" | "imageUrl" | "websiteUrl" | "displayOrder", string>>;

/** Lo que se manda al back, igual al crear que al editar. */
export type SponsorPayload = Omit<Sponsor, "id" | "createdAt" | "tournament" | "clickCount">;

export const EMPTY_SPONSOR_FORM: SponsorForm = {
  name: "",
  imageUrl: "",
  websiteUrl: "",
  tagline: "",
  scope: "TOURNAMENT",
  tournamentId: "",
  autonomousCommunity: "",
  displayOrder: "0",
  active: true,
  validFrom: "",
  validUntil: "",
};

/** El formulario de un patrocinador que ya existe, o vacío para uno nuevo. */
export function sponsorFormFrom(sponsor?: Sponsor): SponsorForm {
  if (!sponsor) return EMPTY_SPONSOR_FORM;
  return {
    name: sponsor.name,
    imageUrl: sponsor.imageUrl ?? "",
    websiteUrl: sponsor.websiteUrl ?? "",
    tagline: sponsor.tagline ?? "",
    scope: sponsor.scope,
    tournamentId: sponsor.tournamentId ?? "",
    autonomousCommunity: sponsor.autonomousCommunity ?? "",
    displayOrder: String(sponsor.displayOrder),
    active: sponsor.active,
    validFrom: sponsor.validFrom ? sponsor.validFrom.slice(0, 10) : "",
    validUntil: sponsor.validUntil ? sponsor.validUntil.slice(0, 10) : "",
  };
}

/** Lo que el back rechazaría, dicho antes y junto a su campo. */
export function validateSponsorForm(form: SponsorForm, isClubUser: boolean): SponsorFormErrors {
  const errors: SponsorFormErrors = {};
  if (!form.name.trim()) errors.name = "Escribe el nombre del patrocinador";
  // Un club solo tiene patrocinadores de sus torneos: el back rechaza «Torneo» sin torneo
  if (isClubUser && !form.tournamentId) errors.tournamentId = "Elige el torneo al que asociar el patrocinador";
  // El back solo admite http(s) con dominio
  if (form.imageUrl.trim() && !isWebUrl(form.imageUrl)) errors.imageUrl = IMAGE_URL_MESSAGE;
  if (form.websiteUrl.trim() && !isWebUrl(form.websiteUrl)) errors.websiteUrl = WEB_URL_MESSAGE;
  if (!/^\d+$/.test(form.displayOrder.trim())) errors.displayOrder = "Escribe un número entero: 0 o más";
  return errors;
}

/** El cuerpo de la petición: un club siempre crea patrocinadores de torneo. */
export function sponsorPayload(form: SponsorForm, isClubUser: boolean): SponsorPayload {
  const scope: SponsorScope = isClubUser ? "TOURNAMENT" : form.scope;
  return {
    name: form.name.trim(),
    imageUrl: form.imageUrl.trim() || undefined,
    websiteUrl: form.websiteUrl.trim() || undefined,
    tagline: form.tagline.trim() || undefined,
    scope,
    tournamentId: scope === "TOURNAMENT" ? form.tournamentId || undefined : undefined,
    autonomousCommunity: scope === "REGIONAL" ? form.autonomousCommunity || undefined : undefined,
    displayOrder: Number(form.displayOrder),
    active: form.active,
    validFrom: form.validFrom || undefined,
    validUntil: form.validUntil || undefined,
  };
}
