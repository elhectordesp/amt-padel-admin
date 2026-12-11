/**
 * El título de la pestaña del navegador en el diseño nuevo (spec R1 §7-10):
 * «Hoy · AMT Pádel». Lo pone cada ruta con `metadata` en su layout o su página
 * (componentes de servidor), como pide Next: si lo pusiera un efecto en el
 * cliente, el <title> de los metadatos lo pisaría al volver a pintar.
 * Vive fuera de los componentes de cliente para que un layout de servidor
 * pueda importarlo como valor.
 */
export const APP_TITLE = "AMT Pádel";

export function pageTitle(title: string): string {
  return `${title} · ${APP_TITLE}`;
}
