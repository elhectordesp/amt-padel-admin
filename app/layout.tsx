import type { Metadata, Viewport } from "next";
import { Inter, Playfair_Display, Geist } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/providers";

const inter = Inter({
  subsets:  ["latin"],
  variable: "--font-inter",
});

const playfair = Playfair_Display({
  subsets:  ["latin"],
  variable: "--font-playfair",
  weight:   ["400", "700"],
});

// La letra del diseño nuevo (tema A). Sin precarga: así las páginas públicas no
// la descargan. El navegador solo baja una fuente cuando algo la usa, y eso solo
// ocurre dentro de [data-ui="a"]. Va en la raíz porque el <Toaster> de Providers,
// fuera del layout del panel, también necesita la variable.
const geist = Geist({
  subsets:  ["latin"],
  variable: "--font-geist",
  preload:  false,
});

// La URL pública del panel: base de las URL relativas de las imágenes Open Graph y
// Twitter (`opengraph-image`); sin ella Next las completa con localhost y avisa en el build
const SITE_URL = process.env.NEXT_PUBLIC_BASE_URL || "https://admin.amtpadel.com";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title:       "AMT Admin",
  description: "Panel de administración AMT Pádel Tournaments",
  manifest:    "/manifest.json",
  appleWebApp: {
    capable:        true,
    // «default»: la barra de estado de iOS (texto oscuro sobre fondo claro) se lee
    // sobre el fondo de A; con «black-translucent» el texto es blanco y no se lee
    statusBarStyle: "default",
    title:          "AMT Admin",
  },
  icons: {
    apple: "/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  // El fondo de A (`--a-gray-50` en globals.css): la barra del navegador y de la app instalada
  themeColor:   "#F4F5F7",
  viewportFit:  "cover",
  // Se queda mientras haya campos hechos a mano que no lleven `--field-font`: con 14 px,
  // Safari amplía la página al enfocarlos (R5 E3a: 157 al comprobarlo; se borra cuando den 0)
  maximumScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${inter.variable} ${playfair.variable} ${geist.variable} h-full`}>
      <body className="min-h-full antialiased" suppressHydrationWarning>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
