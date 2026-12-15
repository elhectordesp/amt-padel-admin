import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { vi } from "vitest";

/** El ancho de la pantalla para `useMediaQuery` (jsdom no trae matchMedia). */
export function stubWidth(width: number) {
  vi.stubGlobal("matchMedia", (query: string) => {
    const max = /max-width:\s*(\d+)px/.exec(query);
    const min = /min-width:\s*(\d+)px/.exec(query);
    return {
      matches: max ? width <= Number(max[1]) : min ? width >= Number(min[1]) : false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    };
  });
}

/**
 * Pinta una pieza de A dentro de su tema, con su caché de consultas, y deja ver qué se recarga.
 * Por defecto, como en un ordenador (1280 px); `width` simula otra pantalla.
 */
export function renderA(ui: React.ReactNode, options: { width?: number } = {}) {
  stubWidth(options.width ?? 1280);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const user = userEvent.setup();
  const view = render(
    <QueryClientProvider client={qc}>
      <div data-ui="a">{ui}</div>
    </QueryClientProvider>,
  );
  return { user, qc, invalidate, ...view };
}
