/**
 * Selector de persona (R2b E1p, spec §4.17): la búsqueda desde 2 letras y
 * tras 250 ms, los grupos solo con dos tipos, el resultado que no se puede
 * elegir con su motivo, las filas de alta y de «sin ficha», el teclado (Escape
 * cierra la lista y no la ventana), los anuncios, la ficha con «Cambiar» y el
 * alta rápida con el aviso de duplicados.
 */
import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Modal } from "@/components/ui/modal";
import {
  PersonPicker,
  type PersonPickerProps,
  type PersonPickerValue,
  type PickerPerson,
  type QuickCreate,
} from "@/components/admin/person-picker";

const ANA: PickerPerson = { id: "c1", kind: "customer", name: "Ana López", phone: "600123456", hasApp: false };
const ANA2: PickerPerson = { id: "c2", kind: "customer", name: "Ana Lopez", phone: null, hasApp: true };
const ANDRES: PickerPerson = { id: "p1", kind: "player", name: "Andrés Gil", phone: "611222333", hasApp: true };

const roleCombobox = () => screen.getByRole("combobox");
const typeInto = (text: string) => userEvent.type(roleCombobox(), text);

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

type Props = Partial<PersonPickerProps<PickerPerson>>;

function Harness({ onChange, initial = null, ...props }: Props & { initial?: PersonPickerValue<PickerPerson> }) {
  const [value, setValue] = useState<PersonPickerValue<PickerPerson>>(initial);
  return (
    <PersonPicker
      label="Cliente"
      search={vi.fn().mockResolvedValue([])}
      quickCreate={false}
      {...props}
      value={value}
      onChange={(next) => {
        onChange?.(next);
        setValue(next);
      }}
    />
  );
}

const create = (over: Partial<QuickCreate<PickerPerson>> = {}): QuickCreate<PickerPerson> => ({
  fields: ["phone"],
  onCreate: vi.fn().mockResolvedValue({ id: "nuevo", kind: "customer", name: "Dani Ortiz", phone: "699111222", hasApp: false }),
  ...over,
});

