/**
 * Etiqueta de persona (spec §4.10, R2a E2 pieza 7), con lo que traen una
 * reserva y una parte: el nombre, «Sin app» si es un cliente del club sin
 * cuenta, y el teléfono debajo si se pide y lo hay. Desde R2b E1, también «De
 * baja», «Menor» y «Socio», que `show` elige, y `personLabel` en texto plano.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { PersonName, PersonTags, personLabel } from "@/components/ui/person-name";

const slot = (container: HTMLElement) => container.querySelector('[data-slot="person-name"]')!;

describe("PersonName", () => {
  it("el nombre en 14/600", () => {
    render(<PersonName person={{ name: "Beatriz Cañas Ortega" }} />);
    expect(screen.getByText("Beatriz Cañas Ortega").className.split(" ")).toEqual(
      expect.arrayContaining(["text-sm", "font-semibold"]),
    );
  });

  it("un cliente sin cuenta en la app lleva «Sin app», un chip neutro y sin icono", () => {
    const { container } = render(<PersonName person={{ name: "Sergio Mora", hasApp: false }} />);
    const chip = container.querySelector('[data-slot="status-chip"]')!;
    expect(chip).toHaveTextContent("Sin app");
    expect(chip).toHaveAttribute("data-tone", "neutral");
    expect(chip.querySelector("svg")).toBeNull();
    expect(slot(container)).toHaveTextContent("Sergio MoraSin app");
  });

  it("con cuenta, o sin saberlo, no dice nada", () => {
    const { rerender } = render(<PersonName person={{ name: "Pedro García", hasApp: true }} />);
    expect(screen.queryByText("Sin app")).not.toBeInTheDocument();
    rerender(<PersonName person={{ name: "Pedro García" }} />);
    expect(screen.queryByText("Sin app")).not.toBeInTheDocument();
  });

  it("con secondary=\"phone\", el teléfono debajo, en grupos de 3", () => {
    render(<PersonName person={{ name: "Sergio Mora", phone: "612345678" }} secondary="phone" />);
    const phone = screen.getByText("612 345 678");
    expect(phone.className.split(" ")).toEqual(expect.arrayContaining(["text-xs", "text-muted-foreground"]));
  });

  it("con secondary=\"contact\": el teléfono y, sin teléfono, el email; con \"phone\", el email no se pinta", () => {
    const { rerender } = render(
      <PersonName person={{ name: "Ana López", phone: "612345678", email: "ana@club.es" }} secondary="contact" />,
    );
    expect(screen.getByText("612 345 678")).toBeInTheDocument();
    expect(screen.queryByText("ana@club.es")).not.toBeInTheDocument();

    rerender(<PersonName person={{ name: "Ana López", phone: null, email: "ana@club.es" }} secondary="contact" />);
    const email = screen.getByText("ana@club.es");
    expect(email.className.split(" ")).toEqual(expect.arrayContaining(["text-xs", "text-muted-foreground"]));

    rerender(<PersonName person={{ name: "Ana López", phone: null, email: "ana@club.es" }} secondary="phone" />);
    expect(screen.queryByText("ana@club.es")).not.toBeInTheDocument();
  });

  it("con secondary=\"contact\" y ni teléfono ni email (o email en blanco), no hay segunda línea", () => {
    const { container, rerender } = render(<PersonName person={{ name: "Ana López", phone: null, email: null }} secondary="contact" />);
    expect(slot(container).children).toHaveLength(1);
    rerender(<PersonName person={{ name: "Ana López", phone: " ", email: "  " }} secondary="contact" />);
    expect(slot(container).children).toHaveLength(1);
  });

  it("sin pedirlo, o sin teléfono, no hay segunda línea", () => {
    const { container, rerender } = render(<PersonName person={{ name: "Sergio Mora", phone: "612345678" }} />);
    expect(screen.queryByText("612 345 678")).not.toBeInTheDocument();
    rerender(<PersonName person={{ name: "Sergio Mora", phone: null }} secondary="phone" />);
    expect(slot(container).children).toHaveLength(1);
  });
});

const chips = (container: HTMLElement) =>
  [...container.querySelectorAll('[data-slot="status-chip"]')].map((c) => ({
    text: c.textContent,
    tone: c.getAttribute("data-tone"),
    icon: c.querySelector("svg") !== null,
  }));

describe("PersonName · De baja, Menor y Socio (R2b E1)", () => {
  it("«De baja»: chip neutro con el icono de persona tachada", () => {
    const { container } = render(<PersonName person={{ name: "Rodri", inactive: true }} />);
    expect(chips(container)).toEqual([{ text: "De baja", tone: "neutral", icon: true }]);
  });

  it("«Menor»: chip info y sin icono", () => {
    const { container } = render(<PersonName person={{ name: "Lucía Pérez", minor: true }} />);
    expect(chips(container)).toEqual([{ text: "Menor", tone: "info", icon: false }]);
  });

  it("«Menor de 14»: el menor de 14 sin el consentimiento del tutor lo dice en el chip, con el mismo tono y sin icono", () => {
    const { container } = render(<PersonName person={{ name: "Lucía Pérez", minor: true, guardianConsentMissing: true }} />);
    expect(chips(container)).toEqual([{ text: "Menor de 14", tone: "info", icon: false }]);
  });

  it("de 14 a 17, o de menos de 14 con el consentimiento apuntado, sigue diciendo «Menor»", () => {
    const { container } = render(<PersonName person={{ name: "Lucía Pérez", minor: true, guardianConsentMissing: false }} />);
    expect(chips(container)).toEqual([{ text: "Menor", tone: "info", icon: false }]);
  });

  it("sin ser menor, el consentimiento no pinta nada", () => {
    const { container } = render(<PersonName person={{ name: "Lucía Pérez", guardianConsentMissing: true }} />);
    expect(chips(container)).toEqual([]);
  });

  it("«Socio»: chip primary y sin icono", () => {
    const { container } = render(<PersonName person={{ name: "Pedro García", member: true }} />);
    expect(chips(container)).toEqual([{ text: "Socio", tone: "primary", icon: false }]);
  });

  it("con todas, en el orden de la spec: De baja, Sin app, Menor, Socio", () => {
    const { container } = render(
      <PersonName person={{ name: "Ana", inactive: true, hasApp: false, minor: true, member: true }} />,
    );
    expect(chips(container).map((c) => c.text)).toEqual(["De baja", "Sin app", "Menor", "Socio"]);
  });

  it("false o sin el dato no pinta nada", () => {
    const { container } = render(
      <PersonName person={{ name: "Ana", inactive: false, hasApp: true, minor: false, member: false }} />,
    );
    expect(chips(container)).toEqual([]);
  });

  it("show elige qué etiquetas se pintan", () => {
    const { container } = render(
      <PersonName person={{ name: "Ana", inactive: true, hasApp: false, minor: true, member: true }} show={["inactive", "minor"]} />,
    );
    expect(chips(container).map((c) => c.text)).toEqual(["De baja", "Menor"]);
  });

  it("show vacío: solo el nombre", () => {
    const { container } = render(<PersonName person={{ name: "Ana", inactive: true, member: true }} show={[]} />);
    expect(chips(container)).toEqual([]);
    expect(screen.getByText("Ana")).toBeInTheDocument();
  });

  it("el teléfono sigue debajo, con las etiquetas", () => {
    const { container } = render(
      <PersonName person={{ name: "Rodri", phone: "612345678", inactive: true }} secondary="phone" />,
    );
    expect(slot(container)).toHaveTextContent("RodriDe baja612 345 678");
  });
});

describe("PersonTags · solo las etiquetas (R2b E8, la cabecera de la ficha del cliente)", () => {
  it("pinta las mismas etiquetas que PersonName, en el mismo orden y con el mismo aspecto, sin el nombre", () => {
    const person = { name: "Ana", inactive: true, hasApp: false, minor: true, member: true };
    const tags = render(<PersonTags person={person} />);
    expect(tags.container).not.toHaveTextContent("Ana");
    const fromTags = chips(tags.container);
    expect(fromTags.map((c) => c.text)).toEqual(["De baja", "Sin app", "Menor", "Socio"]);
    const name = render(<PersonName person={person} />);
    expect(chips(name.container)).toEqual(fromTags);
  });

  it("show elige cuáles, y sin nada que aplicar no pinta nada", () => {
    const { container, rerender } = render(<PersonTags person={{ inactive: true, member: true }} show={["member"]} />);
    expect(chips(container).map((c) => c.text)).toEqual(["Socio"]);
    rerender(<PersonTags person={{ hasApp: true }} />);
    expect(chips(container)).toEqual([]);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("personLabel", () => {
  it("el nombre solo, si no hay nada que decir", () => {
    expect(personLabel({ name: "Rodri" })).toBe("Rodri");
  });

  it("«Rodri (de baja)»", () => {
    expect(personLabel({ name: "Rodri", inactive: true })).toBe("Rodri (de baja)");
  });

  it("«menor», y las dos juntas en un solo paréntesis", () => {
    expect(personLabel({ name: "Lucía", minor: true })).toBe("Lucía (menor)");
    expect(personLabel({ name: "Lucía", inactive: true, minor: true })).toBe("Lucía (de baja, menor)");
  });

  it("«menor de 14» si falta el consentimiento del tutor, igual que el chip", () => {
    expect(personLabel({ name: "Lucía", minor: true, guardianConsentMissing: true })).toBe("Lucía (menor de 14)");
    expect(personLabel({ name: "Lucía", minor: true, guardianConsentMissing: false })).toBe("Lucía (menor)");
  });

  it("«sin app» solo si se pide (los selectores), y «socio» nunca", () => {
    const sergio = { name: "Sergio Mora", hasApp: false, member: true };
    expect(personLabel(sergio)).toBe("Sergio Mora");
    expect(personLabel(sergio, ["hasApp"])).toBe("Sergio Mora (sin app)");
    expect(personLabel(sergio, ["inactive", "hasApp", "minor", "member"])).toBe("Sergio Mora (sin app)");
  });

  it("con cuenta o sin el dato, no es «sin app»", () => {
    expect(personLabel({ name: "Pedro", hasApp: true }, ["hasApp"])).toBe("Pedro");
    expect(personLabel({ name: "Pedro" }, ["hasApp"])).toBe("Pedro");
  });
});
