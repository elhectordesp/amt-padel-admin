import { notFound } from "next/navigation";
import { UiCatalog } from "./ui-catalog";

export const metadata = {
  title: "Catálogo de componentes · AMT Pádel",
  robots: { index: false, follow: false },
};

/**
 * Catálogo de las piezas de R1 (spec §4.0): cada una con sus variantes y estados,
 * para las capturas y las pruebas de §7. Solo enseña lo construido y no existe
 * en producción.
 */
export default function CatalogoUiPage() {
  if (process.env.VERCEL_ENV === "production") notFound();
  return <UiCatalog />;
}
