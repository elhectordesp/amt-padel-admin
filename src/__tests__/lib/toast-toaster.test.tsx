/**
 * `lib/toast` con el <Toaster> de verdad: el error sale con su aspa, que lleva
 * las clases de 44 px (con `!`, para ganar a los estilos de sonner) y se cierra.
 */
import { describe, it, expect } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Toaster } from "sonner";
import { toast } from "@/lib/toast";

describe("lib/toast con el Toaster de sonner", () => {
  it("el error trae un aspa de 44 px que lo cierra", async () => {
    render(<Toaster />);
    act(() => {
      toast.error("No se ha podido cobrar la reserva");
    });
    const message = await screen.findByText("No se ha podido cobrar la reserva");
    const item = message.closest("[data-sonner-toast]") as HTMLElement;
    expect(item).toHaveClass("!pr-12");

    const close = item.querySelector("[data-close-button]") as HTMLElement;
    expect(close).toHaveClass("!size-11", "!top-0", "!right-0", "!transform-none");
    // fireEvent: el pointerdown de sonner (deslizar para cerrar) usa setPointerCapture, que jsdom no tiene
    fireEvent.click(close);
    await waitFor(() => expect(screen.queryByText("No se ha podido cobrar la reserva")).not.toBeInTheDocument());
  });
});
