/**
 * La vista previa del carrusel de la app (R3 E4):
 * - el banner que se escribe va en su sitio: al editar, en el puesto del
 *   patrocinador; nuevo (o fuera del carrusel), el último;
 * - empieza en ese banner y «‹ ›» pasan a los demás, dando la vuelta;
 * - sin imagen, el nombre y el lema escritos; sin nombre, «Nombre del patrocinador»;
 * - la maqueta no baja de 12 px y lo que es adorno no se lee.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Sponsor } from "@/types";

import { NEW_SLIDE_ID, SponsorCarouselPreview, sponsorSlides } from "@/components/admin/torneo-a/sponsor-carousel-preview";

const sponsor = (id: string, patch: Partial<Sponsor> = {}): Sponsor => ({
  id,
  name: `Patrocinador ${id}`,
  scope: "CIRCUIT",
  displayOrder: 0,
  active: true,
  clickCount: 0,
  createdAt: "2026-10-01T00:00:00.000Z",
  ...patch,
});

const PEERS = [sponsor("a", { name: "Bebidas Sol" }), sponsor("b", { name: "Raquetas García", tagline: "Tu tienda" })];
const LIVE = { name: "Escrito", imageUrl: "", tagline: "" };

describe("sponsorSlides", () => {
  it("uno nuevo va el último", () => {
    const { slides, liveIndex } = sponsorSlides(PEERS, undefined, LIVE);
    expect(slides.map((s) => s.id)).toEqual(["a", "b", NEW_SLIDE_ID]);
    expect(liveIndex).toBe(2);
    expect(slides[2]).toEqual({ id: NEW_SLIDE_ID, name: "Escrito", imageUrl: null, tagline: null });
  });

  it("al editar, en su puesto y con lo escrito", () => {
    const { slides, liveIndex } = sponsorSlides(PEERS, "a", { name: "Bebidas Luna", imageUrl: "", tagline: "Fresca" });
    expect(slides.map((s) => s.name)).toEqual(["Bebidas Luna", "Raquetas García"]);
    expect(slides[0].tagline).toBe("Fresca");
    expect(liveIndex).toBe(0);
  });

  it("al editar uno que no sale (apagado u otro alcance), el último", () => {
    const { slides, liveIndex } = sponsorSlides(PEERS, "z", LIVE);
    expect(slides.map((s) => s.id)).toEqual(["a", "b", "z"]);
    expect(liveIndex).toBe(2);
  });

  it("sin nombre, el texto de muestra", () => {
    expect(sponsorSlides([], undefined, { name: "", imageUrl: "", tagline: "" }).slides[0].name).toBe("Nombre del patrocinador");
  });
});

describe("SponsorCarouselPreview", () => {
  it("empieza en este banner y «‹ ›» pasan a los demás, dando la vuelta", async () => {
    const user = userEvent.setup();
    render(<SponsorCarouselPreview peers={PEERS} name="Escrito" imageUrl="" tagline="Lema escrito" />);
    expect(screen.getByText("Banner 3 de 3 (este)")).toBeInTheDocument();
    expect(screen.getByText("Escrito")).toBeInTheDocument();
    expect(screen.getByText("Lema escrito")).toBeInTheDocument();
    expect(screen.getByText("Este banner sale en el puesto 3 de 3. El orden se cambia arrastrando en la lista.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Banner anterior" }));
    expect(screen.getByText("Banner 2 de 3")).toBeInTheDocument();
    expect(screen.getByText("Raquetas García")).toBeInTheDocument();
    expect(screen.getByText("Tu tienda")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Banner siguiente" }));
    await user.click(screen.getByRole("button", { name: "Banner siguiente" }));
    expect(screen.getByText("Banner 1 de 3")).toBeInTheDocument();
    expect(screen.getByText("Bebidas Sol")).toBeInTheDocument();
  });

  it("solo, sin «‹ ›»", () => {
    render(<SponsorCarouselPreview peers={[]} name="Escrito" imageUrl="" tagline="" />);
    expect(screen.queryByRole("button", { name: "Banner anterior" })).not.toBeInTheDocument();
    expect(screen.getByText("Este banner sale en el puesto 1 de 1. El orden se cambia arrastrando en la lista.")).toBeInTheDocument();
  });

  it("con imagen, la pinta con el nombre encima", () => {
    render(<SponsorCarouselPreview peers={[]} name="Escrito" imageUrl="https://cdn.example.com/b.png" tagline="" />);
    const slide = document.querySelector('[data-slot="sponsor-slide"]')!;
    expect(slide.querySelector("img")).toHaveAttribute("src", "https://cdn.example.com/b.png");
    expect(slide).toHaveTextContent("Escrito");
  });

  it("la maqueta no baja de 12 px y el adorno no se lee", () => {
    const { container } = render(<SponsorCarouselPreview peers={PEERS} name="Escrito" imageUrl="" tagline="" />);
    expect(container.innerHTML).not.toMatch(/text-\[(\d|1[01])(\.\d+)?px\]/);
    expect(screen.getByText("AMT PÁDEL").closest("[aria-hidden]")).not.toBeNull();
    expect(screen.getByText("Patrocinadores").closest("[aria-hidden]")).not.toBeNull();
    // El nombre del banner sí se lee
    expect(screen.getByText("Escrito").closest("[aria-hidden]")).toBeNull();
  });
});