describe("PersonPicker · búsqueda", () => {
  it("no busca con una sola letra y busca con 2 tras 250 ms, una sola vez", async () => {
    const search = vi.fn().mockResolvedValue([ANA]);
    render(<Harness search={search} />);
    await typeInto("a");
    await new Promise((r) => setTimeout(r, 350));
    expect(search).not.toHaveBeenCalled();
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

    await typeInto("n");
    expect(await screen.findByRole("option", { name: /Ana López/ })).toBeInTheDocument();
    expect(search).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledWith("an");
  });

  it("espera 250 ms sin teclear antes de buscar", async () => {
    let calledAt = 0;
    const search = vi.fn(async () => {
      calledAt = performance.now();
      return [ANA];
    });
    render(<Harness search={search} />);
    const typedAt = performance.now();
    fireEvent.change(roleCombobox(), { target: { value: "an" } });
    expect(search).not.toHaveBeenCalled();
    await waitFor(() => expect(search).toHaveBeenCalledTimes(1));
    expect(calledAt - typedAt).toBeGreaterThanOrEqual(240);
  });

  it("escribe sin pausa y solo busca lo último", async () => {
    const search = vi.fn().mockResolvedValue([ANA]);
    render(<Harness search={search} />);
    await typeInto("ana lo");
    await screen.findByRole("option", { name: /Ana López/ });
    expect(search).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledWith("ana lo");
  });

  it("cada fila lleva el nombre, el teléfono en grupos de 3 y «Sin app» si no tiene cuenta", async () => {
    render(<Harness search={vi.fn().mockResolvedValue([ANA])} />);
    await typeInto("an");
    const option = await screen.findByRole("option", { name: /Ana López/ });
    expect(within(option).getByText("600 123 456")).toBeInTheDocument();
    expect(within(option).getByText("Sin app")).toBeInTheDocument();
  });

  it("dos homónimos sin teléfono se distinguen por el email, y con teléfono se ve el teléfono, no el email", async () => {
    const lola = (id: string, email: string): PickerPerson => ({ id, kind: "customer", name: "Lola Pérez", phone: null, email, hasApp: true });
    const withPhone: PickerPerson = { ...ANA, email: "ana@club.es" };
    render(<Harness search={vi.fn().mockResolvedValue([lola("c8", "lola.perez@correo.es"), lola("c9", "lperez@otro.es"), withPhone])} />);
    await typeInto("lo");
    const options = await screen.findAllByRole("option");
    expect(within(options[0]).getByText("lola.perez@correo.es")).toBeInTheDocument();
    expect(within(options[1]).getByText("lperez@otro.es")).toBeInTheDocument();
    expect(within(options[2]).getByText("600 123 456")).toBeInTheDocument();
    expect(within(options[2]).queryByText("ana@club.es")).not.toBeInTheDocument();
  });

  it("la fila lleva «De baja», «Menor» y «Socio» según la persona", async () => {
    const marta: PickerPerson = {
      id: "c3", kind: "customer", name: "Marta Ruiz", phone: null, hasApp: true, inactive: true, minor: true, member: true,
    };
    render(<Harness search={vi.fn().mockResolvedValue([marta])} />);
    await typeInto("ma");
    const option = await screen.findByRole("option", { name: /Marta Ruiz/ });
    expect(within(option).getByText("De baja")).toBeInTheDocument();
    expect(within(option).getByText("Menor")).toBeInTheDocument();
    expect(within(option).getByText("Socio")).toBeInTheDocument();
    expect(within(option).queryByText("Sin app")).not.toBeInTheDocument();
  });

  it("un menor de 14 sin el consentimiento del tutor lleva «Menor de 14»; uno de 14 a 17, «Menor»", async () => {
    const people: PickerPerson[] = [
      { id: "c4", kind: "customer", name: "Nico Ruiz", phone: null, hasApp: false, minor: true, guardianConsentMissing: true },
      { id: "c5", kind: "customer", name: "Nora Ruiz", phone: null, hasApp: false, minor: true, guardianConsentMissing: false },
    ];
    render(<Harness search={vi.fn().mockResolvedValue(people)} />);
    await typeInto("ru");
    const nico = await screen.findByRole("option", { name: /Nico Ruiz/ });
    const nora = await screen.findByRole("option", { name: /Nora Ruiz/ });
    expect(within(nico).getByText("Menor de 14")).toBeInTheDocument();
    expect(within(nora).getByText("Menor")).toBeInTheDocument();
    expect(within(nora).queryByText("Menor de 14")).not.toBeInTheDocument();
  });

  it("agrupa en «Clientes del club» y «Jugadores con app» solo si llegan los dos tipos", async () => {
    const { unmount } = render(<Harness search={vi.fn().mockResolvedValue([ANDRES, ANA])} />);
    await typeInto("an");
    await screen.findByRole("option", { name: /Ana López/ });
    const customers = screen.getByRole("group", { name: "Clientes del club" });
    const players = screen.getByRole("group", { name: "Jugadores con app" });
    expect(within(customers).getByRole("option", { name: /Ana López/ })).toBeInTheDocument();
    expect(within(players).getByRole("option", { name: /Andrés Gil/ })).toBeInTheDocument();
    unmount();

    render(<Harness search={vi.fn().mockResolvedValue([ANA, ANA2])} />);
    await typeInto("an");
    await screen.findByRole("option", { name: /Ana Lopez/ });
    expect(screen.queryByText("Clientes del club")).not.toBeInTheDocument();
    expect(screen.queryByText("Jugadores con app")).not.toBeInTheDocument();
  });

  it("descarta la respuesta tardía de un texto anterior", async () => {
    const first = deferred<PickerPerson[]>();
    const second = deferred<PickerPerson[]>();
    const search = vi.fn((q: string) => (q === "an" ? first.promise : second.promise));
    render(<Harness search={search} />);
    await typeInto("an");
    await waitFor(() => expect(search).toHaveBeenCalledWith("an"));
    await typeInto("a");
    await waitFor(() => expect(search).toHaveBeenCalledWith("ana"));
    second.resolve([ANA]);
    await screen.findByRole("option", { name: /Ana López/ });
    first.resolve([ANDRES]);
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByRole("option", { name: /Andrés Gil/ })).not.toBeInTheDocument();
    expect(screen.getByRole("option", { name: /Ana López/ })).toBeInTheDocument();
  });
});

