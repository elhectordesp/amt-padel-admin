/**
 * Cambiar la contraseña desde Mi perfil. Los datos de la cuenta (el antiguo `ProfileForm`) pasaron a
 * la pantalla con su pie de «Guardar»: sus tests, en perfil-page.test.tsx.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/account", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/account")>()),
  changePassword: vi.fn(),
}));

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { ChangePasswordForm } from "../../../components/admin/account-forms";
import { changePassword } from "@/lib/account";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

function fillPasswords(current: string, next: string, repeat: string) {
  fireEvent.change(screen.getByLabelText("Contraseña actual"), { target: { value: current } });
  fireEvent.change(screen.getByLabelText("Contraseña nueva"), { target: { value: next } });
  fireEvent.change(screen.getByLabelText("Repite la contraseña nueva"), { target: { value: repeat } });
  fireEvent.click(screen.getByRole("button", { name: /cambiar contraseña/i }));
}

describe("ChangePasswordForm (hueco #5)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("con la actual y una nueva válida repetida, la cambia y vacía el formulario", async () => {
    vi.mocked(changePassword).mockResolvedValueOnce(undefined);
    renderWithQuery(<ChangePasswordForm />);
    fillPasswords("Vieja123", "Nueva1234", "Nueva1234");
    await waitFor(() => expect(changePassword).toHaveBeenCalledWith("Vieja123", "Nueva1234"));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(expect.stringMatching(/otros dispositivos/)));
    expect(screen.getByLabelText("Contraseña actual")).toHaveValue("");
  });

  it("no llama al servidor si la nueva no cumple, no coincide o es la misma", () => {
    renderWithQuery(<ChangePasswordForm />);
    fillPasswords("Vieja123", "corta", "corta");
    expect(screen.getByText(/al menos 8 caracteres/)).toBeInTheDocument();
    fillPasswords("Vieja123", "Nueva1234", "Otra1234");
    expect(screen.getByText(/no coincide/i)).toBeInTheDocument();
    fillPasswords("Vieja123", "Vieja123", "Vieja123");
    expect(screen.getByText(/distinta de la actual/i)).toBeInTheDocument();
    expect(changePassword).not.toHaveBeenCalled();
  });

  it("si la actual no es correcta, lo dice", async () => {
    vi.mocked(changePassword).mockRejectedValueOnce(new ApiError("Contraseña actual incorrecta.", 400, "CURRENT_PASSWORD_WRONG"));
    renderWithQuery(<ChangePasswordForm />);
    fillPasswords("Mala1234", "Nueva1234", "Nueva1234");
    expect(await screen.findByRole("alert")).toHaveTextContent("La contraseña actual no es correcta.");
  });
});
