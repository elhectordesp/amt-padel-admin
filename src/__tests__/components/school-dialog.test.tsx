/**
 * Marco de los diálogos de la escuela, sobre `Modal` (E2): `title`, `onClose`,
 * `busy` y `wide`, con foco atrapado, Escape y pulsar fuera para cerrar salvo
 * mientras guarda.
 */
import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SchoolDialog } from "@/components/admin/school-dialog";
import { tabAndStayInside } from "../focus-trap";

function Harness({ busy = false, wide = false, onClose = vi.fn() }: { busy?: boolean; wide?: boolean; onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Pasar lista</button>
      {open && (
        <SchoolDialog
          title="Asistencia del martes"
          busy={busy}
          wide={wide}
          onClose={() => {
            onClose();
            setOpen(false);
          }}
        >
          <input aria-label="Nota" />
          <button>Guardar</button>
        </SchoolDialog>
      )}
    </>
  );
}

async function openHarness(props: Parameters<typeof Harness>[0] = {}) {
  const user = userEvent.setup();
  render(<Harness {...props} />);
  await user.click(screen.getByRole("button", { name: "Pasar lista" }));
  return { user, dialog: screen.getByRole("dialog", { name: "Asistencia del martes" }) };
}

describe("SchoolDialog", () => {
  it("es un diálogo modal con el título como nombre", async () => {
    const { dialog } = await openHarness();
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(within(dialog).getByRole("heading", { name: "Asistencia del martes" })).toBeInTheDocument();
  });

  it("el marco es el de todas las ventanas (estrecho y, con wide, ancho)", async () => {
    const { dialog } = await openHarness();
    for (const cls of ["max-w-md", "flex-col", "overflow-hidden", "rounded-xl", "border-border", "bg-surface", "shadow-e3"]) {
      expect(dialog.className.split(" ")).toContain(cls);
    }
    const title = within(dialog).getByRole("heading");
    expect(title.className.split(" ")).toEqual(expect.arrayContaining(["text-lg", "font-semibold"]));
    const close = within(dialog).getByRole("button", { name: "Cerrar" });
    expect(close.className.split(" ")).toEqual(expect.arrayContaining(["size-11", "rounded-lg", "hover:bg-muted"]));
  });

  it("wide pasa a la anchura grande (max-w-2xl)", async () => {
    const { dialog } = await openHarness({ wide: true });
    expect(dialog.className.split(" ")).toContain("max-w-2xl");
    expect(dialog.className.split(" ")).not.toContain("max-w-md");
  });

  // Revisión de E2: el foco al primer campo, en el móvil, sacaba el teclado nada
  // más abrir. Sin saber el puntero (jsdom no trae matchMedia) va a la propia ventana.
  it("al abrir, el foco va a la propia ventana (no al campo) y el tabulador no sale", async () => {
    const { user, dialog } = await openHarness();
    expect(dialog).toHaveFocus();
    expect(within(dialog).getByLabelText("Nota")).not.toHaveFocus();
    const opener = screen.getByRole("button", { name: "Pasar lista", hidden: true });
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
    await waitFor(() => expect(screen.getByRole("button", { name: "Pasar lista" })).toHaveFocus());
  });

  it("pulsar fuera la cierra", async () => {
    const onClose = vi.fn();
    const { user } = await openHarness({ onClose });
    await user.click(screen.getByRole("presentation"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("«Cerrar» la cierra", async () => {
    const onClose = vi.fn();
    const { user, dialog } = await openHarness({ onClose });
    await user.click(within(dialog).getByRole("button", { name: "Cerrar" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("mientras guarda (busy), ni Escape ni pulsar fuera la cierran, y «Cerrar» está apagado", async () => {
    const onClose = vi.fn();
    const { user, dialog } = await openHarness({ onClose, busy: true });
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("presentation"));
    expect(within(dialog).getByRole("button", { name: "Cerrar" })).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
