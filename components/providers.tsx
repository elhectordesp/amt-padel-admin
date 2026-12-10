"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster, type ToasterProps } from "sonner";
import { useState } from "react";
import { NavProgress } from "@/components/admin/nav-progress";
import { SearchModal } from "@/components/admin/search-modal";
import { SearchProvider } from "@/components/admin/search-context";
import { useMediaQuery } from "@/lib/use-media-query";
import { CLOSE_BUTTON_44_CLASS } from "@/lib/toast";
import { useUiScope } from "@/lib/ui-scope";

/** El nombre del aspa de cada aviso, en los dos temas (sonner trae «Close toast»). */
const CLOSE_LABEL = "Cerrar aviso";

/** Los avisos del tema actual: oscuros, como siempre. */
const CURRENT_TOAST_OPTIONS: ToasterProps["toastOptions"] = {
  closeButtonAriaLabel: CLOSE_LABEL,
  style: {
    background: "#1A1A1A",
    border:     "1px solid rgba(212,175,55,0.3)",
    color:      "#F5F5F0",
  },
};

/**
 * Los del tema A (spec §4.13): blancos, con borde y sombra `e2`, en 14, con el
 * icono del tono y el aspa de 44 px en todos. Con estilos en línea (como los del
 * tema actual) y clases con `!`: los de sonner van fuera de capas y ganarían. Los
 * tokens llegan del contenedor `data-ui="a"`.
 */
const A_TOAST_OPTIONS: ToasterProps["toastOptions"] = {
  closeButtonAriaLabel: CLOSE_LABEL,
  style: {
    background: "var(--surface)",
    border:     "1px solid var(--border)",
    color:      "var(--foreground)",
    boxShadow:  "var(--elev-2)",
    fontFamily: "var(--font-ui)",
    fontSize:   "14px",
  },
  classNames: {
    toast:       "!pr-12",
    closeButton: CLOSE_BUTTON_44_CLASS,
    success:     "[&_[data-icon]]:!text-success",
    info:        "[&_[data-icon]]:!text-info",
    warning:     "[&_[data-icon]]:!text-warning",
    error:       "[&_[data-icon]]:!text-danger",
  },
};

/** En A, 8 s por defecto (los errores, 10: lib/toast.ts). */
const A_TOAST_DURATION_MS = 8_000;
/** En A, arriba a la derecha, debajo de la barra superior (60 px + 12): no tapa los pies con los cobros. */
const A_TOAST_OFFSET = { top: 72 };
/** En el móvil (≤600 px), arriba y centrado, debajo de la barra de 56 px (+ 8): sonner trae 16 y la tapaba. */
const A_TOAST_MOBILE_OFFSET = { top: 64 };

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } }),
  );
  // En el móvil sonner ocupa todo el ancho de abajo y tapaba los botones de
  // los formularios (los del asistente, al fallar «Crear»): ahí, arriba. El
  // ancho es el que usa sonner para su vista de móvil
  const isMobile = useMediaQuery("(max-width: 600px)");
  // Con una pantalla del diseño nuevo montada, los avisos y la barra de
  // navegación toman su tema. Sin caja propia (contents): no ocupa sitio
  const inA = useUiScope() === "a";

  return (
    <QueryClientProvider client={queryClient}>
      <SearchProvider>
        {/* El armazón A pinta su propia búsqueda: solo una montada, y Ctrl K abre una */}
        {!inA && <SearchModal />}
        {children}
      </SearchProvider>
      <div className="contents" data-ui={inA ? "a" : undefined}>
        <NavProgress />
        {inA ? (
          <Toaster
            theme="light"
            position={isMobile ? "top-center" : "top-right"}
            offset={A_TOAST_OFFSET}
            mobileOffset={A_TOAST_MOBILE_OFFSET}
            duration={A_TOAST_DURATION_MS}
            closeButton
            toastOptions={A_TOAST_OPTIONS}
          />
        ) : (
          <Toaster
            theme="dark"
            position={isMobile ? "top-center" : "bottom-right"}
            toastOptions={CURRENT_TOAST_OPTIONS}
          />
        )}
      </div>
    </QueryClientProvider>
  );
}
