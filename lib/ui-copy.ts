import Cookies from "js-cookie";
import type { PanelDesign } from "./services/admin";
import { UI_COPY_A, UI_COPY_COOKIE } from "./ui-routes";

/**
 * La copia en el aparato del ajuste «diseño nuevo» de la cuenta
 * (`User.panelDesign`): la cookie `amt_ui=a` cuando es NEW, y ninguna en otro
 * caso. La lee el middleware para servir la versión A de la ruta antes de
 * pintar (lib/ui-routes.ts).
 *
 * Se escribe al entrar (login), la corrige <UiCopySync /> cuando /auth/me trae
 * otro valor y se borra al salir (removeTokens). No es un permiso: quien la
 * cambiara a mano vería A con sus mismos permisos, que aplican el back y
 * AccessGate.
 */

// Los mismos atributos que el token (lib/api.ts)
const COOKIE_ATTRIBUTES = {
  expires:  7,
  sameSite: "strict",
  secure:   process.env.NODE_ENV === "production",
} as const;

/** Deja la copia como dice la cuenta: `a` si es NEW; si no (CURRENT, null o sin el campo), ninguna. */
export function setUiCopy(design: PanelDesign | null | undefined): void {
  if (design === "NEW") Cookies.set(UI_COPY_COOKIE, UI_COPY_A, COOKIE_ATTRIBUTES);
  else clearUiCopy();
}

export function clearUiCopy(): void {
  Cookies.remove(UI_COPY_COOKIE);
}
