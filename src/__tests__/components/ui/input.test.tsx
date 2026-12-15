/**
 * Campo y buscador (spec §4.2): el campo usa la letra y el alto de los tokens y
 * deja el error a `aria-invalid`; el buscador tiene etiqueta (oculta a la vista),
 * lupa y «Borrar búsqueda», que vacía y devuelve el foco al campo. El teléfono
 * lleva el teclado y el autocompletado de teléfono y no formatea; el texto de
 * varias líneas cuenta los caracteres contra su `maxLength` (R2b E1).
 */
import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useForm } from "react-hook-form";
import { Field } from "@/components/ui/field";
import { Input, MoneyInput, PhoneInput, SearchInput, Textarea } from "@/components/ui/input";

describe("Input", () => {
  it("es un campo normal con su etiqueta y los tokens de alto y letra", () => {
    render(
      <label>
        Teléfono
        <Input type="tel" inputMode="tel" autoComplete="tel" />
      </label>,
    );
    const input = screen.getByRole("textbox", { name: "Teléfono" });
    expect(input).toHaveAttribute("autocomplete", "tel");
    expect(input).toHaveClass("h-(--control-h)", "text-(length:--field-font)", "border-control");
  });

  it("el error se marca con aria-invalid y pinta el borde de peligro", () => {
    render(<Input aria-label="Teléfono" aria-invalid="true" />);
    const input = screen.getByRole("textbox", { name: "Teléfono" });
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveClass("aria-invalid:border-danger");
  });

  it("reenvía la ref (react-hook-form)", () => {
    const ref = { current: null as HTMLInputElement | null };
    render(<Input aria-label="Nombre" ref={ref} />);
    expect(ref.current).toBe(screen.getByRole("textbox", { name: "Nombre" }));
  });
});

