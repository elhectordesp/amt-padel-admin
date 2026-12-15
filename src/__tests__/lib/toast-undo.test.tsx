/**
 * `toast.undo` con el <Toaster> de sonner y el reloj simulado (spec §4.13 y
 * §5.4, R2a E2 pieza 3):
 * - el plazo se fija al crear el aviso y no se pausa: a 9,9 s deshace, a 10,1 s
 *   no, y en pausa (ratón encima) a 15 s tampoco;
 * - mientras deshace, el botón se apaga y un segundo toque no vuelve a llamar;
 * - si sale bien, «Cobro deshecho»; si sale mal, el error hasta cerrarlo, con
 *   el enlace «Abrir la reserva»;
 * - si nadie lo toca, se cierra solo a los 10 s.
 *
 * Con el reloj simulado no sirven `findBy` ni `waitFor` (sondean con
 * setTimeout): se avanza el reloj dentro de `act` y se mira con `getBy`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Toaster } from "sonner";
import { toast } from "@/lib/toast";
import { ApiError } from "@/lib/api";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const T0 = new Date("2026-12-11T10:00:00Z").getTime();
const MESSAGE = "Cobrada en efectivo: 20,00 €";
const HREF = "/mi-club/reservas/bookings/b1";
/**
 * Los textos de R2a, literales: lo que ve quien deshace un cobro de una reserva
 * no cambia con las opciones nuevas de R2b (`place`, `doneText`, `hrefLabel`).
 */
const UNDO_DONE_TEXT = "Cobro deshecho";
const UNDO_EXPIRED_TEXT = "Ya no se puede deshacer desde aquí: hazlo desde la reserva";

/** Avanza el reloj (sonner publica cada aviso con un setTimeout de 0). */
function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

/** Deja que acabe la promesa de `onUndo` y que sonner pinte lo que venga después. */
async function settle() {
  await act(async () => {});
  advance(0);
}

function showUndo(onUndo: () => Promise<unknown> = vi.fn(() => Promise.resolve())) {
  render(<Toaster />);
  act(() => {
    toast.undo({ message: MESSAGE, onUndo, href: HREF });
  });
  advance(0);
  return { onUndo };
}

/** El ratón encima de los avisos: sonner los pausa. */
function hoverToasts() {
  fireEvent.mouseEnter(document.querySelector("[data-sonner-toaster]")!);
}

const undoButton = () => screen.getByRole("button", { name: "Deshacer" });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("toast.undo — plazo", () => {
  it("a 9,9 s deshace y sale «Cobro deshecho»", async () => {
    let finish!: () => void;
    const { onUndo } = showUndo(vi.fn(() => new Promise<void>((resolve) => (finish = resolve))));
    expect(screen.getByText(MESSAGE)).toBeInTheDocument();

    advance(9_900);
    fireEvent.click(undoButton());
    expect(onUndo).toHaveBeenCalledTimes(1);

    await act(async () => finish());
    advance(0);
    expect(screen.getByText(UNDO_DONE_TEXT)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Deshacer" })).not.toBeInTheDocument();
  });

  it("a 10,1 s ya no deshace: el aviso dice dónde hacerlo y quita el botón", () => {
    const { onUndo } = showUndo();
    advance(5_000);
    hoverToasts();

    advance(5_100);
    fireEvent.click(undoButton());
    advance(0);
    expect(onUndo).not.toHaveBeenCalled();
    expect(screen.getByText(UNDO_EXPIRED_TEXT)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Deshacer" })).not.toBeInTheDocument();
  });

  it("en pausa (ratón encima) el plazo no se para: a 15 s ya no hay «Deshacer»", () => {
    const { onUndo } = showUndo();
    const button = undoButton();
    hoverToasts();

    advance(15_000);
    // El aviso sigue (está en pausa), pero ya lo dice y sin botón
    expect(screen.getByText(MESSAGE)).toBeInTheDocument();
    expect(screen.getByText(UNDO_EXPIRED_TEXT)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Deshacer" })).not.toBeInTheDocument();
    fireEvent.click(button);
    expect(onUndo).not.toHaveBeenCalled();
  });

  it("si nadie lo toca, se cierra solo a los 10 s y no vuelve a salir", () => {
    showUndo();
    advance(10_500);
    expect(screen.queryByText(MESSAGE)).not.toBeInTheDocument();
    advance(5_000);
    expect(screen.queryByText(MESSAGE)).not.toBeInTheDocument();
    expect(screen.queryByText(UNDO_EXPIRED_TEXT)).not.toBeInTheDocument();
  });
});

describe("toast.undo — mientras deshace y al acabar", () => {
  it("un segundo toque no llama dos veces, y el botón se apaga mientras deshace", async () => {
    let finish!: () => void;
    const { onUndo } = showUndo(vi.fn(() => new Promise<void>((resolve) => (finish = resolve))));
    const button = undoButton();
    fireEvent.click(button);
    fireEvent.click(button);
    advance(0);
    expect(onUndo).toHaveBeenCalledTimes(1);

    const busy = screen.getByRole("button", { name: "Deshaciendo…" });
    expect(busy).toBeDisabled();
    fireEvent.click(busy);
    expect(onUndo).toHaveBeenCalledTimes(1);

    // Mientras deshace, el aviso no se cierra solo aunque pase el plazo
    advance(20_000);
    expect(screen.getByRole("button", { name: "Deshaciendo…" })).toBeInTheDocument();
    await act(async () => finish());
    advance(0);
    expect(screen.getByText(UNDO_DONE_TEXT)).toBeInTheDocument();
  });

  it("si sale mal: el mensaje del back hasta cerrarlo, con el enlace «Abrir la reserva»", async () => {
    showUndo(vi.fn(() => Promise.reject(new ApiError("Este cobro ha cambiado: vuelve a abrir la reserva.", 409, "PAYMENT_CHANGED"))));
    fireEvent.click(undoButton());
    await settle();

    expect(screen.getByText("Este cobro ha cambiado: vuelve a abrir la reserva.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir la reserva" })).toHaveAttribute("href", HREF);
    // Pide hacer algo: no se va solo
    advance(60_000);
    expect(screen.getByText("Este cobro ha cambiado: vuelve a abrir la reserva.")).toBeInTheDocument();
  });

  it("si falla sin mensaje, uno que dice qué hacer", async () => {
    showUndo(vi.fn(() => Promise.reject(new Error(""))));
    fireEvent.click(undoButton());
    await settle();
    expect(screen.getByText("No se ha podido deshacer el cobro. Hazlo desde la reserva.")).toBeInTheDocument();
  });
});