describe("PersonPicker · estados", () => {
  it("«Buscando…» mientras llega la respuesta", async () => {
    const pending = deferred<PickerPerson[]>();
    render(<Harness search={() => pending.promise} />);
    await typeInto("an");
    expect(await screen.findByText("Buscando…", { selector: "div" })).toBeInTheDocument();
    pending.resolve([ANA]);
    expect(await screen.findByRole("option", { name: /Ana López/ })).toBeInTheDocument();
    expect(screen.queryByText("Buscando…", { selector: "div" })).not.toBeInTheDocument();
  });

  it('sin resultados dice «Nadie con "xx"» y deja la fila de alta', async () => {
    render(<Harness search={vi.fn().mockResolvedValue([])} quickCreate={create()} />);
    await typeInto("xx");
    expect(await screen.findByText('Nadie con "xx"', { selector: "div" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: 'Dar de alta a "xx"' })).toBeInTheDocument();
  });

  it("si la búsqueda falla lo dice, y «Reintentar» vuelve a buscar sin cerrar la lista", async () => {
    const search = vi.fn().mockRejectedValueOnce(new Error("caído")).mockResolvedValue([ANA]);
    render(<Harness search={search} />);
    await typeInto("an");
    expect(await screen.findByText("No se pudo buscar", { selector: "div" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("option", { name: "Reintentar" }));
    expect(await screen.findByRole("option", { name: /Ana López/ })).toBeInTheDocument();
    expect(search).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("No se pudo buscar", { selector: "div" })).not.toBeInTheDocument();
  });

  it("anuncia el número de resultados en una zona aria-live polite que siempre está", async () => {
    render(<Harness search={vi.fn().mockResolvedValue([ANA, ANA2])} />);
    const live = screen.getByRole("status");
    expect(live).toHaveAttribute("aria-live", "polite");
    expect(live).toBeEmptyDOMElement();
    await typeInto("an");
    await screen.findByRole("option", { name: /Ana López/ });
    await waitFor(() => expect(live).toHaveTextContent("2 resultados"));
  });

  it("anuncia «1 resultado» en singular, «Buscando…» y que no hay nadie", async () => {
    const pending = deferred<PickerPerson[]>();
    const search = vi.fn().mockReturnValueOnce(pending.promise).mockResolvedValue([]);
    render(<Harness search={search} />);
    const live = screen.getByRole("status");
    await typeInto("an");
    await waitFor(() => expect(live).toHaveTextContent("Buscando…"));
    pending.resolve([ANA]);
    await waitFor(() => expect(live).toHaveTextContent(/^1 resultado$/));
    await typeInto("x");
    await waitFor(() => expect(live).toHaveTextContent('Nadie con "anx"'));
  });
});

describe("PersonPicker · resultado desactivado", () => {
  it("lleva el motivo escrito y no se puede elegir", async () => {
    const onChange = vi.fn();
    render(
      <Harness
        onChange={onChange}
        search={vi.fn().mockResolvedValue([ANA, ANA2])}
        getDisabledReason={(p) => (p.id === "c1" ? "Ya inscrito en Masculina 3.ª" : null)}
      />,
    );
    await typeInto("an");
    const blocked = await screen.findByRole("option", { name: /Ana López/ });
    expect(within(blocked).getByText("Ya inscrito en Masculina 3.ª")).toBeInTheDocument();
    expect(blocked).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(blocked);
    expect(onChange).not.toHaveBeenCalled();
    expect(roleCombobox()).toBeInTheDocument();
  });

  it("sin getDisabledReason usa el disabledReason de la persona", async () => {
    render(<Harness search={vi.fn().mockResolvedValue([{ ...ANA, disabledReason: "Menor: apunta el consentimiento del tutor" }])} />);
    await typeInto("an");
    const blocked = await screen.findByRole("option", { name: /Ana López/ });
    expect(within(blocked).getByText("Menor: apunta el consentimiento del tutor")).toBeInTheDocument();
    expect(blocked).toHaveAttribute("aria-disabled", "true");
  });

  it("getDisabledReason manda sobre el de la persona", async () => {
    render(
      <Harness
        search={vi.fn().mockResolvedValue([{ ...ANA, disabledReason: "De la persona" }])}
        getDisabledReason={() => null}
      />,
    );
    await typeInto("an");
    const option = await screen.findByRole("option", { name: /Ana López/ });
    expect(option).not.toHaveAttribute("aria-disabled", "true");
    expect(screen.queryByText("De la persona")).not.toBeInTheDocument();
  });
});

describe("PersonPicker · elegir", () => {
  it("con el ratón entrega el mismo objeto del adaptador y se ve la ficha con «Cambiar»", async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} search={vi.fn().mockResolvedValue([ANA])} />);
    await typeInto("an");
    await userEvent.click(await screen.findByRole("option", { name: /Ana López/ }));
    expect(onChange).toHaveBeenCalledWith(ANA);
    expect(onChange.mock.calls[0][0]).toBe(ANA);
    const card = screen.getByRole("group", { name: "Cliente" });
    expect(within(card).getByText("Ana López")).toBeInTheDocument();
    expect(within(card).getByText("600 123 456")).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("la ficha de un cliente sin teléfono lleva su email", async () => {
    const lola: PickerPerson = { id: "c8", kind: "customer", name: "Lola Pérez", phone: null, email: "lola.perez@correo.es", hasApp: true };
    render(<Harness search={vi.fn().mockResolvedValue([lola])} />);
    await typeInto("lo");
    await userEvent.click(await screen.findByRole("option", { name: /Lola Pérez/ }));
    expect(within(screen.getByRole("group", { name: "Cliente" })).getByText("lola.perez@correo.es")).toBeInTheDocument();
  });

  it("con el teclado: las flechas recorren la lista y Intro elige la resaltada", async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} search={vi.fn().mockResolvedValue([ANA, ANA2])} />);
    await typeInto("an");
    await screen.findByRole("option", { name: /Ana Lopez/ });
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    expect(roleCombobox()).toHaveAttribute("aria-activedescendant", screen.getByRole("option", { name: /Ana Lopez/ }).id);
    await userEvent.keyboard("{Enter}");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(ANA2);
  });

  it("Intro con la lista abierta y nada resaltado elige a la primera persona que se puede elegir", async () => {
    const onChange = vi.fn();
    render(
      <Harness
        onChange={onChange}
        search={vi.fn().mockResolvedValue([ANA, ANA2])}
        getDisabledReason={(p) => (p.id === "c1" ? "Ya inscrito" : null)}
      />,
    );
    await typeInto("an");
    await screen.findByRole("option", { name: /Ana Lopez/ });
    await userEvent.keyboard("{Enter}");
    expect(onChange).toHaveBeenCalledWith(ANA2);
  });

  it("Intro mientras llega la búsqueda no elige a nadie ni envía el formulario que contiene el selector", async () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    const onChange = vi.fn();
    const pending = deferred<PickerPerson[]>();
    render(
      <form onSubmit={onSubmit}>
        <Harness onChange={onChange} search={() => pending.promise} />
        <button type="submit">Guardar</button>
      </form>,
    );
    await typeInto("an");
    await screen.findByText("Buscando…", { selector: "div" });
    await userEvent.keyboard("{Enter}");
    expect(onChange).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("Intro con la lista cerrada deja que el formulario se envíe", async () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <Harness />
        <button type="submit">Guardar</button>
      </form>,
    );
    await userEvent.type(roleCombobox(), "a{Enter}");
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("al elegir con el teclado el foco queda en «Cambiar»; con un valor de partida, el foco no se mueve", async () => {
    render(<Harness search={vi.fn().mockResolvedValue([ANA])} />);
    await typeInto("an");
    await screen.findByRole("option", { name: /Ana López/ });
    await userEvent.keyboard("{ArrowDown}{Enter}");
    expect(await screen.findByRole("button", { name: "Cambiar Cliente" })).toHaveFocus();
  });

  it("con un valor de partida (una ficha que se edita) no roba el foco", () => {
    render(<Harness initial={ANA} />);
    expect(screen.getByRole("button", { name: "Cambiar Cliente" })).not.toHaveFocus();
  });

  it("dentro del tema A, la lista se pinta dentro de su contenedor para heredar sus tokens", async () => {
    render(
      <div data-ui="a" data-testid="tema-a">
        <Harness search={vi.fn().mockResolvedValue([ANA])} />
      </div>,
    );
    await typeInto("an");
    const list = await screen.findByRole("listbox");
    expect(screen.getByTestId("tema-a")).toContainElement(list);
  });

  it("el campo es un combobox con su lista: aria-expanded, etiqueta visible y «(opcional)» si no es obligatorio", async () => {
    render(<Harness search={vi.fn().mockResolvedValue([ANA])} />);
    const input = screen.getByRole("combobox", { name: /Cliente/ });
    expect(screen.getByText("(opcional)")).toBeInTheDocument();
    expect(input).toHaveAttribute("aria-expanded", "false");
    await userEvent.type(input, "an");
    await screen.findByRole("option", { name: /Ana López/ });
    expect(input).toHaveAttribute("aria-expanded", "true");
    expect(input).toHaveAttribute("aria-controls", screen.getByRole("listbox").id);
  });

  it("obligatorio: no pone «(opcional)» y marca aria-required", () => {
    render(<Harness required />);
    expect(screen.queryByText("(opcional)")).not.toBeInTheDocument();
    expect(roleCombobox()).toHaveAttribute("aria-required", "true");
  });

  it("«Cambiar» devuelve null, vuelve el campo y el foco va a él", async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} initial={ANA} />);
    await userEvent.click(screen.getByRole("button", { name: "Cambiar Cliente" }));
    expect(onChange).toHaveBeenCalledWith(null);
    expect(roleCombobox()).toHaveFocus();
  });

  it("un cliente sin app, teléfono ni email lleva el aviso de que no se le podrá escribir", () => {
    const { unmount } = render(<Harness initial={{ id: "c9", kind: "customer", name: "Pepe", hasApp: false }} />);
    expect(screen.getByText("Sin teléfono ni email no podrás escribirle desde el club.")).toBeInTheDocument();
    unmount();
    render(<Harness initial={{ id: "c9", kind: "customer", name: "Pepe", hasApp: false, email: "pepe@x.es" }} />);
    expect(screen.queryByText(/Sin teléfono ni email/)).not.toBeInTheDocument();
  });

  it("un jugador sin teléfono no lleva ese aviso", () => {
    render(<Harness initial={{ id: "p9", kind: "player", name: "Rodri", hasApp: true }} />);
    expect(screen.queryByText(/Sin teléfono ni email/)).not.toBeInTheDocument();
  });
});

