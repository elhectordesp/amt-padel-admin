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
    files: ["app/(a)/**", "components/shell/**", "components/ui/**"],
    rules: {
      "no-restricted-imports": ["error", {
        paths: [{
          name: "next/navigation",
          importNames: ["usePathname"],
          message: "En el tema A usa useAppPathname (@/lib/use-app-pathname): con la reescritura a /ui-a, usePathname da distinto en el servidor y en el navegador.",
        }],
      }],
    },
  },
]);

export default eslintConfig;
