/**
 * Modo soporte de AMT en el tema A (spec R1 §3.3): aviso a todo el ancho con
 * «Salir del modo soporte», que sale por el mismo camino que el del tema actual
 * (`leaveSupport`); nada si no se está en soporte.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const meMock = vi.hoisted(() => ({ data: undefined as unknown }));
vi.mock("@/lib/use-me", () => ({ useMe: () => ({ data: meMock.data }) }));
const findOne = vi.hoisted(() => vi.fn());
vi.mock("@/lib/services/admin", () => ({ adminService: { clubs: { findOne } } }));
const leaveSupport = vi.hoisted(() => vi.fn());
vi.mock("@/lib/active-club", () => ({ leaveSupport }));
const toast = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast }));

import { SupportBanner } from "@/components/shell/support-banner";

function renderBanner() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={qc}>
      <SupportBanner />
    </QueryClientProvider>,
  );
  return { qc, ...view };
}

beforeEach(() => {
  vi.clearAllMocks();
  meMock.data = { id: "u1", supportClubId: "club-1" };
  findOne.mockResolvedValue({ id: "club-1", name: "Club Uno" });
});

describe("SupportBanner (tema A)", () => {
  it("sin modo soporte no pinta nada", () => {
    meMock.data = { id: "u1", supportClubId: null };
    const { container } = renderBanner();
    expect(container).toBeEmptyDOMElement();
  });

  it("«Salir del modo soporte» sale con `leaveSupport`", async () => {
    leaveSupport.mockResolvedValueOnce(undefined);
    const { qc } = renderBanner();
    expect(await screen.findByText(/Soporte AMT · Club Uno/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Salir del modo soporte" }));
    expect(leaveSupport).toHaveBeenCalledWith(qc);
  });

  it("si falla, lo avisa y el botón vuelve a responder", async () => {
    leaveSupport.mockRejectedValueOnce(new Error("caída"));
    renderBanner();
    await userEvent.click(await screen.findByRole("button", { name: "Salir del modo soporte" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("caída"));
    expect(screen.getByRole("button", { name: "Salir del modo soporte" })).toBeEnabled();
  });
});