describe("PersonPicker · sin ficha", () => {
  it('con allowFreeText sale «Usar "Juan" sin ficha» y entrega solo el nombre', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} allowFreeText quickCreate={create()} search={vi.fn().mockResolvedValue([])} />);
    await typeInto("Juan");
    const options = await screen.findAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual(['Dar de alta a "Juan"', 'Usar "Juan" sin ficha']);
    await userEvent.click(screen.getByRole("option", { name: 'Usar "Juan" sin ficha' }));
    expect(onChange).toHaveBeenCalledWith({ kind: "free", name: "Juan" });
    const card = screen.getByRole("group", { name: "Cliente" });
    expect(within(card).getByText("Juan")).toBeInTheDocument();
    expect(within(card).getByText("Sin ficha")).toBeInTheDocument();
    expect(screen.queryByText(/Sin teléfono ni email/)).not.toBeInTheDocument();
  });

  it("sin allowFreeText no sale", async () => {
    render(<Harness quickCreate={create()} search={vi.fn().mockResolvedValue([])} />);
    await typeInto("Juan");
    await screen.findByRole("option", { name: 'Dar de alta a "Juan"' });
    expect(screen.queryByRole("option", { name: /sin ficha/ })).not.toBeInTheDocument();
  });

  it("con quickCreate={false} quita la fila de alta pero deja «sin ficha»", async () => {
    render(<Harness allowFreeText quickCreate={false} search={vi.fn().mockResolvedValue([ANA])} />);
    await typeInto("an");
    await screen.findByRole("option", { name: /Ana López/ });
    expect(screen.queryByRole("option", { name: /Dar de alta/ })).not.toBeInTheDocument();
    expect(screen.getByRole("option", { name: 'Usar "an" sin ficha' })).toBeInTheDocument();
  });
});

