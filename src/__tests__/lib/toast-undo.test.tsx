/**
 * `toast.undo` con el <Toaster> de sonner y el reloj simulado (spec §4.13 y
 * §5.4, R2a E2 pieza 3; R2b E2 pieza 6 lo abre a otras pantallas):
 * - el plazo se fija al crear el aviso y no se pausa: a 9,9 s deshace, a 10,1 s
 *   no, y en pausa (ratón encima) a 15 s tampoco;
 * - mientras deshace, el botón se apaga y un segundo toque no vuelve a llamar;
 * - si sale bien, «Cobro deshecho»; si sale mal, el error hasta cerrarlo, con
 *   el enlace «Abrir la reserva»;
 * - si nadie lo toca, se cierra solo a los 10 s;
 * - sin las opciones de R2b (`href`, `hrefLabel`, `place`, `doneText`) es el de
 *   las reservas, con sus textos de siempre; con ellas dice lo suyo, y sin
 *   `href` el aviso de error no lleva enlace.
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

function showUndo(
  onUndo: () => Promise<unknown> = vi.fn(() => Promise.resolve()),
  options: Partial<Parameters<typeof toast.undo>[0]> = { href: HREF },
) {
  render(<Toaster />);
  act(() => {
    toast.undo({ message: MESSAGE, onUndo, ...options });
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

describe("toast.undo — para otras pantallas (R2b)", () => {
  const SALE_MESSAGE = "Vendido: 2 × Bolas Head · 12,00 € en efectivo";
  const CLIENT_HREF = "/mi-club/clientes/cc1";

  it("`doneText` sustituye a «Cobro deshecho»", async () => {
    showUndo(vi.fn(() => Promise.resolve()), { href: CLIENT_HREF, doneText: "Venta anulada" });
    fireEvent.click(undoButton());
    await settle();
    expect(screen.getByText("Venta anulada")).toBeInTheDocument();
    expect(screen.queryByText("Cobro deshecho")).not.toBeInTheDocument();
  });

  it("`place` dice dónde se hace a mano cuando llega tarde: ya no habla de la reserva", () => {
    const { onUndo } = showUndo(vi.fn(() => Promise.resolve()), { href: CLIENT_HREF, place: "la ficha del cliente" });
    advance(10_100);
    fireEvent.click(undoButton());
    advance(0);
    expect(onUndo).not.toHaveBeenCalled();
    expect(screen.getByText("Ya no se puede deshacer desde aquí: hazlo desde la ficha del cliente")).toBeInTheDocument();
    expect(screen.queryByText(/hazlo desde la reserva/)).not.toBeInTheDocument();
  });

  it("si falla sin mensaje, el texto de ayuda también dice dónde (`place`) y el enlace dice lo suyo (`hrefLabel`)", async () => {
    showUndo(vi.fn(() => Promise.reject(new Error(""))), {
      href: CLIENT_HREF, hrefLabel: "Abrir la ficha", place: "la ficha del cliente",
    });
    fireEvent.click(undoButton());
    await settle();
    expect(screen.getByText("No se ha podido deshacer el cobro. Hazlo desde la ficha del cliente.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir la ficha" })).toHaveAttribute("href", CLIENT_HREF);
    expect(screen.queryByRole("link", { name: "Abrir la reserva" })).not.toBeInTheDocument();
  });

  it("con `href` y sin `hrefLabel`, el enlace sigue diciendo «Abrir la reserva» (R2a)", async () => {
    showUndo(vi.fn(() => Promise.reject(new ApiError("Ya está anulada", 409, "ACCOUNTS_SALE_LOCKED"))), { href: CLIENT_HREF });
    fireEvent.click(undoButton());
    await settle();
    expect(screen.getByRole("link", { name: "Abrir la reserva" })).toHaveAttribute("href", CLIENT_HREF);
  });

  it("sin `href`, el aviso de error enseña el mensaje del back y no lleva enlace", async () => {
    showUndo(vi.fn(() => Promise.reject(new ApiError("Ya está anulada", 409, "ACCOUNTS_SALE_LOCKED"))), {
      message: SALE_MESSAGE,
    });
    fireEvent.click(undoButton());
    await settle();
    expect(screen.getByText("Ya está anulada")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    // Pide hacer algo: no se va solo
    advance(60_000);
    expect(screen.getByText("Ya está anulada")).toBeInTheDocument();
  });
});
