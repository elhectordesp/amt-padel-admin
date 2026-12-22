/**
 * Importar clientes en A (R2b E5). Port de `club-customer-import-dialog.test.tsx`:
 * elegir el CSV lanza la vista previa (dry-run) sin guardar, y solo «Importar»
 * confirma. Los errores del servidor se enseñan.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast }));
const service = vi.hoisted(() => ({ importCsv: vi.fn() }));
vi.mock("@/lib/services/club-customers", async () => {
  const actual = await vi.importActual<typeof import("@/lib/services/club-customers")>("@/lib/services/club-customers");
  return { ...actual, clubCustomersService: service };
});

import { CustomerImportDialog } from "@/components/admin/clientes-a/customer-import-dialog";

const PREVIEW = {
  total: 4, toCreate: 2, created: 0,
  duplicates: [{ line: 3, reason: "Ya existe un cliente con ese email" }],
  errors: [{ line: 5, message: "El email no es válido" }],
};
const WAIT = { timeout: 5000 };

async function renderDialog(onClose = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <CustomerImportDialog clubId="c1" onClose={onClose} />
    </QueryClientProvider>,
  );
  await screen.findByRole("dialog", { name: "Importar clientes" });
  return onClose;
}
const pick = (name: string) =>
  fireEvent.change(screen.getByLabelText("Fichero CSV"), {
    target: { files: [new File(["nombre;email\nAna;a@b.es"], name, { type: "text/csv" })] },
  });

/** Una respuesta del servidor que se resuelve cuando el test quiere (para cruzar dos comprobaciones). */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => vi.resetAllMocks());

describe("CustomerImportDialog", () => {
  it("vista previa con dry-run y confirmación aparte", async () => {
    service.importCsv.mockResolvedValueOnce(PREVIEW).mockResolvedValueOnce({ ...PREVIEW, created: 2 });
    await renderDialog();
    expect(screen.getByText("Paso 1 de 3")).toBeInTheDocument();
    pick("clientes.csv");

    await screen.findByText("2 de 4 filas entrarán.", {}, WAIT);
    expect(screen.getByText("Paso 2 de 3")).toBeInTheDocument();
    expect(service.importCsv).toHaveBeenCalledTimes(1);
    expect(service.importCsv.mock.calls[0][2]).toBe(true);
    expect(screen.getByText(/Línea 3: Ya existe un cliente/)).toBeTruthy();
    expect(screen.getByText(/Línea 5: El email no es válido/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Importar 2 clientes/ }));
    await screen.findByText("Importación terminada: 2 clientes añadidos.", {}, WAIT);
    expect(screen.getByText("Paso 3 de 3")).toBeInTheDocument();
    expect(service.importCsv.mock.calls[1][2]).toBe(false);
    expect(toast.success).toHaveBeenCalledWith("2 clientes importados");
  });

  it("con una sola fila se dice en singular: «1 cliente importado», «Importar 1 cliente», «1 cliente añadido»", async () => {
    const ONE = { total: 1, toCreate: 1, created: 0, duplicates: [], errors: [] };
    service.importCsv.mockResolvedValueOnce(ONE).mockResolvedValueOnce({ ...ONE, created: 1 });
    await renderDialog();
    pick("clientes.csv");
    fireEvent.click(await screen.findByRole("button", { name: "Importar 1 cliente" }, WAIT));
    await screen.findByText("Importación terminada: 1 cliente añadido.", {}, WAIT);
    expect(toast.success).toHaveBeenCalledWith("1 cliente importado");
  });

  it("si se cambia de fichero con la comprobación del primero en marcha, vale la del segundo aunque la del primero llegue después", async () => {
    const first = deferred<typeof PREVIEW>();
    const second = deferred<typeof PREVIEW>();
    service.importCsv.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise).mockResolvedValueOnce({ ...PREVIEW, toCreate: 3, created: 3 });
    await renderDialog();
    pick("a.csv");
    pick("b.csv");
    await waitFor(() => expect(service.importCsv).toHaveBeenCalledTimes(2));

    second.resolve({ ...PREVIEW, total: 5, toCreate: 3 });
    await screen.findByText("3 de 5 filas entrarán.", {}, WAIT);
    // La del primero llega tarde: no pisa la vista previa del segundo
    first.resolve(PREVIEW);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(screen.getByText("3 de 5 filas entrarán.")).toBeInTheDocument();
    expect(screen.queryByText("2 de 4 filas entrarán.")).not.toBeInTheDocument();

    // Y lo que se importa es el fichero de la vista previa
    fireEvent.click(screen.getByRole("button", { name: "Importar 3 clientes" }));
    await screen.findByText("Importación terminada: 3 clientes añadidos.", {}, WAIT);
    expect((service.importCsv.mock.calls[2][1] as File).name).toBe("b.csv");
  });

  it("el error de una comprobación vieja no tapa la vista previa del fichero nuevo", async () => {
    const first = deferred<typeof PREVIEW>();
    service.importCsv.mockReturnValueOnce(first.promise).mockResolvedValueOnce(PREVIEW);
    await renderDialog();
    pick("a.csv");
    pick("b.csv");
    await screen.findByText("2 de 4 filas entrarán.", {}, WAIT);
    first.reject(new Error("Falta la columna «nombre» en la cabecera"));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("2 de 4 filas entrarán.")).toBeInTheDocument();
  });

  it("si se vuelve a «Elegir otro fichero» antes de que llegue la comprobación, esa respuesta se descarta", async () => {
    const first = deferred<typeof PREVIEW>();
    const second = deferred<typeof PREVIEW>();
    service.importCsv.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    await renderDialog();
    pick("a.csv");
    pick("b.csv");
    second.resolve(PREVIEW);
    await screen.findByText("2 de 4 filas entrarán.", {}, WAIT);
    fireEvent.click(screen.getByRole("button", { name: "Elegir otro fichero" }));
    expect(await screen.findByText("Paso 1 de 3")).toBeInTheDocument();
    first.resolve({ ...PREVIEW, total: 9, toCreate: 9 });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(screen.getByText("Paso 1 de 3")).toBeInTheDocument();
    expect(screen.queryByText(/filas entrarán/)).not.toBeInTheDocument();
  });

  it("un fichero que no es .csv ni llega al servidor", async () => {
    await renderDialog();
    pick("clientes.xlsx");
    expect(screen.getByRole("alert").textContent).toMatch(/\.csv/);
    expect(service.importCsv).not.toHaveBeenCalled();
  });

  it("enseña el error del servidor", async () => {
    service.importCsv.mockRejectedValueOnce(new Error("Falta la columna «nombre» en la cabecera"));
    await renderDialog();
    pick("clientes.csv");
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/nombre/), WAIT);
  });

  it("si ninguna fila entra, «Importar» no se puede pulsar y «Elegir otro fichero» vuelve al principio", async () => {
    service.importCsv.mockResolvedValueOnce({ ...PREVIEW, toCreate: 0 });
    await renderDialog();
    pick("clientes.csv");
    await screen.findByText("0 de 4 filas entrarán.", {}, WAIT);
    expect(screen.getByRole("button", { name: /Importar 0 clientes/ })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Elegir otro fichero" }));
    expect(await screen.findByText("Paso 1 de 3")).toBeInTheDocument();
    expect(screen.getByLabelText("Fichero CSV")).toBeInTheDocument();
  });
});