describe("PersonPicker · Escape", () => {
  function InModal({ onClose }: { onClose: () => void }) {
    const [open, setOpen] = useState(true);
    return (
      <Modal
        open={open}
        onOpenChange={(next) => {
          if (!next) onClose();
          setOpen(next);
        }}
        title="Nueva venta"
      >
        <Harness search={vi.fn().mockResolvedValue([ANA])} />
      </Modal>
    );
  }

  it("con la lista abierta, Escape la cierra y no cierra la ventana; con la lista cerrada, sí la cierra", async () => {
    const onClose = vi.fn();
    render(<InModal onClose={onClose} />);
    const input = await screen.findByRole("combobox");
    await userEvent.type(input, "an");
    await screen.findByRole("option", { name: /Ana López/ });
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("listbox")).not.toBeInTheDocument());
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Nueva venta" })).toBeInTheDocument();

    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("elegir dentro de una ventana funciona con la lista fuera de ella", async () => {
    render(<InModal onClose={vi.fn()} />);
    const input = await screen.findByRole("combobox");
    await userEvent.type(input, "an");
    await userEvent.click(await screen.findByRole("option", { name: /Ana López/ }));
    expect(screen.getByRole("button", { name: "Cambiar Cliente" })).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Nueva venta" })).toBeInTheDocument();
  });
});

