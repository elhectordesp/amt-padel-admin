/**
 * Ventana base (spec §4.14): diálogo modal con nombre, foco al primer campo o a
 * `initialFocus`, tabulador atrapado, Escape, pulsar fuera solo sin cambios ni
 * ocupada, «¿Descartar los cambios?» con `dirty`, el foco vuelve a quien la
 * abrió (o a `finalFocus`) y, dentro del tema A, el portal va a su contenedor.
 */
import { describe, it, expect, vi } from "vitest";
import { useRef, useState } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";

function Harness({
  onOpenChange = vi.fn(),
  busy = false,
  dirty = false,
  withField = true,
  variant,
  removeOpenerOnOpen = false,
}: {
  onOpenChange?: (open: boolean) => void;
  busy?: boolean;
  dirty?: boolean;
  withField?: boolean;
  variant?: "dialog" | "panel" | "search";
  removeOpenerOnOpen?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const fallbackRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      {!(removeOpenerOnOpen && open) && <button onClick={() => setOpen(true)}>Abrir</button>}
      <button ref={fallbackRef}>Otro sitio</button>
      <Modal
        open={open}
        onOpenChange={(next) => {
          onOpenChange(next);
          setOpen(next);
        }}
        title="Nueva cuota"
        description="Se cobra el día 1 de cada mes"
        busy={busy}
        dirty={dirty}
        variant={variant}
        finalFocus={fallbackRef}
        footer={
          <ModalFooter
            secondary={<Button variant="secondary">Cancelar</Button>}
            primary={<Button>Guardar</Button>}
          />
        }
      >
        <p>Texto de la ventana</p>
        {withField && <input aria-label="Importe" />}
      </Modal>
    </>
  );
}

async function openHarness(props: Parameters<typeof Harness>[0] = {}) {
  const user = userEvent.setup();
  render(<Harness {...props} />);
  await user.click(screen.getByRole("button", { name: "Abrir" }));
  const dialog = await screen.findByRole("dialog", { name: "Nueva cuota" });
  return { user, dialog };
}

