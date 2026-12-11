/**
 * Aviso de página o sección (spec §4.12): status en info, success y neutral;
 * alert en danger y en warning cuando bloquea una tarea; título, texto, acción y
 * «Cerrar aviso» si se puede descartar.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Banner } from "@/components/ui/banner";

describe("Banner", () => {
  it.each([
    ["info", "status"],
    ["success", "status"],
    ["neutral", "status"],
    ["warning", "status"],
    ["danger", "alert"],
  ] as const)("%s se anuncia como %s", (tone, role) => {
    render(<Banner tone={tone}>Aviso</Banner>);
    expect(screen.getByRole(role)).toHaveTextContent("Aviso");
    expect(screen.getByRole(role)).toHaveAttribute("data-tone", tone);
  });

  it("un aviso que bloquea la tarea se anuncia como alert", () => {
    render(
      <Banner tone="warning" blocking>
        El torneo está bloqueado
      </Banner>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("El torneo está bloqueado");
  });

  it("pinta el título, el texto y la acción, y el icono no se lee", () => {
    render(
      <Banner tone="warning" title="Caja cerrada a las 22:42" action={<button>Reabrir</button>}>
        Faltan 2,50 € en efectivo.
      </Banner>,
    );
    const banner = screen.getByRole("status");
    expect(banner).toHaveTextContent("Caja cerrada a las 22:42");
    expect(banner).toHaveTextContent("Faltan 2,50 € en efectivo.");
    expect(screen.getByRole("button", { name: "Reabrir" })).toBeInTheDocument();
    expect(banner.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("sin onDismiss no se puede cerrar; con él, «Cerrar aviso» lo llama", async () => {
    const onDismiss = vi.fn();
    const { rerender } = render(<Banner>Aviso</Banner>);
    expect(screen.queryByRole("button", { name: "Cerrar aviso" })).not.toBeInTheDocument();
    rerender(<Banner onDismiss={onDismiss}>Aviso</Banner>);
    await userEvent.click(screen.getByRole("button", { name: "Cerrar aviso" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
