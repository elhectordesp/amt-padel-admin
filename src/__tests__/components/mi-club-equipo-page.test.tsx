/**
 * Equipo del club (/mi-club/equipo) en el diseño nuevo (R5 E1): quien escribe el área «staff»
 * (propietario) invita, cambia roles, quita y gestiona invitaciones; quien solo la lee (Gestor) ve
 * a la gente y las invitaciones, sin ningún botón ni columna de acciones. Con la AMT fuera de un
 * club, la pantalla dice que es del equipo del club.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/mi-club/equipo",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
const session = vi.hoisted(() => ({ role: "club" as "club" | "admin" | null }));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: session.role, clubId: session.role === "club" ? "c1" : null }),
  isClub: (r: string | null) => r === "club",
}));
const accessMock = vi.hoisted(() => ({ can: vi.fn() }));
vi.mock("@/lib/use-club-access", () => ({ useClubAccess: () => ({ roles: null, can: accessMock.can, known: true }) }));
const clubsMock = vi.hoisted(() => ({
  staff: vi.fn(), inviteStaff: vi.fn(), updateStaffRoles: vi.fn(), removeStaff: vi.fn(),
  resendStaffInvitation: vi.fn(), revokeStaffInvitation: vi.fn(),
}));
vi.mock("@/lib/services/admin", () => ({ adminService: { clubs: clubsMock } }));
const accountsState = vi.hoisted(() => ({ on: false }));
vi.mock("@/lib/use-accounts-enabled", () => ({
  useAccountsEnabled: () => accountsState.on,
  useClubAccounts: () => ({ on: accountsState.on, known: true, isError: false, refetch: vi.fn() }),
}));
vi.mock("@/lib/use-club-time-zone", () => ({
  useClubTimeZone: () => ({ timeZone: "Europe/Madrid", isError: false, refetch: vi.fn() }),
}));
const coachesMock = vi.hoisted(() => ({ overview: vi.fn() }));
vi.mock("@/lib/services/coaches", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/coaches")>()),
  coachesService: coachesMock,
}));

import EquipoPage from "../../../app/(a)/mi-club/equipo/page";

const STAFF = {
  members: [
    { userId: "u1", name: "Marta Gómez", email: "marta@example.com", roles: ["OWNER"], createdAt: "2026-01-01T00:00:00.000Z" },
    { userId: "u2", name: "Raúl Díaz", email: "raul@example.com", roles: ["RECEPTION"], createdAt: "2026-02-01T00:00:00.000Z" },
  ],
  invitations: [
    { id: "i1", email: "nuevo@example.com", roles: ["COACH"], expiresAt: "2099-01-01T00:00:00.000Z", createdAt: "2026-11-01T00:00:00.000Z" },
  ],
};

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <EquipoPage />
    </QueryClientProvider>,
  );
}

describe("Equipo del club", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.role = "club";
    accessMock.can.mockReturnValue(true);
    clubsMock.staff.mockResolvedValue(STAFF);
    accountsState.on = false;
    coachesMock.overview.mockResolvedValue({ month: "2026-11", coaches: [], totals: {} });
  });

  it("con escritura (propietario): «Invitar» y, en cada miembro e invitación, sus acciones", async () => {
    renderPage();
    expect(await screen.findByText("Raúl Díaz")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Invitar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cambiar los roles de Raúl Díaz" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Quitar a Raúl Díaz del equipo" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reenviar la invitación a nuevo@example.com" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Anular la invitación a nuevo@example.com" })).toBeInTheDocument();
    // Una columna de acciones en cada tabla: miembros e invitaciones
    expect(screen.getAllByRole("columnheader", { name: "Acciones" })).toHaveLength(2);
  });

  it("solo lectura (gestor): ve el equipo y las invitaciones, sin botones ni columna de acciones", async () => {
    accessMock.can.mockImplementation((_area: string, level = "read") => level === "read");
    renderPage();
    expect(await screen.findByText("Raúl Díaz")).toBeInTheDocument();
    expect(screen.getByText("nuevo@example.com")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Invitar|roles de|Quitar|Reenviar|Anular/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Acciones" })).not.toBeInTheDocument();
    expect(screen.getByText(/Solo el propietario puede cambiar el equipo/)).toBeInTheDocument();
  });

  it("la invitación caducada lo dice, con las fechas de envío y de caducidad", async () => {
    clubsMock.staff.mockResolvedValue({
      ...STAFF,
      invitations: [
        { id: "i2", email: "tarde@example.com", roles: ["RESULTS"], expiresAt: "2026-10-08T09:00:00.000Z", createdAt: "2026-10-01T09:00:00.000Z" },
      ],
    });
    renderPage();
    const row = (await screen.findByText("tarde@example.com")).closest("tr")!;
    expect(within(row).getByText("Caducada")).toBeInTheDocument();
    expect(within(row).getByText("1/10/26")).toBeInTheDocument();
    expect(within(row).getByText(/8\/10\/26/)).toBeInTheDocument();
  });

  it("sin invitaciones pendientes lo dice", async () => {
    clubsMock.staff.mockResolvedValueOnce({ ...STAFF, invitations: [] });
    renderPage();
    expect(await screen.findByText("No hay invitaciones pendientes.")).toBeInTheDocument();
  });

  it("si el equipo no carga, lo dice y «Reintentar» lo vuelve a pedir", async () => {
    clubsMock.staff.mockRejectedValueOnce(new Error("500")).mockResolvedValue(STAFF);
    renderPage();
    expect(await screen.findByText("No se pudo cargar el equipo del club.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await screen.findByText("Raúl Díaz")).toBeInTheDocument();
  });

  it("AMT fuera de un club: dice que es del equipo del club, sin pedir el equipo", async () => {
    session.role = "admin";
    renderPage();
    expect(await screen.findByText("Solo para el equipo del club")).toBeInTheDocument();
    expect(clubsMock.staff).not.toHaveBeenCalled();
  });

  describe("invitar y cambiar roles", () => {
    it("«Invitar» sin email ni rol avisa de los dos y no manda nada", async () => {
      renderPage();
      await screen.findByText("Raúl Díaz");
      fireEvent.click(screen.getByRole("button", { name: "Invitar" }));
      const dialog = await screen.findByRole("dialog", { name: "Invitar al equipo" });

      fireEvent.click(within(dialog).getByRole("button", { name: "Enviar invitación" }));
      expect(await within(dialog).findByText("Introduce un email válido")).toBeInTheDocument();
      expect(within(dialog).getByText("Elige al menos un rol")).toBeInTheDocument();
      expect(clubsMock.inviteStaff).not.toHaveBeenCalled();
    });

    it("con email y roles invita, refresca el equipo, cierra la ventana y avisa", async () => {
      clubsMock.inviteStaff.mockResolvedValue({});
      renderPage();
      await screen.findByText("Raúl Díaz");
      fireEvent.click(screen.getByRole("button", { name: "Invitar" }));
      const dialog = await screen.findByRole("dialog", { name: "Invitar al equipo" });

      fireEvent.change(within(dialog).getByLabelText("Email"), { target: { value: "  nuevo2@example.com " } });
      fireEvent.click(within(dialog).getByRole("checkbox", { name: /Recepción/ }));
      fireEvent.click(within(dialog).getByRole("checkbox", { name: /Entrenador/ }));
      fireEvent.click(within(dialog).getByRole("button", { name: "Enviar invitación" }));

      await waitFor(() =>
        expect(clubsMock.inviteStaff).toHaveBeenCalledWith("c1", "nuevo2@example.com", ["RECEPTION", "COACH"]),
      );
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(toast.success).toHaveBeenCalledWith("Invitación enviada a nuevo2@example.com");
      expect(clubsMock.staff).toHaveBeenCalledTimes(2);
    });

    it("si el back la rechaza, la ventana sigue abierta con su mensaje", async () => {
      clubsMock.inviteStaff.mockRejectedValue(
        new ApiError("Ya forma parte del equipo", 409, "CLUB_STAFF_ALREADY_MEMBER"),
      );
      renderPage();
      await screen.findByText("Raúl Díaz");
      fireEvent.click(screen.getByRole("button", { name: "Invitar" }));
      const dialog = await screen.findByRole("dialog", { name: "Invitar al equipo" });

      fireEvent.change(within(dialog).getByLabelText("Email"), { target: { value: "raul@example.com" } });
      fireEvent.click(within(dialog).getByRole("checkbox", { name: /Recepción/ }));
      fireEvent.click(within(dialog).getByRole("button", { name: "Enviar invitación" }));

      expect(await within(dialog).findByRole("alert")).toBeInTheDocument();
      expect(screen.getByRole("dialog", { name: "Invitar al equipo" })).toBeInTheDocument();
      expect(toast.success).not.toHaveBeenCalled();
    });

    it("«Roles» abre la ventana con los roles de esa persona y guarda los nuevos", async () => {
      clubsMock.updateStaffRoles.mockResolvedValue({});
      renderPage();
      fireEvent.click(await screen.findByRole("button", { name: "Cambiar los roles de Raúl Díaz" }));
      const dialog = await screen.findByRole("dialog", { name: "Roles de Raúl Díaz" });

      expect(within(dialog).getByRole("checkbox", { name: /Recepción/ })).toBeChecked();
      expect(within(dialog).getByRole("checkbox", { name: /Gestor/ })).not.toBeChecked();
      fireEvent.click(within(dialog).getByRole("checkbox", { name: /Gestor/ }));
      fireEvent.click(within(dialog).getByRole("button", { name: "Guardar roles" }));

      await waitFor(() => expect(clubsMock.updateStaffRoles).toHaveBeenCalledWith("c1", "u2", ["RECEPTION", "MANAGER"]));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(toast.success).toHaveBeenCalledWith("Roles actualizados");
    });

    it("quitarle todos los roles avisa y no manda nada; el último propietario, el mensaje del back", async () => {
      clubsMock.updateStaffRoles.mockRejectedValue(
        new ApiError("sin propietario", 409, "CLUB_STAFF_LAST_OWNER"),
      );
      renderPage();
      fireEvent.click(await screen.findByRole("button", { name: "Cambiar los roles de Marta Gómez" }));
      const dialog = await screen.findByRole("dialog", { name: "Roles de Marta Gómez" });

      fireEvent.click(within(dialog).getByRole("checkbox", { name: /Propietario/ }));
      fireEvent.click(within(dialog).getByRole("button", { name: "Guardar roles" }));
      expect(await within(dialog).findByText("Elige al menos un rol")).toBeInTheDocument();
      expect(clubsMock.updateStaffRoles).not.toHaveBeenCalled();

      // Vuelve a ponerse el suyo y el back dice que es el último propietario
      fireEvent.click(within(dialog).getByRole("checkbox", { name: /Propietario/ }));
      fireEvent.click(within(dialog).getByRole("button", { name: "Guardar roles" }));
      expect(await within(dialog).findByRole("alert")).toHaveTextContent("El club necesita al menos un propietario");
    });
  });

  describe("quitar, reenviar y anular piden confirmación", () => {
    it("quitar a un miembro: nada hasta confirmar, luego lo quita y avisa", async () => {
      clubsMock.removeStaff.mockResolvedValue(undefined);
      renderPage();
      fireEvent.click(await screen.findByRole("button", { name: "Quitar a Raúl Díaz del equipo" }));
      const dialog = await screen.findByRole("alertdialog", { name: "¿Quitar a Raúl Díaz del equipo?" });
      expect(clubsMock.removeStaff).not.toHaveBeenCalled();

      fireEvent.click(within(dialog).getByRole("button", { name: "Quitar del equipo" }));
      await waitFor(() => expect(clubsMock.removeStaff).toHaveBeenCalledWith("c1", "u2"));
      await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Raúl Díaz ya no forma parte del equipo"));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    });

    it("reenviar una invitación: confirma y la reenvía", async () => {
      clubsMock.resendStaffInvitation.mockResolvedValue({});
      renderPage();
      fireEvent.click(await screen.findByRole("button", { name: "Reenviar la invitación a nuevo@example.com" }));
      const dialog = await screen.findByRole("alertdialog", { name: "¿Reenviar la invitación a nuevo@example.com?" });

      fireEvent.click(within(dialog).getByRole("button", { name: "Reenviar" }));
      await waitFor(() => expect(clubsMock.resendStaffInvitation).toHaveBeenCalledWith("c1", "i1"));
      await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Invitación reenviada a nuevo@example.com"));
    });

    it("anular una invitación: confirma y la anula; «Cancelar» no hace nada", async () => {
      clubsMock.revokeStaffInvitation.mockResolvedValue(undefined);
      renderPage();
      fireEvent.click(await screen.findByRole("button", { name: "Anular la invitación a nuevo@example.com" }));
      let dialog = await screen.findByRole("alertdialog", { name: "¿Anular la invitación a nuevo@example.com?" });
      fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
      expect(clubsMock.revokeStaffInvitation).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole("button", { name: "Anular la invitación a nuevo@example.com" }));
      dialog = await screen.findByRole("alertdialog", { name: "¿Anular la invitación a nuevo@example.com?" });
      fireEvent.click(within(dialog).getByRole("button", { name: "Anular invitación" }));
      await waitFor(() => expect(clubsMock.revokeStaffInvitation).toHaveBeenCalledWith("c1", "i1"));
      await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Invitación a nuevo@example.com anulada"));
    });

    it("si el back rechaza quitar al último propietario, enseña su mensaje", async () => {
      clubsMock.removeStaff.mockRejectedValue(new ApiError("sin propietario", 409, "CLUB_STAFF_LAST_OWNER"));
      renderPage();
      fireEvent.click(await screen.findByRole("button", { name: "Quitar a Marta Gómez del equipo" }));
      fireEvent.click(await screen.findByRole("button", { name: "Quitar del equipo" }));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("El club necesita al menos un propietario"));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    });
  });

  it("quitar del equipo avisa de qué pasa con sus clases y lo que se le deba", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Quitar a Raúl Díaz del equipo" }));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent(
      "Si da clases, las futuras se quedan sin entrenador; lo ya dado y lo que se le deba se conserva.",
    );
  });

  describe("quitar a un entrenador con horas sin pagar", () => {
    const coachRow = (extra: Record<string, unknown> = {}) => ({
      coachStaffId: "sc2", userId: "u2", name: "Raúl Díaz", owedCents: 4500, previousOwedCents: 1000, ...extra,
    });
    const openRemove = async () => {
      renderPage();
      fireEvent.click(await screen.findByRole("button", { name: "Quitar a Raúl Díaz del equipo" }));
      return screen.findByRole("alertdialog");
    };

    it("con el módulo encendido y lo que se le debe, avisa con la suma de lo del mes y lo anterior", async () => {
      accountsState.on = true;
      coachesMock.overview.mockResolvedValue({ month: "2026-11", coaches: [coachRow()], totals: {} });
      const dialog = await openRemove();
      expect(await within(dialog).findByRole("alert")).toHaveTextContent(
        "Se le deben 55,00 € de horas. Seguirá en el pago a entrenadores hasta que se le pague.",
      );
    });

    it("sin deuda no avisa", async () => {
      accountsState.on = true;
      coachesMock.overview.mockResolvedValue({
        month: "2026-11", coaches: [coachRow({ owedCents: 0, previousOwedCents: 0 })], totals: {},
      });
      const dialog = await openRemove();
      await vi.waitFor(() => expect(coachesMock.overview).toHaveBeenCalled());
      expect(within(dialog).queryByRole("alert")).not.toBeInTheDocument();
    });

    it("con el módulo apagado, ni lo consulta", async () => {
      await openRemove();
      expect(coachesMock.overview).not.toHaveBeenCalled();
    });

    it("sin permiso de cuentas, ni lo consulta", async () => {
      accountsState.on = true;
      accessMock.can.mockImplementation((area: string) => area !== "accounts");
      await openRemove();
      expect(coachesMock.overview).not.toHaveBeenCalled();
    });
  });
});