describe("PersonPicker · alta rápida", () => {
  const typedAndOpenCreate = async (text: string) => {
    await typeInto(text);
    await userEvent.click(await screen.findByRole("option", { name: `Dar de alta a "${text}"` }));
    return screen.getByRole("group", { name: /Dar de alta/ });
  };

  it("la última fila abre el alta dentro del mismo bloque, con el nombre escrito", async () => {
    render(<Harness quickCreate={create()} search={vi.fn().mockResolvedValue([ANA])} />);
    const panel = await typedAndOpenCreate("Dani Ortiz");
    expect(within(panel).getByLabelText("Nombre")).toHaveValue("Dani Ortiz");
    expect(within(panel).getByLabelText(/Teléfono/)).toHaveValue("");
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    // Sin teléfono ni email, el aviso de que no se le podrá escribir
    expect(within(panel).getByText(/Sin teléfono ni email/)).toBeInTheDocument();
  });

  it("lo escrito que parece un teléfono va al teléfono y no al nombre", async () => {
    render(<Harness quickCreate={create()} search={vi.fn().mockResolvedValue([])} />);
    const panel = await typedAndOpenCreate("699 11 22 33");
    expect(within(panel).getByLabelText("Nombre")).toHaveValue("");
    expect(within(panel).getByLabelText(/Teléfono/)).toHaveValue("699 11 22 33");
  });

  it("crea con el nombre y el teléfono y deja a la persona elegida", async () => {
    const quickCreate = create();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} quickCreate={quickCreate} search={vi.fn().mockResolvedValue([])} />);
    const panel = await typedAndOpenCreate("Dani Ortiz");
    await userEvent.type(within(panel).getByLabelText(/Teléfono/), "699111222");
    await userEvent.click(within(panel).getByRole("button", { name: "Dar de alta" }));
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(quickCreate.onCreate).toHaveBeenCalledWith({ name: "Dani Ortiz", phone: "699111222" });
    expect(onChange.mock.calls[0][0]).toMatchObject({ id: "nuevo", name: "Dani Ortiz" });
    expect(await screen.findByRole("button", { name: "Cambiar Cliente" })).toBeInTheDocument();
  });

  it("pide los campos del contexto: el género es obligatorio y la fecha de nacimiento, opcional", async () => {
    const quickCreate = create({ fields: ["phone", "gender", "birthDate"] });
    render(<Harness quickCreate={quickCreate} search={vi.fn().mockResolvedValue([])} />);
    const panel = await typedAndOpenCreate("Dani Ortiz");
    await userEvent.click(within(panel).getByRole("button", { name: "Dar de alta" }));
    expect(await within(panel).findByRole("alert")).toHaveTextContent("Elige el género");
    expect(quickCreate.onCreate).not.toHaveBeenCalled();

    await userEvent.selectOptions(within(panel).getByLabelText("Género"), "F");
    await userEvent.type(within(panel).getByLabelText(/Fecha de nacimiento/), "2012-05-04");
    await userEvent.click(within(panel).getByRole("button", { name: "Dar de alta" }));
    await waitFor(() => expect(quickCreate.onCreate).toHaveBeenCalled());
    expect(quickCreate.onCreate).toHaveBeenCalledWith({ name: "Dani Ortiz", gender: "F", birthDate: "2012-05-04" });
  });

  it("sin el campo de teléfono en el contexto, no lo pide", async () => {
    render(<Harness quickCreate={create({ fields: [] })} search={vi.fn().mockResolvedValue([])} />);
    const panel = await typedAndOpenCreate("Dani Ortiz");
    expect(within(panel).queryByLabelText(/Teléfono/)).not.toBeInTheDocument();
    expect(within(panel).queryByText(/Sin teléfono ni email/)).not.toBeInTheDocument();
  });

  it("sin nombre no crea", async () => {
    const quickCreate = create();
    render(<Harness quickCreate={quickCreate} search={vi.fn().mockResolvedValue([])} />);
    const panel = await typedAndOpenCreate("699 11 22 33");
    await userEvent.click(within(panel).getByRole("button", { name: "Dar de alta" }));
    expect(await within(panel).findByRole("alert")).toHaveTextContent("Escribe el nombre");
    expect(quickCreate.onCreate).not.toHaveBeenCalled();
  });

  it("si el alta falla enseña el motivo y se puede corregir", async () => {
    const quickCreate = create({ onCreate: vi.fn().mockRejectedValue(new Error("Teléfono no válido")) });
    render(<Harness quickCreate={quickCreate} search={vi.fn().mockResolvedValue([])} />);
    const panel = await typedAndOpenCreate("Dani Ortiz");
    await userEvent.click(within(panel).getByRole("button", { name: "Dar de alta" }));
    expect(await within(panel).findByText("Teléfono no válido")).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Dar de alta" })).toBeEnabled();
  });

  it("«Volver a buscar» y Escape vuelven al campo; Escape no cierra la ventana que lo contiene", async () => {
    const onClose = vi.fn();
    function InModal() {
      const [open, setOpen] = useState(true);
      return (
        <Modal
          open={open}
          onOpenChange={(next) => {
            if (!next) onClose();
            setOpen(next);
          }}
          title="Nueva venta"
        >
          <Harness quickCreate={create()} search={vi.fn().mockResolvedValue([])} />
        </Modal>
      );
    }
    render(<InModal />);
    await userEvent.type(await screen.findByRole("combobox"), "Dani");
    await userEvent.click(await screen.findByRole("option", { name: 'Dar de alta a "Dani"' }));
    await userEvent.keyboard("{Escape}");
    expect(await screen.findByRole("combobox")).toHaveFocus();
    expect(onClose).not.toHaveBeenCalled();

    // Vuelve con lo que se había escrito, y la lista, abierta
    expect(screen.getByRole("combobox")).toHaveValue("Dani");
    await screen.findByRole("option", { name: 'Dar de alta a "Dani"' });

    await userEvent.click(screen.getByRole("option", { name: 'Dar de alta a "Dani"' }));
    await userEvent.click(screen.getByRole("button", { name: "Volver a buscar" }));
    expect(await screen.findByRole("combobox")).toHaveValue("Dani");
  });

  it("Intro en el nombre da de alta sin enviar el formulario que contiene el selector", async () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    const quickCreate = create();
    render(
      <form onSubmit={onSubmit}>
        <Harness quickCreate={quickCreate} search={vi.fn().mockResolvedValue([])} />
        <button type="submit">Guardar</button>
      </form>,
    );
    const panel = await typedAndOpenCreate("Dani Ortiz");
    await userEvent.type(within(panel).getByLabelText("Nombre"), "{Enter}");
    await waitFor(() => expect(quickCreate.onCreate).toHaveBeenCalled());
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe("PersonPicker · aviso de duplicados", () => {
  const SIMILAR = [ANA, ANA2];

  const open = async (quickCreate: QuickCreate<PickerPerson>, text = "Ana López") => {
    await typeInto(text);
    await userEvent.click(await screen.findByRole("option", { name: `Dar de alta a "${text}"` }));
    return screen.getByRole("group", { name: /Dar de alta/ });
  };

  it("si no hay parecidos, crea directamente tras comprobarlo con lo escrito", async () => {
    const findDuplicates = vi.fn().mockResolvedValue([]);
    const quickCreate = create({ findDuplicates });
    render(<Harness quickCreate={quickCreate} search={vi.fn().mockResolvedValue([])} />);
    const panel = await open(quickCreate);
    await userEvent.type(within(panel).getByLabelText(/Teléfono/), "600123456");
    await userEvent.click(within(panel).getByRole("button", { name: "Dar de alta" }));
    await waitFor(() => expect(quickCreate.onCreate).toHaveBeenCalled());
    expect(findDuplicates).toHaveBeenCalledWith({ name: "Ana López", phone: "600123456" });
  });

  it("con parecidos pregunta, no crea y cada uno es un botón para elegirlo", async () => {
    const onChange = vi.fn();
    const quickCreate = create({ findDuplicates: vi.fn().mockResolvedValue(SIMILAR) });
    render(<Harness onChange={onChange} quickCreate={quickCreate} search={vi.fn().mockResolvedValue([])} />);
    const panel = await open(quickCreate);
    await userEvent.click(within(panel).getByRole("button", { name: "Dar de alta" }));
    expect(await within(panel).findByText("Ya hay 2 personas parecidas. ¿Es alguna de ellas?")).toBeInTheDocument();
    expect(quickCreate.onCreate).not.toHaveBeenCalled();
    const first = within(panel).getByRole("button", { name: /Ana López.*600 123 456/ });
    expect(within(panel).getByRole("button", { name: /Ana Lopez/ })).toBeInTheDocument();

    await userEvent.click(first);
    expect(onChange).toHaveBeenCalledWith(ANA);
    expect(quickCreate.onCreate).not.toHaveBeenCalled();
    expect(await screen.findByRole("button", { name: "Cambiar Cliente" })).toBeInTheDocument();
  });

  it("los parecidos sin teléfono se distinguen por el email", async () => {
    const lola = (id: string, email: string): PickerPerson => ({ id, kind: "customer", name: "Lola Pérez", phone: null, email, hasApp: true });
    const quickCreate = create({ findDuplicates: vi.fn().mockResolvedValue([lola("c8", "lola.perez@correo.es"), lola("c9", "lperez@otro.es")]) });
    render(<Harness quickCreate={quickCreate} search={vi.fn().mockResolvedValue([])} />);
    const panel = await open(quickCreate, "Lola Pérez");
    await userEvent.click(within(panel).getByRole("button", { name: "Dar de alta" }));
    expect(await within(panel).findByRole("button", { name: /Lola Pérez.*lola\.perez@correo\.es/ })).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: /Lola Pérez.*lperez@otro\.es/ })).toBeInTheDocument();
  });

  it("con uno solo lo dice en singular", async () => {
    const quickCreate = create({ findDuplicates: vi.fn().mockResolvedValue([ANA]) });
    render(<Harness quickCreate={quickCreate} search={vi.fn().mockResolvedValue([])} />);
    const panel = await open(quickCreate);
    await userEvent.click(within(panel).getByRole("button", { name: "Dar de alta" }));
    expect(await within(panel).findByText("Ya hay una persona parecida. ¿Es ella?")).toBeInTheDocument();
  });

  it('«No, dar de alta a "Ana López"» crea sin volver a preguntar', async () => {
    const findDuplicates = vi.fn().mockResolvedValue(SIMILAR);
    const quickCreate = create({ findDuplicates });
    const onChange = vi.fn();
    render(<Harness onChange={onChange} quickCreate={quickCreate} search={vi.fn().mockResolvedValue([])} />);
    const panel = await open(quickCreate);
    await userEvent.click(within(panel).getByRole("button", { name: "Dar de alta" }));
    await userEvent.click(await within(panel).findByRole("button", { name: 'No, dar de alta a "Ana López"' }));
    await waitFor(() => expect(quickCreate.onCreate).toHaveBeenCalledTimes(1));
    expect(findDuplicates).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0]).toMatchObject({ id: "nuevo" });
  });

  it("un parecido que no se puede elegir lleva su motivo y su botón está desactivado", async () => {
    const quickCreate = create({ findDuplicates: vi.fn().mockResolvedValue([{ ...ANA, disabledReason: "Ya inscrito" }]) });
    render(<Harness quickCreate={quickCreate} search={vi.fn().mockResolvedValue([])} />);
    const panel = await open(quickCreate);
    await userEvent.click(within(panel).getByRole("button", { name: "Dar de alta" }));
    const button = await within(panel).findByRole("button", { name: /^Ana López/ });
    expect(button).toBeDisabled();
    expect(within(button).getByText("Ya inscrito")).toBeInTheDocument();
  });

  it("cambiar el nombre o el teléfono quita el aviso", async () => {
    const quickCreate = create({ findDuplicates: vi.fn().mockResolvedValue(SIMILAR) });
    render(<Harness quickCreate={quickCreate} search={vi.fn().mockResolvedValue([])} />);
    const panel = await open(quickCreate);
    await userEvent.click(within(panel).getByRole("button", { name: "Dar de alta" }));
    await within(panel).findByText(/Ya hay 2 personas parecidas/);
    await userEvent.type(within(panel).getByLabelText("Nombre"), " Gil");
    expect(within(panel).queryByText(/Ya hay 2 personas parecidas/)).not.toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Dar de alta" })).toBeInTheDocument();
  });

  it("si la comprobación falla no se da de alta: lo dice y se puede reintentar", async () => {
    const findDuplicates = vi.fn().mockRejectedValueOnce(new Error("sin red")).mockResolvedValue([]);
    const quickCreate = create({ findDuplicates });
    render(<Harness quickCreate={quickCreate} search={vi.fn().mockResolvedValue([])} />);
    const panel = await open(quickCreate);
    await userEvent.click(within(panel).getByRole("button", { name: "Dar de alta" }));
    expect(await within(panel).findByRole("alert")).toHaveTextContent("No se pudo comprobar si ya está en el club");
    expect(quickCreate.onCreate).not.toHaveBeenCalled();

    await userEvent.click(within(panel).getByRole("button", { name: "Dar de alta" }));
    await waitFor(() => expect(quickCreate.onCreate).toHaveBeenCalledTimes(1));
    expect(findDuplicates).toHaveBeenCalledTimes(2);
  });
});
