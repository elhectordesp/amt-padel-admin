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

export const metadata: Metadata = {
  title:       "AMT Admin",
  description: "Panel de administración AMT Pádel Tournaments",
  manifest:    "/manifest.json",
  appleWebApp: {
    capable:        true,
    statusBarStyle: "black-translucent",
    title:          "AMT Admin",
  },
  icons: {
    apple: "/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor:   "#F5C842",
  viewportFit:  "cover",
  maximumScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`dark ${inter.variable} ${playfair.variable} ${geist.variable} h-full`}>
      <body className="min-h-full antialiased" suppressHydrationWarning>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
