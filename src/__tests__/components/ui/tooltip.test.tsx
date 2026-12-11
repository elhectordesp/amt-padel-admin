/**
 * Tooltip (spec §4.23): sale a los 400 ms con el ratón encima, se va al salir y
 * no sustituye al nombre del control. Dentro del tema A se monta en su contenedor.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Tooltip } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";

function setup() {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  return userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
}

describe("Tooltip", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("no cambia el nombre del control que envuelve", () => {
    render(
      <Tooltip label="Abre el calendario del día">
        <Button>Calendario</Button>
      </Tooltip>,
    );
    expect(screen.getByRole("button", { name: "Calendario" })).toBeInTheDocument();
    expect(screen.queryByText("Abre el calendario del día")).not.toBeInTheDocument();
  });

  it("sale a los 400 ms con el ratón encima, no antes, y se va al salir", async () => {
    const user = setup();
    render(
      <Tooltip label="Abre el calendario del día">
        <Button>Calendario</Button>
      </Tooltip>,
    );
    const button = screen.getByRole("button", { name: "Calendario" });
    await user.hover(button);
    act(() => {
      vi.advanceTimersByTime(350);
    });
    expect(screen.queryByText("Abre el calendario del día")).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(await screen.findByText("Abre el calendario del día")).toBeInTheDocument();

    await user.unhover(button);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    await waitFor(() => expect(screen.queryByText("Abre el calendario del día")).not.toBeInTheDocument());
  });

  it("dentro del tema A se monta en su contenedor", async () => {
    const user = setup();
    render(
      <div data-ui="a" data-testid="tema-a">
        <Tooltip label="Ayuda">
          <Button>Con ayuda</Button>
        </Tooltip>
      </div>,
    );
    await user.hover(screen.getByRole("button", { name: "Con ayuda" }));
    act(() => {
      vi.advanceTimersByTime(450);
    });
    const tip = await screen.findByText("Ayuda");
    expect(screen.getByTestId("tema-a").contains(tip)).toBe(true);
  });
});
