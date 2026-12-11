/**
 * Pulsa Tab y espera a que el foco vuelva dentro de `layer` (la ventana o el
 * cajón con sus guardas).
 *
 * Por qué se espera: las guardas de foco de @base-ui/react devuelven el foco
 * dentro en el fotograma siguiente, no en el mismo instante. Un test que
 * comprueba justo después de cada Tab depende de lo rápida que sea la máquina
 * (en local pasaba y en el CI no). En un navegador real, con 25 ms o más entre
 * teclas, el foco no sale nunca (R1 §7-3, trampa-cadencia del 10/12): ese es
 * el comportamiento que se prueba. Si el foco no volviera, `waitFor` falla.
 */
import { expect } from "vitest";
import { waitFor } from "@testing-library/react";

interface Tabber {
  tab: (options?: { shift?: boolean }) => Promise<void>;
}

export async function tabAndStayInside(user: Tabber, layer: Element, shift = false): Promise<void> {
  await user.tab({ shift });
  await waitFor(() => expect(layer.contains(document.activeElement)).toBe(true));
}
