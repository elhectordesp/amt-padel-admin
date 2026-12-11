/**
 * Chip de estado y su vocabulario (spec §4.9, `lib/status.ts`): el texto es
 * obligatorio y va con el icono de su tono, para no depender del color; neutro y
 * principal van sin icono; tamaños sm (12/600) y md (14/500).
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { CalendarDays, Check, CircleX, Clock, Info, Star } from "lucide-react";
import { StatusChip } from "@/components/ui/status-chip";
import { STATUS_TONES, STATUS_TONE_ICON } from "@/lib/status";

describe("lib/status", () => {
  it("los tonos son los de la spec", () => {
    expect(STATUS_TONES).toEqual(["success", "warning", "danger", "info", "event", "neutral", "primary"]);
  });

  it("cada tono tiene su icono por defecto; neutral y primary, ninguno", () => {
    expect(STATUS_TONE_ICON.success).toBe(Check);
    expect(STATUS_TONE_ICON.warning).toBe(Clock);
    expect(STATUS_TONE_ICON.danger).toBe(CircleX);
    expect(STATUS_TONE_ICON.info).toBe(Info);
    expect(STATUS_TONE_ICON.event).toBe(CalendarDays);
    expect(STATUS_TONE_ICON.neutral).toBeNull();
    expect(STATUS_TONE_ICON.primary).toBeNull();
  });
});

describe("StatusChip", () => {
  const chip = (text: string) => screen.getByText(text).parentElement!;

  it("el texto se lee y el icono no", () => {
    render(<StatusChip tone="warning">Sin cobrar · 20,00 €</StatusChip>);
    const el = chip("Sin cobrar · 20,00 €");
    expect(el).toHaveAttribute("data-tone", "warning");
    expect(el.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(el).toHaveClass("bg-warning-soft", "text-warning");
  });

  it.each(STATUS_TONES)("%s: lleva icono solo si el tono lo tiene", (tone) => {
    render(<StatusChip tone={tone}>Estado</StatusChip>);
    expect(!!chip("Estado").querySelector("svg")).toBe(STATUS_TONE_ICON[tone] !== null);
  });

  it("neutral es secundario sobre gris", () => {
    render(<StatusChip tone="neutral">Cancelada</StatusChip>);
    expect(chip("Cancelada")).toHaveClass("bg-muted", "text-muted-foreground");
  });

  it("icon={null} lo quita y otro icono lo sustituye", () => {
    const { rerender } = render(
      <StatusChip tone="success" icon={null}>
        Cobrada
      </StatusChip>,
    );
    expect(chip("Cobrada").querySelector("svg")).toBeNull();
    rerender(
      <StatusChip tone="success" icon={Star}>
        Cobrada
      </StatusChip>,
    );
    expect(chip("Cobrada").querySelector("svg")).toHaveClass("lucide-star");
  });

  it("sm (por defecto) mide 22 px y va en 12/600; md, 26 px y 14/500", () => {
    const { rerender } = render(<StatusChip tone="info">En espera · 1.ª</StatusChip>);
    expect(chip("En espera · 1.ª")).toHaveClass("h-[22px]", "text-xs", "font-semibold");
    rerender(
      <StatusChip tone="info" size="md">
        En espera · 1.ª
      </StatusChip>,
    );
    expect(chip("En espera · 1.ª")).toHaveClass("h-[26px]", "text-sm", "font-medium");
  });
});
