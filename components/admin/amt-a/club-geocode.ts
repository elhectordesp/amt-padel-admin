/** Lo que devuelve Nominatim y se usa. */
export interface NominatimResult {
  lat: string;
  lon: string;
  display_name: string;
}

/** Cada intento de geocodificar y lo que encontró (para enseñarlo en el formulario). */
export interface GeocodeLogEntry {
  query: string;
  found: string | null;
}

export async function searchNominatim(query: string): Promise<NominatimResult[]> {
  const res = await fetch(
    `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=es&q=${encodeURIComponent(query)}`,
    { headers: { "Accept-Language": "es" } },
  );
  return res.json();
}

/** Estrategias en orden: nombre+ciudad, dirección+ciudad, solo ciudad (únicas y no vacías). */
export function geocodeStrategies(club: { name: string; city: string; address: string }): string[] {
  return [
    [club.name, club.city].filter(Boolean).join(", "),
    [club.address, club.city].filter(Boolean).join(", "),
    club.city,
  ].filter((q, i, arr) => q && arr.indexOf(q) === i);
}
