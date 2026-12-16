/**
 * Mensajes del club a sus clientes en A (R2b E4). Port de `mi-club-mensajes-page.test.tsx`:
 * no se envía sin ver antes a cuántos llega; el recuento y el envío llevan los filtros
 * elegidos, la confirmación dice cuántos clientes son y el historial enseña lo enviado.
 * Se añaden los estados (0 destinatarios, error al enviar, historial vacío y con error),
 * el filtro de días, la paginación, el aviso de AMT y la puerta del armazón.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/mi-club/mensajes",
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
const session = vi.hoisted(() => ({ role: "club" as string | null, clubId: "c1" as string | null }));
vi.mock("@/lib/use-role", () => ({
  useRole: () => session,
  isClub: (r: string | null) => r === "club",
}));
// Los roles del equipo en el club (los de /auth/me): `useClubAccess` y la tabla de permisos, de verdad
const team = vi.hoisted(() => ({ roles: ["OWNER"] as string[] }));
vi.mock("@/lib/use-me", () => ({
  useMe: () => ({
    data: { id: "staff", name: "Equipo", activeClubId: "c1", clubs: [{ clubId: "c1", clubName: "Club Centro", roles: team.roles }] },
    isLoading: false,
    isError: false,
  }),
}));
vi.mock("@/lib/use-accounts-enabled", () => ({ useAccountsEnabled: () => false }));
const customers = vi.hoisted(() => ({ tags: vi.fn() }));
vi.mock("@/lib/services/club-customers", async () => {
  const actual = await vi.importActual<typeof import("@/lib/services/club-customers")>("@/lib/services/club-customers");
  return { ...actual, clubCustomersService: customers };
});
const service = vi.hoisted(() => ({ list: vi.fn(), preview: vi.fn(), send: vi.fn() }));
vi.mock("@/lib/services/club-messages", async () => {
  const actual = await vi.importActual<typeof import("@/lib/services/club-messages")>("@/lib/services/club-messages");
  return { ...actual, clubMessagesService: service };
});

import MensajesPage from "../../../../app/(a)/mi-club/mensajes/page";
import { AccessGate } from "@/components/shell/access-gate";

const SENT = {
  id: "m1", title: "Cerramos el sábado", body: "Torneo", sendPush: true, sendEmail: true,
  segment: { members: true, tags: ["vip"] }, recipientCount: 12, pushCount: 8, emailCount: 9, emailFailedCount: 1,
  emailPendingCount: 0,
  sentBy: { id: "u1", name: "Gestor Club" }, createdAt: "2026-11-10T09:30:00.000Z",
};

function renderPage(roles: string[] = ["OWNER"]) {
  team.roles = roles;
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MensajesPage />
    </QueryClientProvider>,
  );
}

const WAIT = { timeout: 5000 };

function fill() {
  fireEvent.change(screen.getByLabelText("Título"), { target: { value: "Abrimos la liga" } });
  fireEvent.change(screen.getByLabelText("Texto"), { target: { value: "Apúntate en recepción" } });
}

const previewButton = () => screen.getByRole("button", { name: /Ver a cuántos llega/ });

describe("Mensajes del club en A", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // jsdom no trae matchMedia: el PC (el filtro de socios es segmentado, no desplegable)
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    session.role = "club";
    session.clubId = "c1";
    customers.tags.mockResolvedValue(["vip"]);
    service.list.mockResolvedValue({ items: [SENT], total: 1, page: 1, pageSize: 20 });
    service.preview.mockResolvedValue({ recipients: 30, withPush: 20, withEmail: 25 });
    service.send.mockResolvedValue({ id: "m2", recipientCount: 30, pushCount: 20, emailsQueued: 25, createdAt: "2026-11-17T10:00:00.000Z" });
  });

  it("enseña el historial con destinatarios, push, emails y fallidos", async () => {
    renderPage();
    const row = (await screen.findByText("Cerramos el sábado", {}, WAIT)).closest("tr")!;
    expect(within(row).getByText(/Gestor Club · socios · etiqueta vip/)).toBeInTheDocument();
    expect(within(row).getByText("12")).toBeInTheDocument();
    expect(within(row).getByText("8")).toBeInTheDocument();
    expect(within(row).getByText("9")).toBeInTheDocument();
    expect(within(row).getByText("1")).toBeInTheDocument();
    expect(service.list).toHaveBeenCalledWith("c1", 1);
  });

  it("no deja enviar hasta ver a cuántos llega, y el recuento lleva los filtros", async () => {
    renderPage();
    await screen.findByText("Cerramos el sábado", {}, WAIT);
    fill();
    const sendButton = screen.getByRole("button", { name: "Enviar" }) as HTMLButtonElement;
    expect(sendButton.disabled).toBe(true);

    const members = screen.getByRole("group", { name: "Filtrar por socios" });
    fireEvent.click(within(members).getByRole("button", { name: "Solo socios" }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "vip" }, WAIT));
    fireEvent.click(previewButton());

    await waitFor(() => expect(service.preview).toHaveBeenCalledWith("c1", { members: true, tags: ["vip"] }), WAIT);
    expect(await screen.findByText(/30 clientes/, {}, WAIT)).toBeInTheDocument();
    await waitFor(() => expect(sendButton.disabled).toBe(false), WAIT);

    // Cambiar un filtro invalida el recuento
    fireEvent.click(within(members).getByRole("button", { name: "Todos los clientes" }));
    await waitFor(() => expect(sendButton.disabled).toBe(true), WAIT);
  });

  it("antes de enviar avisa de quién se queda fuera: sin canal, menores por su tutor y bajas (F21)", async () => {
    service.preview.mockResolvedValue({
      recipients: 14, withPush: 8, withEmail: 12, withoutContact: 2, viaGuardian: 3, excluded: 4,
    });
    renderPage();
    await screen.findByText("Cerramos el sábado", {}, WAIT);
    fill();
    fireEvent.click(previewButton());
    expect(await screen.findByText(/2 clientes sin app ni email: no recibirán nada/, {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText(/3 menores de 14: el mensaje va por email a su tutor/)).toBeInTheDocument();
    expect(screen.getByText(/4 clientes quedan fuera: de baja o menor de 14 sin consentimiento/)).toBeInTheDocument();
  });

  // Revisión de C6: avisa a terceros y no se puede retirar, así que un Intro de más no debe enviarlo
  it("al abrir la confirmación de envío, el foco está en «Cancelar»", async () => {
    renderPage();
    await screen.findByText("Cerramos el sábado", {}, WAIT);
    fill();
    fireEvent.click(previewButton());
    await screen.findByText(/30 clientes/, {}, WAIT);

    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Enviar a 30 clientes" }, WAIT);
    expect(within(dialog).getByText(/No se puede retirar/)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Cancelar" })).toHaveFocus();
    expect(within(dialog).getByRole("button", { name: "Enviar" })).not.toHaveFocus();
  });

  it("confirma con el número de clientes y manda título, texto, canales y filtros", async () => {
    renderPage();
    await screen.findByText("Cerramos el sábado", {}, WAIT);
    fill();
    fireEvent.click(screen.getByRole("checkbox", { name: "Email" }));
    fireEvent.click(previewButton());
    await screen.findByText(/30 clientes/, {}, WAIT);

    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    expect(await screen.findByText("Enviar a 30 clientes", {}, WAIT)).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Enviar" }).at(-1)!);

    await waitFor(
      () =>
        expect(service.send).toHaveBeenCalledWith("c1", {
          title: "Abrimos la liga",
          body: "Apúntate en recepción",
          sendPush: true,
          sendEmail: false,
          segment: {},
        }),
      WAIT,
    );
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Mensaje enviado a 30 clientes"), WAIT);
    // Enviado: el formulario queda limpio y la confirmación cerrada
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(), WAIT);
    expect(screen.getByLabelText("Título")).toHaveValue("");
    expect(screen.getByLabelText("Texto")).toHaveValue("");
  });

  it("con un rol de solo lectura (Torneos) se ve lo enviado, pero no el formulario ni «Enviar»", async () => {
    renderPage(["TOURNAMENTS"]);
    expect(await screen.findByText("Cerramos el sábado", {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByLabelText("Título")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Enviar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ver a cuántos llega/ })).not.toBeInTheDocument();
    // Y no se piden las etiquetas, que solo sirven para escribir
    expect(customers.tags).not.toHaveBeenCalled();
  });

  it("con escritura (Recepción) están el formulario y «Enviar»", async () => {
    renderPage(["RECEPTION"]);
    await screen.findByText("Cerramos el sábado", {}, WAIT);
    expect(screen.getByLabelText("Título")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Enviar" })).toBeInTheDocument();
  });

  describe("formulario", () => {
    it("el título y el texto llevan su contador, contado como el back", async () => {
      renderPage();
      await screen.findByText("Cerramos el sábado", {}, WAIT);
      expect(screen.getByText("0/80")).toBeInTheDocument();
      expect(screen.getByText("0/1000")).toBeInTheDocument();
      fillCounters();
      expect(screen.getByText("5/80")).toBeInTheDocument();
      expect(screen.getByText("3/1000")).toBeInTheDocument();
    });

    it("«Enviar» no se habilita sin título o sin texto aunque el recuento esté hecho", async () => {
      renderPage();
      await screen.findByText("Cerramos el sábado", {}, WAIT);
      fireEvent.change(screen.getByLabelText("Título"), { target: { value: "Solo título" } });
      fireEvent.click(previewButton());
      await screen.findByText(/30 clientes/, {}, WAIT);
      expect(screen.getByRole("button", { name: "Enviar" })).toBeDisabled();
      fireEvent.change(screen.getByLabelText("Texto"), { target: { value: "Ya hay texto" } });
      expect(screen.getByRole("button", { name: "Enviar" })).toBeEnabled();
    });

    it("sin ningún canal avisa y no deja enviar", async () => {
      renderPage();
      await screen.findByText("Cerramos el sábado", {}, WAIT);
      fill();
      fireEvent.click(previewButton());
      await screen.findByText(/30 clientes/, {}, WAIT);
      fireEvent.click(screen.getByRole("checkbox", { name: "Notificación en la app" }));
      fireEvent.click(screen.getByRole("checkbox", { name: "Email" }));
      expect(screen.getByText("Elige al menos un canal.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Enviar" })).toBeDisabled();
    });

    it("el filtro de días va al recuento: uno de la lista, o un número propio entre 1 y 3650", async () => {
      renderPage();
      await screen.findByText("Cerramos el sábado", {}, WAIT);
      const select = screen.getByLabelText("Sin reservar en los últimos");
      fireEvent.change(select, { target: { value: "30" } });
      fireEvent.click(previewButton());
      await waitFor(() => expect(service.preview).toHaveBeenLastCalledWith("c1", { inactiveDays: 30 }), WAIT);

      fireEvent.change(select, { target: { value: "other" } });
      // Sin número, ni se cuenta ni se envía, y dice por qué
      expect(screen.getByText("Entre 1 y 3650 días.")).toBeInTheDocument();
      expect(previewButton()).toBeDisabled();
      fireEvent.change(screen.getByLabelText("Número de días"), { target: { value: "5000" } });
      expect(screen.getByText("Entre 1 y 3650 días.")).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText("Número de días"), { target: { value: "45" } });
      expect(screen.queryByText("Entre 1 y 3650 días.")).not.toBeInTheDocument();
      fireEvent.click(previewButton());
      await waitFor(() => expect(service.preview).toHaveBeenLastCalledWith("c1", { inactiveDays: 45 }), WAIT);
    });

    it("elegir nivel y etiqueta los manda como filtros", async () => {
      renderPage();
      await screen.findByText("Cerramos el sábado", {}, WAIT);
      fireEvent.click(screen.getByRole("checkbox", { name: "3ª" }));
      fireEvent.click(await screen.findByRole("checkbox", { name: "vip" }, WAIT));
      fireEvent.click(previewButton());
      await waitFor(() => expect(service.preview).toHaveBeenCalledWith("c1", { tags: ["vip"], levels: ["3a"] }), WAIT);
    });

    it("sin etiquetas puestas lo dice, y si no cargan, «Reintentar» las pide otra vez", async () => {
      customers.tags.mockResolvedValue([]);
      const first = renderPage();
      expect(await screen.findByText("Aún no has puesto etiquetas a tus clientes.", {}, WAIT)).toBeInTheDocument();
      first.unmount();

      customers.tags.mockRejectedValueOnce(new Error("boom")).mockResolvedValue(["vip"]);
      renderPage();
      expect(await screen.findByText("No se pudieron cargar las etiquetas.", {}, WAIT)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
      expect(await screen.findByRole("checkbox", { name: "vip" }, WAIT)).toBeInTheDocument();
    });

    it("si el recuento falla, avisa con lo que dice el back y no deja enviar", async () => {
      service.preview.mockRejectedValue(new Error("No se pudo contar"));
      renderPage();
      await screen.findByText("Cerramos el sábado", {}, WAIT);
      fill();
      fireEvent.click(previewButton());
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se pudo contar"), WAIT);
      expect(screen.getByRole("button", { name: "Enviar" })).toBeDisabled();
    });
  });

  describe("0 destinatarios y error al enviar", () => {
    it("si nadie cumple los filtros lo dice y «Enviar» sigue apagado, enlazado a su motivo", async () => {
      service.preview.mockResolvedValue({ recipients: 0, withPush: 0, withEmail: 0 });
      renderPage();
      await screen.findByText("Cerramos el sábado", {}, WAIT);
      fill();
      fireEvent.click(previewButton());
      const reason = await screen.findByText("Nadie cumple estos filtros.", {}, WAIT);
      const send = screen.getByRole("button", { name: "Enviar" });
      expect(send).toBeDisabled();
      expect(send).toHaveAttribute("aria-describedby", reason.id);
    });

    it("si por los canales elegidos no llega a nadie, lo dice y no deja enviar", async () => {
      service.preview.mockResolvedValue({ recipients: 5, withPush: 0, withEmail: 5 });
      renderPage();
      await screen.findByText("Cerramos el sábado", {}, WAIT);
      fill();
      fireEvent.click(screen.getByRole("checkbox", { name: "Email" }));
      fireEvent.click(previewButton());
      expect(await screen.findByText(/Por los canales elegidos no llega a nadie/, {}, WAIT)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Enviar" })).toBeDisabled();
    });

    it("si el envío falla, la confirmación sigue abierta con lo que dice el back y se puede reintentar", async () => {
      service.send.mockRejectedValueOnce(new Error("Has superado el límite de envíos de hoy"));
      renderPage();
      await screen.findByText("Cerramos el sábado", {}, WAIT);
      fill();
      fireEvent.click(previewButton());
      await screen.findByText(/30 clientes/, {}, WAIT);

      fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
      const dialog = await screen.findByRole("alertdialog", { name: "Enviar a 30 clientes" }, WAIT);
      fireEvent.click(within(dialog).getByRole("button", { name: "Enviar" }));

      expect(await within(dialog).findByText("Has superado el límite de envíos de hoy", {}, WAIT)).toBeInTheDocument();
      expect(screen.getByRole("alertdialog", { name: "Enviar a 30 clientes" })).toBeInTheDocument();
      expect(toast.success).not.toHaveBeenCalled();
      // Nada se ha perdido del formulario
      expect(screen.getByLabelText("Título")).toHaveValue("Abrimos la liga");

      // Reintentar: sale bien, y el aviso del fallo se va con la confirmación
      fireEvent.click(within(dialog).getByRole("button", { name: "Enviar" }));
      await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Mensaje enviado a 30 clientes"), WAIT);
      expect(service.send).toHaveBeenCalledTimes(2);
    });

    it("al volver a abrir la confirmación no queda el error del intento anterior", async () => {
      service.send.mockRejectedValueOnce(new Error("Fallo del back"));
      renderPage();
      await screen.findByText("Cerramos el sábado", {}, WAIT);
      fill();
      fireEvent.click(previewButton());
      await screen.findByText(/30 clientes/, {}, WAIT);

      fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
      const dialog = await screen.findByRole("alertdialog", { name: "Enviar a 30 clientes" }, WAIT);
      fireEvent.click(within(dialog).getByRole("button", { name: "Enviar" }));
      await within(dialog).findByText("Fallo del back", {}, WAIT);
      fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(), WAIT);

      fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
      const again = await screen.findByRole("alertdialog", { name: "Enviar a 30 clientes" }, WAIT);
      expect(within(again).queryByText("Fallo del back")).not.toBeInTheDocument();
    });
  });

  describe("historial", () => {
    it("de 20 en 20: «Siguiente» pide la página 2 y tras enviar vuelve a la primera", async () => {
      service.list.mockResolvedValue({ items: [SENT], total: 45, page: 1, pageSize: 20 });
      renderPage();
      await screen.findByText("Cerramos el sábado", {}, WAIT);
      expect(screen.getByText("Página 1 de 3")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Anterior" })).toBeDisabled();

      fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
      await waitFor(() => expect(service.list).toHaveBeenCalledWith("c1", 2), WAIT);
      expect(await screen.findByText("Página 2 de 3", {}, WAIT)).toBeInTheDocument();

      fill();
      fireEvent.click(previewButton());
      await screen.findByText(/30 clientes/, {}, WAIT);
      fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
      const dialog = await screen.findByRole("alertdialog", { name: "Enviar a 30 clientes" }, WAIT);
      fireEvent.click(within(dialog).getByRole("button", { name: "Enviar" }));
      expect(await screen.findByText("Página 1 de 3", {}, WAIT)).toBeInTheDocument();
    });

    it("sin mensajes: «Aún no has enviado ningún mensaje» para quien escribe y otro texto para quien solo lee", async () => {
      service.list.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 });
      const first = renderPage();
      expect(await screen.findByText("Aún no has enviado ningún mensaje", {}, WAIT)).toBeInTheDocument();
      first.unmount();

      renderPage(["TOURNAMENTS"]);
      expect(await screen.findByText("El club aún no ha enviado ningún mensaje", {}, WAIT)).toBeInTheDocument();
    });

    it("si no llega el historial, lo dice y «Reintentar» lo pide otra vez", async () => {
      service.list.mockRejectedValueOnce(new Error("boom"));
      renderPage();
      expect(await screen.findByText("No se pudo cargar el historial.", {}, WAIT)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /Reintentar/ }));
      expect(await screen.findByText("Cerramos el sábado", {}, WAIT)).toBeInTheDocument();
    });

    it("un envío por push sin email enseña «—» en emails y fallidos, y los emails pendientes", async () => {
      service.list.mockResolvedValue({
        items: [
          { ...SENT, id: "m3", title: "Solo app", sendEmail: false, emailCount: 0, emailFailedCount: 0 },
          { ...SENT, id: "m4", title: "Con cola", emailPendingCount: 4 },
        ],
        total: 2, page: 1, pageSize: 20,
      });
      renderPage();
      const soloApp = (await screen.findByText("Solo app", {}, WAIT)).closest("tr")!;
      expect(within(soloApp).getAllByText("—")).toHaveLength(2);
      const conCola = screen.getByText("Con cola").closest("tr")!;
      expect(within(conCola).getByText("(+4 pendientes)")).toBeInTheDocument();
    });
  });

  describe("estados de la pantalla", () => {
    it("quien no es de un club (AMT) ve el armazón y el aviso, y no se pide nada", () => {
      session.role = "admin";
      session.clubId = null;
      renderPage();
      expect(screen.getByRole("heading", { name: "Mensajes" })).toBeInTheDocument();
      expect(screen.getByText("Solo para el equipo del club")).toBeInTheDocument();
      expect(screen.getByText("Entra con un usuario del club para ver esta pantalla.")).toBeInTheDocument();
      expect(service.list).not.toHaveBeenCalled();
      expect(customers.tags).not.toHaveBeenCalled();
    });

    it("mientras no se sabe el rol, un esqueleto y ninguna petición", () => {
      session.role = null;
      session.clubId = null;
      renderPage();
      expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
      expect(service.list).not.toHaveBeenCalled();
    });
  });

  describe("sin el área de clientes", () => {
    it.each([["COACH"], ["RESULTS"]])("el rol %s ve «sin acceso» y la pantalla ni se monta", async (role) => {
      team.roles = [role];
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={qc}>
          <AccessGate>
            <MensajesPage />
          </AccessGate>
        </QueryClientProvider>,
      );
      expect(await screen.findByText("Tu rol en este club no da acceso a esta sección")).toBeInTheDocument();
      expect(screen.queryByLabelText("Título")).not.toBeInTheDocument();
      expect(service.list).not.toHaveBeenCalled();
    });
  });
});

/** Un título de 5 caracteres y un texto de 3, para los contadores. */
function fillCounters() {
  fireEvent.change(screen.getByLabelText("Título"), { target: { value: "Hola!" } });
  fireEvent.change(screen.getByLabelText("Texto"), { target: { value: "Ey!" } });
}
