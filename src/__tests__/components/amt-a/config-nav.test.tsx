/**
 * La navegación de sección de Configuración (R5 E2, T4): son enlaces a `?tab=`,
 * la activa lleva `aria-current="page"` y una sección que no existe cae en la primera.
 */
import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { CONFIG_SECTIONS, ConfigNav, configSectionOf } from "@/components/admin/amt-a/config-nav";

describe("configSectionOf", () => {
  it("devuelve la sección pedida", () => {
    for (const section of CONFIG_SECTIONS) expect(configSectionOf(section.id)).toBe(section.id);
  });

  it("sin ?tab=, o con uno que no existe, cae en General", () => {
    expect(configSectionOf(null)).toBe("general");
    expect(configSectionOf(undefined)).toBe("general");
    expect(configSectionOf("")).toBe("general");
    expect(configSectionOf("no-existe")).toBe("general");
  });
});

describe("ConfigNav", () => {
  it("enlaza cada sección a su ?tab= y marca solo la activa", () => {
    render(<ConfigNav active="spa" />);
    const nav = screen.getByRole("navigation", { name: "Secciones de Configuración" });
    const links = within(nav).getAllByRole("link");

    expect(links.map((l) => l.textContent)).toEqual(CONFIG_SECTIONS.map((s) => s.label));
    expect(links.map((l) => l.getAttribute("href"))).toEqual(CONFIG_SECTIONS.map((s) => `/configuracion?tab=${s.id}`));
    expect(links.filter((l) => l.getAttribute("aria-current") === "page").map((l) => l.textContent)).toEqual(["SPA"]);
  });

  it("no son pestañas: sin role=tab", () => {
    render(<ConfigNav active="general" />);
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
  });
});
