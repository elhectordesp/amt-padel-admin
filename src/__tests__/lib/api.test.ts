import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import axios, { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from "axios";
import Cookies from "js-cookie";

vi.mock("js-cookie", () => ({
  default: { get: vi.fn(() => "refresh-token"), set: vi.fn(), remove: vi.fn() },
}));

import { api, removeTokens } from "../../../lib/api";

/** Un JWT con ese rol (sin firma: el panel no la comprueba). */
function tokenWithRole(role: string): string {
  const body = Buffer.from(JSON.stringify({ role })).toString("base64").replace(/=+$/g, "");
  return `h.${body}.s`;
}

/** Respuesta de error del back para cualquier petición. */
function backAnswers(status: number, data: unknown) {
  api.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
    const response = { status, data, headers: {}, config, statusText: "" } as AxiosResponse;
    throw new AxiosError("error", String(status), config, null, response);
  };
}

describe("api: club desactivado a mitad de sesión", () => {
  const originalLocation = window.location;

  beforeEach(() => {
    Object.defineProperty(window, "location", { value: { href: "", pathname: "/dashboard" }, writable: true });
  });

  afterEach(() => {
    Object.defineProperty(window, "location", { value: originalLocation });
  });

  it("con 401 CLUB_DEACTIVATED manda a /login con el motivo, sin intentar renovar la sesión", async () => {
    backAnswers(401, { success: false, code: "CLUB_DEACTIVATED", error: "Tu club está desactivado." });

    await expect(api.get("/admin/tournaments")).rejects.toBeDefined();

    expect(window.location.href).toBe("/login?motivo=club-desactivado");
  });

  // P2-17: el back de antes mandaba "ThrottlerException: Too Many Requests"
  it.each([
    [{ success: false, error: "ThrottlerException: Too Many Requests" }],
    [{ success: false, code: "TOO_MANY_REQUESTS", error: "Demasiados intentos." }],
  ])("un 429 (%j) llega con un texto claro y el código TOO_MANY_REQUESTS", async (data) => {
    backAnswers(429, data);

    await expect(api.get("/admin/tournaments")).rejects.toMatchObject({
      message: "Demasiados intentos. Espera unos minutos y vuelve a intentarlo.",
      status: 429,
      code: "TOO_MANY_REQUESTS",
    });
    expect(window.location.href).toBe("");
  });

  it("otro error no saca de la sesión: llega como ApiError con su código", async () => {
    backAnswers(409, { success: false, code: "CLUB_NOT_CONFIGURED", error: "Este club aún está por configurar" });

    await expect(api.delete("/admin/clubs/c1")).rejects.toMatchObject({
      message: "Este club aún está por configurar",
      status: 409,
      code: "CLUB_NOT_CONFIGURED",
    });
    expect(window.location.href).toBe("");
  });

  // Las descargas (Excel, ZIP) piden un Blob: el error del back llega como Blob
  it("un error de una descarga (Blob JSON) llega con el mensaje y el código del back", async () => {
    backAnswers(
      400,
      new Blob([JSON.stringify({ success: false, code: "LEDGER_TOO_MANY_RECEIPTS", message: "Hay 301 justificantes" })]),
    );

    await expect(api.get("/admin/clubs/c1/accounts/receipts.zip", { responseType: "blob" })).rejects.toMatchObject({
      message: "Hay 301 justificantes",
      status: 400,
      code: "LEDGER_TOO_MANY_RECEIPTS",
    });
  });

  it("un error de una descarga que no es JSON queda como «Error de conexión», sin romper", async () => {
    backAnswers(502, new Blob(["<html>Bad gateway</html>"]));

    await expect(api.get("/admin/clubs/c1/accounts/export.xlsx", { responseType: "blob" })).rejects.toMatchObject({
      message: "Error de conexión",
      status: 502,
    });
  });
});

describe("api: un admin al que le quitan el rol renueva como jugador (P2-16)", () => {
  const originalLocation = window.location;
  const originalAdapter = axios.defaults.adapter;

  beforeEach(() => {
    Object.defineProperty(window, "location", { value: { href: "", pathname: "/dashboard" }, writable: true });
    vi.mocked(Cookies.set).mockClear();
  });

  afterEach(() => {
    Object.defineProperty(window, "location", { value: originalLocation });
    axios.defaults.adapter = originalAdapter;
  });

  it("si la sesión renovada es de jugador (le quitaron del club): se guarda y va a /elegir-club", async () => {
    backAnswers(401, { success: false, error: "Sesión caducada" });
    // /auth/refresh va por axios (no por api): devuelve un token de jugador
    axios.defaults.adapter = async (config: InternalAxiosRequestConfig) => ({
      status: 200, statusText: "OK", headers: {}, config,
      data: { success: true, data: { token: tokenWithRole("user"), refreshToken: "r2" } },
    } as AxiosResponse);

    await expect(api.get("/admin/stats/finance")).rejects.toMatchObject({ status: 403 });

    expect(window.location.href).toBe("/elegir-club");
    // La sesión de jugador se guarda: /elegir-club decide si entra, elige o sale
    expect(Cookies.set).toHaveBeenCalled();
  });

  it("si la sesión renovada no es de panel ni de jugador: fuera, a /login?motivo=sin-acceso", async () => {
    backAnswers(401, { success: false, error: "Sesión caducada" });
    axios.defaults.adapter = async (config: InternalAxiosRequestConfig) => ({
      status: 200, statusText: "OK", headers: {}, config,
      data: { success: true, data: { token: tokenWithRole("otro"), refreshToken: "r2" } },
    } as AxiosResponse);

    await expect(api.get("/admin/stats/finance")).rejects.toMatchObject({ status: 403 });

    expect(window.location.href).toBe("/login?motivo=sin-acceso");
    expect(Cookies.set).not.toHaveBeenCalled();
  });
});

describe("api: sin sesión en una página pública", () => {
  const originalLocation = window.location;

  afterEach(() => {
    Object.defineProperty(window, "location", { value: originalLocation });
  });

  it.each(["/login", "/aceptar-invitacion", "/invitacion-equipo", "/restablecer"])(
    "un 401 en %s no recarga la página (bucle de recargas)",
    async (pathname) => {
      Object.defineProperty(window, "location", { value: { href: "", pathname }, writable: true });
      vi.mocked(Cookies.get).mockReturnValue(undefined as never);
      backAnswers(401, { success: false, error: "No autorizado" });

      await expect(api.get("/auth/me")).rejects.toBeDefined();

      expect(window.location.href).toBe("");
      vi.mocked(Cookies.get).mockReturnValue("refresh-token" as never);
    },
  );
});

describe("api: al salir", () => {
  it("removeTokens borra el token, el de renovar y la copia del diseño nuevo (amt_ui)", () => {
    vi.mocked(Cookies.remove).mockClear();

    removeTokens();

    expect(Cookies.remove).toHaveBeenCalledWith("amt_admin_token");
    expect(Cookies.remove).toHaveBeenCalledWith("amt_admin_refresh");
    expect(Cookies.remove).toHaveBeenCalledWith("amt_ui");
  });
});
