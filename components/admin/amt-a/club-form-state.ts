import { DEFAULT_TIME_ZONE, tournamentTimeZone } from "@/lib/utils/time-zone";
import type { Club } from "@/types";

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const EMPTY_CLUB_FORM = {
  name: "", city: "", province: "", address: "", phone: "", website: "",
  instagram: "", logoUrl: "", contactEmail: "", isAmtPartner: true,
  lat: "", lng: "", timezone: DEFAULT_TIME_ZONE,
};

export type ClubFormState = typeof EMPTY_CLUB_FORM;

/** Lo que enseña el formulario de un club ya creado; sin club, el alta en blanco. */
export function clubFormFrom(club?: Club): ClubFormState {
  if (!club) return { ...EMPTY_CLUB_FORM };
  return {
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
  };
}
