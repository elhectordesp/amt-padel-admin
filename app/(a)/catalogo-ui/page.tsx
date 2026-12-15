import { notFound } from "next/navigation";
import { UiCatalog } from "./ui-catalog";
import { UiCatalogR2b } from "./ui-catalog-r2b";

export const metadata = {
  title: "Catálogo de componentes · AMT Pádel",
  robots: { index: false, follow: false },
};

/**
 * Catálogo de las piezas de R1, R2a y R2b (spec §4.0): cada una con sus variantes
 * y estados, para las capturas y las pruebas de §7. Solo enseña lo construido y
 * no existe en producción. Las de R2b (`UiCatalogR2b`) van tras las demás, y su
 * pie de acciones, como último elemento de la página, para verlo pegado abajo.
 */
export default function CatalogoUiPage() {
  if (process.env.VERCEL_ENV === "production") notFound();
  return (
    <>
      <UiCatalog />
      <UiCatalogR2b />
    </>
  );
}
