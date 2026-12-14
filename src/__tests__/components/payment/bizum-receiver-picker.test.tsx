/**
 * Receptor del Bizum (spec §4.18, punto 4): el móvil del club y solo los socios
 * activos, en línea; el club es `null`.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BizumReceiverPicker } from "@/components/admin/payment/bizum-receiver-picker";

describe("BizumReceiverPicker", () => {
  const PARTNERS = [
    { id: "s1", name: "Miguel", active: true },
    { id: "s2", name: "Beatriz", active: false },
  ];

  it("ofrece el móvil del club y solo los socios activos", () => {
    render(<BizumReceiverPicker partners={PARTNERS} value={undefined} onValueChange={() => {}} />);
    expect(screen.getByRole("radiogroup", { name: "¿A qué móvil llegó?" })).toBeInTheDocument();
    expect(screen.getAllByRole("radio").map((r) => r.textContent)).toEqual(["Móvil del club", "Miguel"]);
    expect(screen.getAllByRole("radio").every((r) => r.getAttribute("aria-checked") === "false")).toBe(true);
  });

  it("el club es null y un socio, su id; con `who`, de quién es el Bizum", async () => {
    const onValueChange = vi.fn();
    const onActivate = vi.fn();
    const { rerender } = render(
      <BizumReceiverPicker partners={PARTNERS} value={null} onValueChange={onValueChange} onActivate={onActivate} who="Pedro" />,
    );
    expect(screen.getByRole("radiogroup", { name: "¿A qué móvil llegó el Bizum de Pedro?" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Móvil del club" })).toHaveAttribute("aria-checked", "true");
    await userEvent.click(screen.getByRole("radio", { name: "Miguel" }));
    expect(onValueChange).toHaveBeenCalledWith("s1");
    expect(onActivate).toHaveBeenCalledWith("s1");
    rerender(<BizumReceiverPicker partners={PARTNERS} value="s1" onValueChange={onValueChange} onActivate={onActivate} />);
    await userEvent.click(screen.getByRole("radio", { name: "Móvil del club" }));
    expect(onValueChange).toHaveBeenLastCalledWith(null);
    expect(onActivate).toHaveBeenLastCalledWith(null);
  });
});