describe("Modal", () => {
  it("es un diálogo modal con nombre (el título), descripción y pie", async () => {
    const { dialog } = await openHarness();
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleDescription("Se cobra el día 1 de cada mes");
    expect(within(dialog).getByRole("heading", { level: 2, name: "Nueva cuota" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Guardar" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Cerrar" })).toBeInTheDocument();
  });

  it("cerrada no pinta nada en su sitio", () => {
    const { container } = render(
      <Modal open={false} onOpenChange={vi.fn()} title="Nada">
        <p>Oculto</p>
      </Modal>,
    );
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("al abrir, el foco va al primer campo", async () => {
    await openHarness();
    expect(screen.getByLabelText("Importe")).toHaveFocus();
  });

  it("sin campos, el foco va a la propia ventana", async () => {
    const { dialog } = await openHarness({ withField: false });
    expect(dialog).toHaveFocus();
  });

  it("initialFocus manda sobre el primer campo", async () => {
    function WithInitial() {
      const ref = useRef<HTMLButtonElement>(null);
      return (
        <Modal open onOpenChange={vi.fn()} title="Con foco" initialFocus={ref}>
          <input aria-label="Nombre" />
          <button ref={ref}>Aquí</button>
        </Modal>
      );
    }
    render(<WithInitial />);
    expect(await screen.findByRole("button", { name: "Aquí" })).toHaveFocus();
  });

  it("el tabulador no sale de la ventana, ni hacia delante ni hacia atrás", async () => {
    const { user, dialog } = await openHarness();
    // La capa de la ventana: el diálogo y las guardas de base-ui que devuelven el foco dentro
    const layer = dialog.parentElement!;
    const outside = [
      screen.getByRole("button", { name: "Abrir", hidden: true }),
      screen.getByRole("button", { name: "Otro sitio", hidden: true }),
    ];
    const visited = new Set<Element | null>();
    for (const shift of [false, true]) {
      for (let i = 0; i < 10; i++) {
        await user.tab({ shift });
        expect(layer.contains(document.activeElement)).toBe(true);
        expect(outside).not.toContain(document.activeElement);
        visited.add(document.activeElement);
      }
    }
    // Recorre de verdad lo de dentro: el campo, los botones del pie y «Cerrar»
    for (const name of ["Cerrar", "Cancelar", "Guardar"]) {
      expect(visited).toContain(within(dialog).getByRole("button", { name }));
    }
  });

  it("lo de fuera queda inerte para los lectores de pantalla", async () => {
    await openHarness();
    expect(screen.queryByRole("button", { name: "Abrir" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Abrir", hidden: true })).toBeInTheDocument();
  });

  it("Escape la cierra y el foco vuelve al botón que la abrió", async () => {
    const onOpenChange = vi.fn();
    const { user } = await openHarness({ onOpenChange });
    await user.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole("button", { name: "Abrir" })).toHaveFocus());
  });

  it("«Cerrar» la cierra", async () => {
    const onOpenChange = vi.fn();
    const { user, dialog } = await openHarness({ onOpenChange });
    await user.click(within(dialog).getByRole("button", { name: "Cerrar" }));
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it("pulsar fuera la cierra si no hay cambios ni está ocupada", async () => {
    const onOpenChange = vi.fn();
    const { user } = await openHarness({ onOpenChange });
    await user.click(screen.getByRole("presentation"));
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it("ocupada (busy), ni Escape, ni pulsar fuera, ni «Cerrar» la cierran", async () => {
    const onOpenChange = vi.fn();
    const { user, dialog } = await openHarness({ onOpenChange, busy: true });
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("presentation"));
    expect(within(dialog).getByRole("button", { name: "Cerrar" })).toBeDisabled();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Nueva cuota" })).toBeInTheDocument();
  });

  it("con cambios (dirty), pulsar fuera no la cierra", async () => {
    const onOpenChange = vi.fn();
    const { user } = await openHarness({ onOpenChange, dirty: true });
    await user.click(screen.getByRole("presentation"));
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("con cambios, Escape pregunta antes; «Volver» sigue editando y «Descartar cambios» cierra", async () => {
    const onOpenChange = vi.fn();
    const { user } = await openHarness({ onOpenChange, dirty: true });

    await user.keyboard("{Escape}");
    const ask = await screen.findByRole("alertdialog", { name: "¿Descartar los cambios?" });
    expect(within(ask).getByRole("button", { name: "Volver" })).toHaveFocus();
    await user.click(within(ask).getByRole("button", { name: "Volver" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(onOpenChange).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByLabelText("Importe")).toHaveFocus());

    await user.click(screen.getByRole("button", { name: "Cerrar" }));
    const again = await screen.findByRole("alertdialog", { name: "¿Descartar los cambios?" });
    await user.click(within(again).getByRole("button", { name: "Descartar cambios" }));
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it("si lo que la abrió ya no existe, el foco va a finalFocus", async () => {
    const { user } = await openHarness({ removeOpenerOnOpen: true });
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.getByRole("button", { name: "Otro sitio" })).toHaveFocus());
  });

  it("dentro del tema A, la ventana se monta en su contenedor; fuera, en <body>", async () => {
    render(
      <div data-ui="a" data-testid="tema-a">
        <Modal open onOpenChange={vi.fn()} title="En A">
          <p>Hola</p>
        </Modal>
      </div>,
    );
    const dialog = await screen.findByRole("dialog", { name: "En A" });
    expect(screen.getByTestId("tema-a").contains(dialog)).toBe(true);
  });

  it("fuera del tema A se monta en <body>, fuera del árbol de la pantalla", async () => {
    const { container } = render(
      <Modal open onOpenChange={vi.fn()} title="Actual">
        <p>Hola</p>
      </Modal>,
    );
    const dialog = await screen.findByRole("dialog", { name: "Actual" });
    expect(container.contains(dialog)).toBe(false);
    expect(document.body.contains(dialog)).toBe(true);
  });

  it("las variantes panel y search se marcan en la ventana", async () => {
    await openHarness({ variant: "search" });
    expect(screen.getByRole("dialog", { name: "Nueva cuota" })).toHaveAttribute("data-variant", "search");
  });
});
