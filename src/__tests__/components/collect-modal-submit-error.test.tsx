/**
 * El cobro de un importe (CollectModal) deja que quien lo abre atienda un
 * error suyo (p. ej. «Sin cobrar» con un jugador que ya pagó en una
 * inscripción anulada): atendido, el modal no avisa y sigue abierto.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import CollectModal from "../../../components/admin/collect-modal";
import { toast } from "@/lib/toast";

function renderModal(extra: Record<string, unknown>) {
  const onSubmit = vi.fn().mockRejectedValue(new Error("Ya pagó en una anulada"));
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>
      <CollectModal title="Cobrar" subtitle="Ana · inscripción" defaultCents={1500} onSubmit={onSubmit} onDone={vi.fn()} onClose={onClose} {...extra} />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Efectivo" }));
  fireEvent.click(screen.getByRole("button", { name: /Cobrar$/ }));
  return { onSubmit, onClose };
}

describe("CollectModal — onSubmitError", () => {
  beforeEach(() => vi.clearAllMocks());

  it("si quien lo abre atiende el error (true), no avisa y recibe lo que se intentó cobrar", async () => {
    const onSubmitError = vi.fn().mockReturnValue(true);
    const { onClose } = renderModal({ onSubmitError });

    await waitFor(() => expect(onSubmitError).toHaveBeenCalled());
    expect(onSubmitError.mock.calls[0][1]).toEqual({ method: "CASH", amountCents: 1500 });
    expect(toast.error).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("si no lo atiende (false) o no hay manejador, avisa como siempre", async () => {
    renderModal({ onSubmitError: vi.fn().mockReturnValue(false) });
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Ya pagó en una anulada"));
  });
});
