/**
 * Configuración en A (R5 E2, T4): la sección sale de `?tab=` y cada una lleva un solo
 * «Guardar» en el pie fijo, que solo aparece con cambios; con cambios sin guardar, cambiar
 * de sección (o irse) pregunta antes.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor, within } from "@testing-library/react";
import { renderA } from "../inscripciones-a/render-a";

const WAIT = { timeout: 5000 };

const nav = vi.hoisted(() => ({ tab: null as string | null }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(nav.tab ? `tab=${nav.tab}` : ""),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("next/link", () => ({
  // `replace` es de Next, no de `<a>`: se queda como marca para ver que los enlaces de sección no apilan historia
  default: ({ href, children, replace, ...rest }: { href: string; children: React.ReactNode; replace?: boolean }) => (
    <a href={href} data-replace={replace ? "" : undefined} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/components/shell/use-shell-nav", () => ({
  useShellNav: () => ({ role: "admin", groups: [], active: null }),
}));
const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast: toastMock }));

const adminMock = vi.hoisted(() => ({
  config: { getSection: vi.fn(), updateGeneral: vi.fn(), updateFaqs: vi.fn() },
  stats: vi.fn(),
}));
vi.mock("@/lib/services/admin", () => ({ adminService: adminMock }));

import ConfiguracionPage from "../../../../app/(a)/configuracion/page";

const GENERAL = {
  circuitName: "AMT Pádel", supportWhatsapp: "", contactEmail: "info@amtpadel.com", reglamentoUrl: "", privacyPolicyUrl: "",
  announcementBanner: { enabled: false, text: "", type: "info" }, maintenanceMode: { enabled: false, message: "" },
};
const FAQS = { categories: [{ category: "Cuenta", faqs: [{ q: "¿Cómo entro?", a: "Con tu email" }] }] };

const saveButtons = () => screen.queryAllByRole("button", { name: "Guardar cambios" });

beforeEach(() => {
  vi.clearAllMocks();
  nav.tab = null;
  adminMock.config.getSection.mockImplementation(async (section: string) => (section === "faqs" ? FAQS : GENERAL));
  adminMock.config.updateGeneral.mockImplementation(async (body: unknown) => body);
  adminMock.config.updateFaqs.mockResolvedValue({});
});

describe("Configuración — sección elegida", () => {
  it("sin ?tab= abre General, con su enlace marcado", async () => {
    renderA(<ConfiguracionPage />);
    expect(await screen.findByText("Contacto y reglamento", undefined, WAIT)).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Secciones de Configuración" });
    expect(within(nav).getByRole("link", { name: "General" })).toHaveAttribute("aria-current", "page");
    // Cambiar de sección no apila historia: «atrás» sale de Configuración
    expect(within(nav).getByRole("link", { name: "Circuito" })).toHaveAttribute("data-replace");
  });

  it("con un ?tab= que no existe cae en General", async () => {
    nav.tab = "no-existe";
    renderA(<ConfiguracionPage />);
    expect(await screen.findByText("Contacto y reglamento", undefined, WAIT)).toBeInTheDocument();
  });

  it("?tab=faqs abre las preguntas frecuentes, no las demás", async () => {
    nav.tab = "faqs";
    renderA(<ConfiguracionPage />);
    expect(await screen.findByRole("button", { name: "Añadir categoría" }, WAIT)).toBeInTheDocument();
    expect(screen.queryByText("Contacto y reglamento")).not.toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: "Secciones de Configuración" })).getByRole("link", { name: "Preguntas frecuentes" }))
      .toHaveAttribute("aria-current", "page");
  });

  it("la cabecera no lleva pestañas: la sección se elige en la navegación", async () => {
    renderA(<ConfiguracionPage />);
    await screen.findByText("Contacto y reglamento", undefined, WAIT);
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(screen.getAllByRole("navigation")).toHaveLength(1);
  });
});

describe("Configuración — un solo «Guardar» por sección", () => {
  it("sin cambios no hay «Guardar»; con ellos sale uno, y guarda lo editado", async () => {
    renderA(<ConfiguracionPage />);
    const email = await screen.findByLabelText("Email de contacto", undefined, WAIT);
    expect(saveButtons()).toHaveLength(0);

    fireEvent.change(email, { target: { value: "hola@amtpadel.com" } });
    expect(screen.getByText("Hay cambios sin guardar")).toBeInTheDocument();
    expect(saveButtons()).toHaveLength(1);

    fireEvent.click(saveButtons()[0]);
    await waitFor(() => expect(adminMock.config.updateGeneral).toHaveBeenCalledWith(expect.objectContaining({ contactEmail: "hola@amtpadel.com" })));
    await waitFor(() => expect(toastMock.success).toHaveBeenCalledWith("Configuración general guardada"));
    await waitFor(() => expect(saveButtons()).toHaveLength(0));
  });

  it("«Descartar» devuelve lo guardado y quita el pie", async () => {
    renderA(<ConfiguracionPage />);
    const email = await screen.findByLabelText("Email de contacto", undefined, WAIT);
    fireEvent.change(email, { target: { value: "otro@amtpadel.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));

    await waitFor(() => expect(screen.getByLabelText("Email de contacto")).toHaveValue("info@amtpadel.com"));
    expect(saveButtons()).toHaveLength(0);
    expect(adminMock.config.updateGeneral).not.toHaveBeenCalled();
  });

  it("las preguntas frecuentes también: añadir una categoría pide guardar, y guarda todo el árbol", async () => {
    nav.tab = "faqs";
    renderA(<ConfiguracionPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Añadir categoría" }, WAIT));
    expect(saveButtons()).toHaveLength(1);

    fireEvent.click(saveButtons()[0]);
    await waitFor(() =>
      expect(adminMock.config.updateFaqs).toHaveBeenCalledWith({
        categories: [FAQS.categories[0], { category: "Nueva categoría", faqs: [] }],
      }),
    );
    expect(toastMock.success).toHaveBeenCalledWith("Preguntas frecuentes guardadas");
  });

  it("las preguntas frecuentes, tras guardar, enseñan lo que devuelve el servidor y quitan el pie", async () => {
    nav.tab = "faqs";
    renderA(<ConfiguracionPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Añadir categoría" }, WAIT));
    expect(screen.getAllByLabelText("Nombre de la categoría")).toHaveLength(2);

    // Lo que el servidor guarda y devuelve en la siguiente lectura
    adminMock.config.getSection.mockImplementation(async () => ({ categories: [{ category: "Del servidor", faqs: [] }] }));
    fireEvent.click(saveButtons()[0]);

    expect(await screen.findByDisplayValue("Del servidor", undefined, WAIT)).toBeInTheDocument();
    expect(screen.getAllByLabelText("Nombre de la categoría")).toHaveLength(1);
    expect(saveButtons()).toHaveLength(0);
  });

  it("las preguntas frecuentes: «Descartar» devuelve lo guardado y quita el pie", async () => {
    nav.tab = "faqs";
    renderA(<ConfiguracionPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Añadir categoría" }, WAIT));
    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));

    await waitFor(() => expect(screen.getAllByLabelText("Nombre de la categoría")).toHaveLength(1));
    expect(saveButtons()).toHaveLength(0);
    expect(adminMock.config.updateFaqs).not.toHaveBeenCalled();
  });
});

describe("Configuración — salir con cambios sin guardar", () => {
  it("cambiar de sección con cambios pregunta antes; «Seguir editando» se queda con lo escrito", async () => {
    renderA(<ConfiguracionPage />);
    const email = await screen.findByLabelText("Email de contacto", undefined, WAIT);
    fireEvent.change(email, { target: { value: "hola@amtpadel.com" } });

    fireEvent.click(within(screen.getByRole("navigation", { name: "Secciones de Configuración" })).getByRole("link", { name: "Circuito" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Tienes cambios sin guardar. ¿Salir?" }, WAIT);
    expect(dialog).toHaveTextContent("esta sección de la configuración");

    fireEvent.click(within(dialog).getByRole("button", { name: "Seguir editando" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(screen.getByLabelText("Email de contacto")).toHaveValue("hola@amtpadel.com");
  });
});
