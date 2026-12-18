/**
 * Marco de los diálogos de una reserva fija, sobre `Modal` (R2a E2, pieza 10):
 * `title`, `subtitle`, `onClose`, `busy`, `wide` y `footer`; la ventana de todas
 * (cabecera con su cierre, cuerpo que se desplaza y pie fijo con los botones a
 * la derecha), foco atrapado, Escape y pulsar fuera para cerrar salvo mientras
 * trabaja.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { useState } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SeriesDialogShell } from "@/components/admin/booking-series-shell";
import { Button } from "@/components/ui/button";
import { tabAndStayInside } from "../focus-trap";

function Harness({ busy = false, wide = false, onClose = vi.fn() }: { busy?: boolean; wide?: boolean; onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Ver</button>
      {open && (
        <SeriesDialogShell
          title="Reserva fija"
          subtitle="Hugo · martes 19:00"
          busy={busy}
          wide={wide}
          onClose={() => {
            onClose();
            setOpen(false);
          }}
          footer={
            <>
              <Button variant="secondary" size="sm">
                Atrás
              </Button>
              <Button size="sm">Crear 2 reservas</Button>
            </>
          }
        >
          <p>Las fechas</p>
        </SeriesDialogShell>
      )}
    </>
  );
}

async function openHarness(props: Parameters<typeof Harness>[0] = {}) {
  const user = userEvent.setup();
  render(<div data-ui="a"><Harness {...props} /></div>);
  await user.click(screen.getByRole("button", { name: "Ver" }));
  return { user, dialog: await screen.findByRole("dialog", { name: "Reserva fija" }) };
}

const classes = (el: Element) => el.className.split(" ");

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("SeriesDialogShell — el marco", () => {
  it("columna con alto máximo y sin relleno propio, estrecha o, con wide, ancha", async () => {
    const { dialog } = await openHarness();
    expect(classes(dialog)).toEqual(
      expect.arrayContaining(["relative", "flex", "w-full", "flex-col", "rounded-xl", "border", "border-border", "bg-surface", "shadow-e3", "max-w-md"]),
    );
    expect(classes(dialog)).not.toContain("p-5");
  });

  it("wide pasa a la anchura grande (max-w-2xl)", async () => {
    const { dialog } = await openHarness({ wide: true });
    expect(classes(dialog)).toContain("max-w-2xl");
    expect(classes(dialog)).not.toContain("max-w-md");
  });

  it("la cabecera: el título con el subtítulo como descripción, sin icono, y el cierre", async () => {
    const { dialog } = await openHarness();
    const title = within(dialog).getByRole("heading", { name: "Reserva fija" });
    expect(classes(title)).toEqual(expect.arrayContaining(["text-lg", "font-semibold"]));
    expect(dialog).toHaveAccessibleDescription("Hugo · martes 19:00");
    expect(dialog.querySelector("svg.lucide-repeat")).toBeNull();
    const header = within(dialog).getByRole("button", { name: "Cerrar" }).parentElement!;
    expect(classes(header)).toEqual(expect.arrayContaining(["px-5", "pt-4", "pb-2"]));
    expect(classes(header)).not.toContain("border-b");
  });

  it("el cuerpo se desplaza y el pie, con sus botones a la derecha, queda fijo", async () => {
    const { dialog } = await openHarness();
    const body = screen.getByText("Las fechas").parentElement!;
    expect(classes(body)).toEqual(expect.arrayContaining(["min-h-0", "flex-1", "overflow-y-auto", "px-5"]));
    const buttons = within(dialog).getByRole("button", { name: "Crear 2 reservas" }).parentElement!;
    expect(classes(buttons)).toEqual(["flex", "items-center", "justify-end", "gap-2"]);
    expect(classes(buttons.parentElement!)).toEqual(expect.arrayContaining(["border-t", "border-border", "px-5", "py-3"]));
  });
});

describe("SeriesDialogShell — comportamiento", () => {
  it("al abrir, el foco va a la ventana y el tabulador no sale", async () => {
    const { user, dialog } = await openHarness();
    expect(dialog).toHaveFocus();
    const opener = screen.getByText("Ver");
    for (let i = 0; i < 6; i++) {
      await tabAndStayInside(user, dialog.parentElement!);
      expect(document.activeElement).not.toBe(opener);
    }
  });

  it("Escape la cierra y el foco vuelve a lo que la abrió", async () => {
    const onClose = vi.fn();
    const { user } = await openHarness({ onClose });
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByRole("button", { name: "Ver" })).toHaveFocus());
  });

  it("pulsar fuera y «Cerrar» la cierran", async () => {
    const onClose = vi.fn();
    const { user } = await openHarness({ onClose });
    await user.click(screen.getByRole("presentation"));
    expect(onClose).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Ver" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cerrar" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("mientras trabaja (busy), ni Escape ni pulsar fuera la cierran, y «Cerrar» está apagado", async () => {
    const onClose = vi.fn();
    const { user, dialog } = await openHarness({ onClose, busy: true });
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("presentation"));
    expect(within(dialog).getByRole("button", { name: "Cerrar" })).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
