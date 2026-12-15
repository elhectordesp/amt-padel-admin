import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "coverage/**",
  ]),
  {
    rules: {
      // Too many false positives for valid synchronization patterns (init from server state, etc.)
      "react-hooks/set-state-in-effect": "warn",
      // Downgraded while TypeScript types are progressively improved
      "@typescript-eslint/no-explicit-any": "warn",
      // Downgraded while unused variables are cleaned up incrementally
      "@typescript-eslint/no-unused-vars": "warn",
      // React Compiler: warn while existing manual memoization is incrementally updated
      "react-hooks/preserve-manual-memoization": "warn",
    },
  },
  {
    // Tema A (rediseño): con la reescritura del middleware a /ui-a/…,
    // usePathname da en el servidor la ruta de destino y en el navegador la
    // URL visible, y la hidratación falla. Ahí va useAppPathname.
    files: [
      "app/(a)/**", "components/shell/**", "components/ui/**", "components/admin/payment/**", "components/admin/reservas-a/**",
      "components/admin/sale/**", "components/admin/caja-a/**", "components/admin/clientes-a/**", "components/admin/mensajes-a/**",
      "components/admin/person-picker.tsx",
      // R3, R4 y R5: sus carpetas de A, puestas de una vez para que ninguna entrega toque este fichero
      "components/admin/inscripciones-a/**", "components/admin/torneo-a/**", "components/admin/rueda-a/**",
      "components/admin/escuela-a/**", "components/admin/mi-club-a/**", "components/admin/cuentas-a/**", "components/admin/amt-a/**",
    ],
    rules: {
      "no-restricted-imports": ["error", {
        paths: [{
          name: "next/navigation",
          importNames: ["usePathname"],
          message: "En el tema A usa useAppPathname (@/lib/use-app-pathname): con la reescritura a /ui-a, usePathname da distinto en el servidor y en el navegador.",
        }],
      }],
      // Letra de 12 px como mínimo (spec R1 §2.3 y §7-4): nada de text-[9px],
      // text-[11px] ni text-[0.7rem]
      "no-restricted-syntax": ["error", ...[
        "Literal[value=/text-\\[(\\d|1[01])(\\.\\d+)?px\\]/]",
        "TemplateElement[value.raw=/text-\\[(\\d|1[01])(\\.\\d+)?px\\]/]",
        "Literal[value=/text-\\[0?\\.([0-6]\\d*|7([0-4]\\d*)?)r?em\\]/]",
        "TemplateElement[value.raw=/text-\\[0?\\.([0-6]\\d*|7([0-4]\\d*)?)r?em\\]/]",
      ].map((selector) => ({
        selector,
        message: "Letra por debajo de 12 px: en el tema A el mínimo es text-xs (12 px).",
      }))],
    },
  },
]);

export default eslintConfig;