function Search({ onValueChange }: { onValueChange?: (value: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <SearchInput
      label="Buscar clientes"
      placeholder="Nombre, teléfono o email"
      value={value}
      onValueChange={(next) => {
        onValueChange?.(next);
        setValue(next);
      }}
    />
  );
}

describe("SearchInput", () => {
  it("es un buscador con nombre aunque la etiqueta no se vea", () => {
    render(<Search />);
    const input = screen.getByRole("searchbox", { name: "Buscar clientes" });
    expect(input).toHaveAttribute("inputmode", "search");
    expect(screen.getByText("Buscar clientes")).toHaveClass("sr-only");
  });

  it("escribir avisa con el valor y aparece «Borrar búsqueda»", async () => {
    const onValueChange = vi.fn();
    render(<Search onValueChange={onValueChange} />);
    expect(screen.queryByRole("button", { name: "Borrar búsqueda" })).not.toBeInTheDocument();
    await userEvent.type(screen.getByRole("searchbox", { name: "Buscar clientes" }), "Car");
    expect(onValueChange).toHaveBeenLastCalledWith("Car");
    expect(screen.getByRole("button", { name: "Borrar búsqueda" })).toBeInTheDocument();
  });

  it("«Borrar búsqueda» vacía el campo, desaparece y devuelve el foco al campo", async () => {
    render(<Search />);
    const input = screen.getByRole("searchbox", { name: "Buscar clientes" });
    await userEvent.type(input, "Carlos");
    await userEvent.click(screen.getByRole("button", { name: "Borrar búsqueda" }));
    expect(input).toHaveValue("");
    expect(input).toHaveFocus();
    expect(screen.queryByRole("button", { name: "Borrar búsqueda" })).not.toBeInTheDocument();
  });
});

function Money({ onValueChange }: { onValueChange?: (text: string, cents: number | null) => void }) {
  const [value, setValue] = useState("20,00");
  return (
    <label>
      Importe cobrado
      <MoneyInput
        value={value}
        onValueChange={(text, cents) => {
          onValueChange?.(text, cents);
          setValue(text);
        }}
      />
    </label>
  );
}

describe("MoneyInput", () => {
  it("teclado decimal, el «€» a la vista y fuera del nombre", () => {
    render(<Money />);
    const input = screen.getByRole("textbox", { name: "Importe cobrado" });
    expect(input).toHaveAttribute("inputmode", "decimal");
    expect(input).toHaveValue("20,00");
    expect(screen.getByText("€")).toHaveAttribute("aria-hidden");
  });

  it("da el texto y los céntimos; si no es un importe, null", async () => {
    const onValueChange = vi.fn();
    render(<Money onValueChange={onValueChange} />);
    const input = screen.getByRole("textbox", { name: "Importe cobrado" });
    await userEvent.clear(input);
    await userEvent.type(input, "12,5");
    expect(onValueChange).toHaveBeenLastCalledWith("12,5", 1250);
    await userEvent.type(input, "0");
    expect(onValueChange).toHaveBeenLastCalledWith("12,50", 1250);
    await userEvent.type(input, "x");
    expect(onValueChange).toHaveBeenLastCalledWith("12,50x", null);
  });
});

describe("PhoneInput", () => {
  it("es un campo de teléfono: type tel, teclado y autocompletado de teléfono", () => {
    render(<PhoneInput aria-label="Teléfono" />);
    const input = screen.getByRole("textbox", { name: "Teléfono" });
    expect(input).toHaveAttribute("type", "tel");
    expect(input).toHaveAttribute("inputmode", "tel");
    expect(input).toHaveAttribute("autocomplete", "tel");
    expect(input).toHaveClass("h-(--control-h)", "text-(length:--field-font)", "border-control");
  });

  it("no formatea: se queda con lo que se escribe", async () => {
    const onChange = vi.fn();
    render(<PhoneInput aria-label="Teléfono" onChange={onChange} />);
    const input = screen.getByRole("textbox", { name: "Teléfono" });
    await userEvent.type(input, "+34 612-345 678");
    expect(input).toHaveValue("+34 612-345 678");
    expect(onChange).toHaveBeenCalledTimes("+34 612-345 678".length);
  });

  it("el autocompletado se puede apagar (apuntar el teléfono de otra persona)", () => {
    render(<PhoneInput aria-label="Teléfono" autoComplete="off" />);
    expect(screen.getByRole("textbox", { name: "Teléfono" })).toHaveAttribute("autocomplete", "off");
  });

  it("dentro de un Field toma su etiqueta, su ayuda y su error", () => {
    render(
      <Field label="Teléfono" hint="Para avisarle de cambios" error="Pon al menos 9 cifras">
        <PhoneInput />
      </Field>,
    );
    const input = screen.getByRole("textbox", { name: "Teléfono" });
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("Para avisarle de cambios Pon al menos 9 cifras");
  });

  it("reenvía la ref y los eventos (react-hook-form)", async () => {
    function Form({ onValid }: { onValid: (phone: string) => void }) {
      const { register, handleSubmit } = useForm<{ phone: string }>({ defaultValues: { phone: "600123456" } });
      return (
        <form onSubmit={handleSubmit((v) => onValid(v.phone))}>
          <PhoneInput aria-label="Teléfono" {...register("phone")} />
          <button>Enviar</button>
        </form>
      );
    }
    const onValid = vi.fn();
    render(<Form onValid={onValid} />);
    expect(screen.getByRole("textbox", { name: "Teléfono" })).toHaveValue("600123456");
    await userEvent.type(screen.getByRole("textbox", { name: "Teléfono" }), "7");
    await userEvent.click(screen.getByRole("button", { name: "Enviar" }));
    expect(onValid).toHaveBeenCalledWith("6001234567");
  });
});

describe("Textarea", () => {
  it("es un campo de varias líneas con los tokens del campo y alto libre", () => {
    render(<Textarea aria-label="Nota" />);
    const area = screen.getByRole("textbox", { name: "Nota" });
    expect(area.tagName).toBe("TEXTAREA");
    expect(area).toHaveAttribute("rows", "3");
    expect(area).toHaveClass("border-control", "text-(length:--field-font)", "h-auto");
    expect(area).not.toHaveClass("h-(--control-h)");
  });

  it("sin maxLength no hay contador", () => {
    render(<Textarea aria-label="Nota" defaultValue="Hola" />);
    expect(screen.queryByText(/\/\d+$/)).not.toBeInTheDocument();
  });

  it("con maxLength, el contador «120/500» y el límite del navegador", () => {
    render(<Textarea aria-label="Nota" maxLength={500} value={"a".repeat(120)} onChange={() => {}} />);
    expect(screen.getByText("120/500")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Nota" })).toHaveAttribute("maxlength", "500");
  });

  it("el contador describe al campo, no forma parte de su nombre", () => {
    render(<Textarea aria-label="Nota" maxLength={500} value="Hola" onChange={() => {}} />);
    expect(screen.getByRole("textbox", { name: "Nota" })).toHaveAccessibleDescription("4/500");
  });

  it("cuenta como el back: un emoji es un carácter", () => {
    render(<Textarea aria-label="Nota" maxLength={50} value="Pádel 🎾" onChange={() => {}} />);
    expect(screen.getByText("7/50")).toBeInTheDocument();
  });

  it("controlado: el contador sigue al valor", async () => {
    function Controlled() {
      const [value, setValue] = useState("");
      return <Textarea aria-label="Nota" maxLength={20} value={value} onChange={(e) => setValue(e.target.value)} />;
    }
    render(<Controlled />);
    expect(screen.getByText("0/20")).toBeInTheDocument();
    await userEvent.type(screen.getByRole("textbox", { name: "Nota" }), "Sin cambio");
    expect(screen.getByText("10/20")).toBeInTheDocument();
  });

  it("no controlado: arranca con el defaultValue y sigue lo que se escribe", async () => {
    const onChange = vi.fn();
    render(<Textarea aria-label="Nota" maxLength={20} defaultValue="Hola" onChange={onChange} />);
    expect(screen.getByText("4/20")).toBeInTheDocument();
    await userEvent.type(screen.getByRole("textbox", { name: "Nota" }), " Ana");
    expect(screen.getByText("8/20")).toBeInTheDocument();
    expect(onChange).toHaveBeenCalledTimes(4);
  });

  it("escribe en el límite y no más", async () => {
    render(<Textarea aria-label="Nota" maxLength={5} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Nota" }), "123456789");
    expect(screen.getByRole("textbox", { name: "Nota" })).toHaveValue("12345");
    expect(screen.getByText("5/5")).toBeInTheDocument();
  });

  it("dentro de un Field: etiqueta, ayuda, error y contador describen el campo", () => {
    render(
      <Field label="Nota" hint="Solo la ve el club" error="Es demasiado larga">
        <Textarea maxLength={500} value="Hola" onChange={() => {}} />
      </Field>,
    );
    const area = screen.getByRole("textbox", { name: "Nota" });
    expect(area).toHaveAttribute("aria-invalid", "true");
    expect(area).toHaveAccessibleDescription("4/500 Solo la ve el club Es demasiado larga");
  });

  it("react-hook-form: la ref, los eventos y el contador desde el valor por defecto", async () => {
    function Form({ onValid }: { onValid: (note: string) => void }) {
      const { register, handleSubmit } = useForm<{ note: string }>({ defaultValues: { note: "Llega tarde" } });
      return (
        <form onSubmit={handleSubmit((v) => onValid(v.note))}>
          <Textarea aria-label="Nota" maxLength={100} {...register("note")} />
          <button>Enviar</button>
        </form>
      );
    }
    const onValid = vi.fn();
    render(<Form onValid={onValid} />);
    expect(screen.getByRole("textbox", { name: "Nota" })).toHaveValue("Llega tarde");
    expect(screen.getByText("11/100")).toBeInTheDocument();
    await userEvent.type(screen.getByRole("textbox", { name: "Nota" }), "!");
    expect(screen.getByText("12/100")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Enviar" }));
    expect(onValid).toHaveBeenCalledWith("Llega tarde!");
  });
});
