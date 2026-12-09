import axios from "axios";
import type { AxiosRequestConfig } from "axios";
import Cookies from "js-cookie";
import { CLUB_ROLE_FORBIDDEN_MESSAGE } from "./club-permissions";
import { LOGIN_REASON_NO_ACCESS, NO_ACCESS_MESSAGE, isPanelRole, isPlayerSessionPath, isPublicPath, tokenRole } from "./session";
import { clearUiCopy } from "./ui-copy";

const TOKEN_KEY         = "amt_admin_token";
const REFRESH_TOKEN_KEY = "amt_admin_refresh";

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "";

export const api = axios.create({
  baseURL: apiUrl,
  timeout: 10_000,
});

/**
 * Con lo que se rechazan las peticiones que fallan: el mensaje del back y,
 * si los hay, el estado HTTP y su código de error (`code`), para distinguir
 * un error concreto sin comparar textos, y los datos estructurados con que el
 * back acompaña a algunos 409 (`details`, p. ej. lo que choca con un bloqueo).
 */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly code?: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * Lo que se enseña con un 429 (pasado un límite de peticiones). El back manda
 * el código TOO_MANY_REQUESTS; antes mandaba "ThrottlerException: Too Many
 * Requests" y el login decía "Error al conectar con el servidor".
 */
export const TOO_MANY_REQUESTS_MESSAGE = "Demasiados intentos. Espera unos minutos y vuelve a intentarlo.";

// ── Token helpers ──────────────────────────────────────────────────────────
const SECURE_COOKIE = process.env.NODE_ENV === "production";

export function setToken(token: string) {
  Cookies.set(TOKEN_KEY, token, { expires: 7, sameSite: "strict", secure: SECURE_COOKIE });
}

export function setRefreshToken(token: string) {
  Cookies.set(REFRESH_TOKEN_KEY, token, { expires: 7, sameSite: "strict", secure: SECURE_COOKIE });
}

export function removeTokens() {
  Cookies.remove(TOKEN_KEY);
  Cookies.remove(REFRESH_TOKEN_KEY);
  // La copia del ajuste del diseño nuevo es de esta sesión
  clearUiCopy();
}

export function getToken() {
  return Cookies.get(TOKEN_KEY) ?? null;
}

export function getRefreshToken() {
  return Cookies.get(REFRESH_TOKEN_KEY) ?? null;
}

