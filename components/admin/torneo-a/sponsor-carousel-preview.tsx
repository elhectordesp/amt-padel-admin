"use client";

import { useId, useMemo, useState } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { IconButton } from "@/components/ui/button";
import type { Sponsor } from "@/types";

/**
 * Los colores de la app del jugador (fondo oscuro y dorado). Esto es una
 * maqueta de la app, no el tema del panel: por eso van fijos y solo aquí.
 */
const APP = {
  screen: "#0B0B0B",
  card: "#141414",
  line: "#1E1E1E",
  gold: "#D4AF37",
  muted: "#8A8A8A",
  dot: "#2A2A2A",
} as const;

/** El banner que se está escribiendo, mientras no tiene id. */
export const NEW_SLIDE_ID = "__nuevo__";

export interface SponsorSlide {
  id: string;
  name: string;
  imageUrl?: string | null;
  tagline?: string | null;
}

/**
 * Los banners del carrusel con el que se está escribiendo en su sitio: al
 * editar, en el puesto del patrocinador; si es nuevo (o no está entre los que
 * salen), el último.
 */
export function sponsorSlides(
  peers: readonly Sponsor[],
  editingId: string | undefined,
  live: { name: string; imageUrl: string; tagline: string },
): { slides: SponsorSlide[]; liveIndex: number } {
  const current: SponsorSlide = {
    id: editingId ?? NEW_SLIDE_ID,
    name: live.name || "Nombre del patrocinador",
    imageUrl: live.imageUrl || null,
    tagline: live.tagline || null,
  };
  const others = peers.map<SponsorSlide>((p) => ({ id: p.id, name: p.name, imageUrl: p.imageUrl, tagline: p.tagline }));
  const slides =
    editingId && peers.some((p) => p.id === editingId)
      ? others.map((s) => (s.id === editingId ? current : s))
      : [...others, current];
  return { slides, liveIndex: slides.findIndex((s) => s.id === current.id) };
}

/**
 * La vista previa del carrusel de patrocinadores de la app, con lo que se va
 * escribiendo: empieza en este banner y «‹ ›» pasan a los demás. No avanza
 * sola: así se ve el banner que se está editando y nada se mueve sin pedirlo.
 */
export function SponsorCarouselPreview({
  peers,
  editingId,
  name,
  imageUrl,
  tagline,
}: {
  /** Los que salen en el mismo carrusel (activos y del mismo alcance). */
  peers: readonly Sponsor[];
  editingId?: string;
  name: string;
  /** Solo una dirección web válida: si no, el banner sale sin imagen. */
  imageUrl: string;
  tagline: string;
}) {
  const headingId = useId();
  const { slides, liveIndex } = useMemo(
    () => sponsorSlides(peers, editingId, { name, imageUrl, tagline }),
    [peers, editingId, name, imageUrl, tagline],
  );
  const [shown, setShown] = useState(liveIndex);
  const index = Math.min(shown, slides.length - 1);
  const slide = slides[index];
  const total = slides.length;
  const go = (step: number) => setShown((index + step + total) % total);

  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <div>
        <h3 id={headingId} className="text-sm font-semibold">
          Vista previa en la app
        </h3>
        <p className="text-xs text-muted-foreground">El carrusel de patrocinadores, con lo que vas escribiendo.</p>
      </div>

      <div className="flex justify-center">
        <div
          data-slot="sponsor-phone"
          className="w-64 overflow-hidden rounded-[28px] border-2 shadow-e2"
          style={{ background: APP.screen, borderColor: APP.line }}
        >
          {/* La barra de estado, la cabecera y los datos del jugador son adorno */}
          <div aria-hidden className="flex items-center justify-between px-5 pt-3 pb-1">
            <span className="h-1.5 w-6 rounded-full" style={{ background: APP.line }} />
            <span className="h-2 w-10 rounded-full" style={{ background: APP.card }} />
            <span className="h-1.5 w-6 rounded-full" style={{ background: APP.line }} />
          </div>
          <div aria-hidden className="flex items-center justify-between px-4 py-2">
            <span className="text-xs font-black tracking-widest" style={{ color: APP.gold }}>
              AMT PÁDEL
            </span>
            <span className="size-5 rounded-full border" style={{ background: APP.card, borderColor: APP.line }} />
          </div>
          <div
            aria-hidden
            className="mx-4 mb-3 flex justify-around rounded-lg border py-2.5"
            style={{ background: APP.card, borderColor: APP.line }}
          >
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className="h-2 w-6 rounded opacity-60" style={{ background: APP.gold }} />
            ))}
          </div>
          <div aria-hidden className="mb-1.5 flex items-center justify-between px-4 text-xs" style={{ color: APP.muted }}>
            <span className="font-bold tracking-wide">Patrocinadores</span>
            {total > 1 && (
              <span className="tabular-nums">
                {index + 1}/{total}
              </span>
            )}
          </div>

          <div data-slot="sponsor-slide" className="relative mx-4 h-24 overflow-hidden rounded-xl">
            {slide.imageUrl ? (
              <>
                {/* El nombre va escrito encima: la imagen no necesita otro */}
                <Image src={slide.imageUrl} alt="" fill unoptimized className="object-cover" />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-2.5 pt-5 pb-1.5">
                  <p className="text-sm leading-tight font-bold text-white">{slide.name}</p>
                  {slide.tagline && <p className="text-xs leading-tight text-white/75">{slide.tagline}</p>}
                </div>
              </>
            ) : (
              <div
                className="flex h-full flex-col items-center justify-center gap-1 border px-3 text-center"
                style={{ background: APP.card, borderColor: APP.line }}
              >
                <p className="text-sm leading-snug font-bold" style={{ color: APP.gold }}>
                  {slide.name}
                </p>
                {slide.tagline && (
                  <p className="text-xs leading-snug" style={{ color: APP.muted }}>
                    {slide.tagline}
                  </p>
                )}
              </div>
            )}
          </div>

          <div aria-hidden className="flex justify-center gap-1 py-2.5">
            {slides.map((s, i) => (
              <span
                key={s.id}
                className="h-1 rounded-full"
                style={{ width: i === index ? 10 : 4, background: i === index ? APP.gold : APP.dot }}
              />
            ))}
          </div>
          <div aria-hidden className="space-y-1.5 px-4 pb-4">
            <div className="h-2 w-28 rounded" style={{ background: APP.card }} />
            <div className="h-9 rounded-lg" style={{ background: APP.card }} />
            <div className="h-9 rounded-lg" style={{ background: APP.card }} />
          </div>
        </div>
      </div>

      {total > 1 && (
        <div className="flex items-center justify-center gap-2">
          <IconButton label="Banner anterior" icon={ChevronLeft} variant="secondary" size="sm" onClick={() => go(-1)} />
          <p aria-live="polite" className="min-w-32 text-center text-sm tabular-nums">
            Banner {index + 1} de {total}
            {index === liveIndex ? " (este)" : ""}
          </p>
          <IconButton label="Banner siguiente" icon={ChevronRight} variant="secondary" size="sm" onClick={() => go(1)} />
        </div>
      )}

      <p className="text-sm text-muted-foreground">
        Este banner sale en el puesto {liveIndex + 1} de {total}. El orden se cambia arrastrando en la lista.
      </p>
    </section>
  );
}
