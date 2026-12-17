/**
 * El marco de las páginas de acceso en A (R5 E3a, decisión D6): `data-ui="a"`,
 * fondo y tarjeta de A, sin el armazón del panel. Mientras está montado, el
 * ámbito A (Toaster y barra de navegación de `Providers`) lo toma; al
 * desmontarse, vuelve el tema actual.
 */
import { describe, it, expect } from "vitest";
import { useState } from "react";
import { render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AuthFrame, AuthHeading, PasswordInput } from "@/components/shell/auth-frame";
import { useUiScope } from "@/lib/ui-scope";

describe("AuthFrame", () => {
  it("pinta el marco con el tema A y la tarjeta de A, sin menú ni barra superior", () => {
    const { container } = render(
      <AuthFrame>
        <p>Contenido</p>
      </AuthFrame>,
    );
    const frame = container.querySelector('[data-slot="auth-frame"]');
    expect(frame).toHaveAttribute("data-ui", "a");
    expect(frame).toHaveClass("bg-background");
    expect(frame?.querySelector('[data-slot="card"]')).toHaveTextContent("Contenido");
    expect(screen.getByRole("main")).toBeInTheDocument();
    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    // Sin el dorado del tema actual
    expect(container.innerHTML).not.toMatch(/D4AF37|gold/i);
  });

  it("mientras está montado, el Toaster y la barra de navegación van en A; al desmontarse, vuelven", () => {
    const scope = renderHook(() => useUiScope());
    expect(scope.result.current).toBe("current");
    const { unmount } = render(<AuthFrame>x</AuthFrame>);
    expect(scope.result.current).toBe("a");
    unmount();
    expect(scope.result.current).toBe("current");
  });

  it("con lateral, cuenta para qué sirve el panel (desde 1024 px) y la marca de encima de la tarjeta se oculta en ese ancho", () => {
    const { container } = render(
      <AuthFrame aside={{ heading: "Panel de administración", items: ["Caja y cobros", "Torneos"] }}>x</AuthFrame>,
    );
    const aside = container.querySelector("aside")!;
    expect(aside).toHaveClass("hidden", "lg:flex");
    expect(aside).toHaveTextContent("Panel de administración");
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Caja y cobros", "Torneos"]);
    // La de la tarjeta (la primera «AMT» tras el lateral) solo se ve por debajo de 1024 px
    const brands = screen.getAllByText("AMT");
    expect(brands).toHaveLength(2);
    expect(brands[1].parentElement).toHaveClass("lg:hidden");
  });

  it("sin lateral, la marca va siempre sobre la tarjeta", () => {
    render(<AuthFrame>x</AuthFrame>);
    const brands = screen.getAllByText("AMT");
    expect(brands).toHaveLength(1);
    expect(brands[0].parentElement).not.toHaveClass("lg:hidden");
  });

  it("la lista de clubes usa el marco ancho", () => {
    const { container } = render(<AuthFrame width="wide">x</AuthFrame>);
    expect(container.querySelector("main > div")).toHaveClass("max-w-[480px]");
  });
});

describe("AuthHeading", () => {
  it("es el h1 de la página, con su explicación debajo si la hay", () => {
    render(<AuthHeading title="Activa tu cuenta">Elige una contraseña.</AuthHeading>);
    expect(screen.getByRole("heading", { level: 1, name: "Activa tu cuenta" })).toBeInTheDocument();
    expect(screen.getByText("Elige una contraseña.")).toBeInTheDocument();
  });

  it("sin explicación, no deja un párrafo vacío", () => {
    const { container } = render(<AuthHeading title="Enlace no válido" />);
    expect(container.querySelector("p")).toBeNull();
  });
});

describe("PasswordInput", () => {
  function Harness() {
    const [shown, setShown] = useState(false);
    return (
      <>
        <label htmlFor="pw">Contraseña</label>
        <PasswordInput id="pw" shown={shown} onToggle={() => setShown(!shown)} />
      </>
    );
  }

  it("«Mostrar contraseña» enseña el texto y pasa a «Ocultar contraseña»", async () => {
    render(<Harness />);
    const input = screen.getByLabelText("Contraseña");
    expect(input).toHaveAttribute("type", "password");

    await userEvent.click(screen.getByRole("button", { name: "Mostrar contraseña" }));
    expect(input).toHaveAttribute("type", "text");

    await userEvent.click(screen.getByRole("button", { name: "Ocultar contraseña" }));
    expect(input).toHaveAttribute("type", "password");
  });

  it("el botón no envía el formulario", () => {
    render(<Harness />);
    expect(screen.getByRole("button", { name: "Mostrar contraseña" })).toHaveAttribute("type", "button");
  });
});