// ── Request interceptor: adjunta el token a cada petición ─────────────────
api.interceptors.request.use((config) => {
  const token = Cookies.get(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// ── Refresh token logic ────────────────────────────────────────────────────
let isRefreshing = false;
type QueueItem = { resolve: (token: string) => void; reject: (err: unknown) => void };
let failedQueue: QueueItem[] = [];

function processQueue(error: unknown, token: string | null = null) {
  failedQueue.forEach((p) => (error ? p.reject(error) : p.resolve(token!)));
  failedQueue = [];
}

/** Motivo con el que se manda a /login (?motivo=…): el formulario lo explica. */
export const LOGIN_REASON_CLUB_DEACTIVATED = "club-desactivado";

/**
 * El cuerpo de un error. Con `responseType: "blob"` (las descargas) llega como
 * Blob: se lee su JSON para que el mensaje y el código sean los del back y no
 * un «Error de conexión». Algo que no es JSON se queda sin cuerpo.
 */
interface ErrorBody {
  message?: string | string[];
  error?:   string;
  code?:    unknown;
  details?: unknown;
}

async function errorBody(data: unknown): Promise<ErrorBody | undefined> {
  if (typeof Blob !== "undefined" && data instanceof Blob) {
    try {
      const parsed: unknown = JSON.parse(await data.text());
      return parsed && typeof parsed === "object" ? (parsed as ErrorBody) : undefined;
    } catch {
      return undefined;
    }
  }
  return data && typeof data === "object" ? (data as ErrorBody) : undefined;
}

/** El back corta la sesión del admin de un club que AMT desactivó. */
function isClubDeactivated(err: unknown): boolean {
  return (err as { response?: { data?: { code?: string } } })?.response?.data?.code === "CLUB_DEACTIVATED";
}

function forceLogout(reason?: string) {
  removeTokens();
  // En una página pública (login, restablecer…) ya se está fuera: recargar
  // /login desde /login es un bucle de recargas
  if (typeof window !== "undefined" && isPublicPath(window.location.pathname) && !reason) return;
  const target = reason ? `/login?motivo=${reason}` : "/login";
  try {
    window.location.href = target;
  } catch {
    // Fallback si window no está disponible (SSR edge case)
    if (typeof window !== "undefined") window.location.replace(target);
  }
}

// ── Response interceptor: unwrap + refresh silencioso en 401 ──────────────
api.interceptors.response.use(
  (res) => (res.data?.data !== undefined ? { ...res, data: res.data.data ?? null } : res),
  async (err) => {
    const original = err.config as AxiosRequestConfig & { _retry?: boolean };

    // No interceptar 401 en rutas de autenticación — dejar pasar el error original
    const isAuthRoute = original.url?.includes('/auth/login') || original.url?.includes('/auth/refresh');
    if (isAuthRoute) return Promise.reject(err);

    // AMT ha desactivado su club: tampoco tendrá sesión nueva, fuera ya
    if (err.response?.status === 401 && isClubDeactivated(err)) {
      forceLogout(LOGIN_REASON_CLUB_DEACTIVATED);
      return Promise.reject(err);
    }

    if (err.response?.status === 401 && !original._retry) {
      const refreshToken = getRefreshToken();

      // Sin refresh token → logout inmediato
      if (!refreshToken) {
        forceLogout();
        return Promise.reject(err);
      }

      // Si ya hay un refresh en curso, encolar y esperar
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({
            resolve: (token) => {
              original.headers = { ...original.headers, Authorization: `Bearer ${token}` };
              resolve(api(original));
            },
            reject,
          });
        });
      }

      original._retry = true;
      isRefreshing = true;

      try {
        const { data } = await axios.post(
          `${apiUrl}/auth/refresh`,
          { refreshToken },
        );
        // La respuesta está envuelta en { success, data: { token, refreshToken } }
        const tokens = data?.data ?? data;
        // Un gestor al que le quitaron del club renueva como jugador: guarda
        // la sesión y /elegir-club decide (un solo club: entra; varios: elige;
        // ninguno: fuera). Antes se quedaba dentro con todo a 0 (P2-16).
        if (tokenRole(tokens.token) === "user") {
          setToken(tokens.token);
          setRefreshToken(tokens.refreshToken);
          // En /elegir-club y /invitacion-equipo la sesión de jugador es lo normal: se sigue
          if (!isPlayerSessionPath(window.location.pathname)) {
            const lost = new ApiError(CLUB_ROLE_FORBIDDEN_MESSAGE, 403);
            processQueue(lost, null);
            window.location.href = "/elegir-club";
            return Promise.reject(lost);
          }
        } else if (!isPanelRole(tokenRole(tokens.token))) {
          // Cualquier otro rol que no entra al panel: fuera.
          const noAccess = new ApiError(NO_ACCESS_MESSAGE, 403);
          processQueue(noAccess, null);
          forceLogout(LOGIN_REASON_NO_ACCESS);
          return Promise.reject(noAccess);
        }
        setToken(tokens.token);
        setRefreshToken(tokens.refreshToken);

        processQueue(null, tokens.token);
        original.headers = { ...original.headers, Authorization: `Bearer ${tokens.token}` };
        return api(original);
      } catch (refreshErr) {
        processQueue(refreshErr, null);
        forceLogout(isClubDeactivated(refreshErr) ? LOGIN_REASON_CLUB_DEACTIVATED : undefined);
        return Promise.reject(refreshErr);
      } finally {
        isRefreshing = false;
      }
    }

    if (err.response?.status === 429) {
      return Promise.reject(new ApiError(TOO_MANY_REQUESTS_MESSAGE, 429, "TOO_MANY_REQUESTS"));
    }

    // Una descarga (responseType blob) que falla trae su error como un Blob JSON
    const body = await errorBody(err.response?.data);
    const message =
      body?.message ??
      body?.error ??
      "Error de conexión";
    const code = body?.code;
    if (code === "CLUB_ROLE_FORBIDDEN") {
      return Promise.reject(new ApiError(CLUB_ROLE_FORBIDDEN_MESSAGE, err.response?.status, code));
    }
    return Promise.reject(
      new ApiError(
        Array.isArray(message) ? message[0] : message,
        err.response?.status,
        typeof code === "string" ? code : undefined,
        body?.details,
      ),
    );
  },
);

// Alias mantenido para compatibilidad con código antiguo
export function removeToken() {
  removeTokens();
}
