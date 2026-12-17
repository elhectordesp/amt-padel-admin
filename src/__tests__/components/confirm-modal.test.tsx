import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfirmModal } from '../../../components/admin/confirm-modal';
import { SchoolDialog } from '../../../components/admin/school-dialog';
import { tabAndStayInside } from '../focus-trap';

function baseProps(overrides = {}) {
  return {
    open:        true,
    title:       'Título de prueba',
    description: 'Descripción de prueba',
    onClose:     vi.fn(),
    onConfirm:   vi.fn(),
    ...overrides,
  };
}

describe('ConfirmModal', () => {
  it('no renderiza nada cuando open=false', () => {
    const { container } = render(<ConfirmModal {...baseProps({ open: false })} />);
    expect(container.firstChild).toBeNull();
  });

  it('muestra el título y la descripción cuando open=true', () => {
    render(<ConfirmModal {...baseProps()} />);
    expect(screen.getByText('Título de prueba')).toBeInTheDocument();
    expect(screen.getByText('Descripción de prueba')).toBeInTheDocument();
  });

  it('muestra la etiqueta de confirmación por defecto "Confirmar"', () => {
    render(<ConfirmModal {...baseProps()} />);
    expect(screen.getByRole('button', { name: 'Confirmar' })).toBeInTheDocument();
  });

  it('muestra la etiqueta personalizada cuando se pasa confirmLabel', () => {
    render(<ConfirmModal {...baseProps({ confirmLabel: 'Eliminar' })} />);
    expect(screen.getByRole('button', { name: 'Eliminar' })).toBeInTheDocument();
  });

  it('llama a onConfirm al hacer clic en el botón de confirmación', () => {
    const onConfirm = vi.fn();
    render(<ConfirmModal {...baseProps({ onConfirm })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('llama a onClose al hacer clic en el botón Cancelar', () => {
    const onClose = vi.fn();
    render(<ConfirmModal {...baseProps({ onClose })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // Cambio (E2): se busca por su nombre. base-ui pone en la ventana unas guardas
  // de foco con role="button" y sin texto, así que «el botón que no es Confirmar
  // ni Cancelar» ya no es solo la X.
  it('llama a onClose al hacer clic en el botón X («Cerrar»)', () => {
    const onClose = vi.fn();
    render(<ConfirmModal {...baseProps({ onClose })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // Cambio (E2, spec §4.15): pulsar fuera ya no la cierra, para no perder una
  // confirmación con un toque sin querer. Antes: «llama a onClose al hacer clic
  // en el backdrop».
  it('pulsar fuera (en el fondo) no la cierra', async () => {
    const onClose = vi.fn();
    render(<ConfirmModal {...baseProps({ onClose })} />);
    await userEvent.click(screen.getByRole('presentation'));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('muestra "..." y deshabilita el botón cuando loading=true', () => {
    render(<ConfirmModal {...baseProps({ loading: true })} />);
    const confirmBtn = screen.getByRole('button', { name: '...' });
    expect(confirmBtn).toBeDisabled();
  });

  it('en modo danger aplica clases destructive al botón de confirmación', () => {
    render(<ConfirmModal {...baseProps({ danger: true, confirmLabel: 'Borrar' })} />);
    const confirmBtn = screen.getByRole('button', { name: 'Borrar' });
    expect(confirmBtn.className).toContain('destructive');
  });

  // Cambio (E2, spec §7-5 cita esta línea): el dorado sale del token `primary`,
  // que en el tema actual vale #D4AF37 (el mismo color de antes) y en A es la tinta.
  it('en modo normal (danger=false) el botón de confirmación usa el color principal (dorado en el tema actual)', () => {
    render(<ConfirmModal {...baseProps({ danger: false, confirmLabel: 'OK' })} />);
    const confirmBtn = screen.getByRole('button', { name: 'OK' });
    expect(confirmBtn.className).toContain('bg-primary');
    expect(confirmBtn.className).toContain('text-primary-foreground');
  });

  it('el botón de cerrar sin hacer nada puede llamarse de otra forma (cancelLabel)', () => {
    render(<ConfirmModal {...baseProps({ cancelLabel: 'No, volver' })} />);
    expect(screen.getByRole('button', { name: 'No, volver' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancelar' })).not.toBeInTheDocument();
  });

  it('pinta lo que se le pasa dentro (children) entre la descripción y los botones', () => {
    render(
      <ConfirmModal {...baseProps()}>
        <input aria-label="Motivo" />
      </ConfirmModal>,
    );
    expect(screen.getByLabelText('Motivo')).toBeInTheDocument();
  });

  it('lista las consecuencias y, con irreversible, termina en «No se puede deshacer.»', () => {
    render(
      <ConfirmModal
        {...baseProps({
          danger: true,
          irreversible: true,
          consequences: ['Se anulan 2 cuotas de Pedro García', 'Se devuelven 20,00 € a Beatriz Cañas'],
        })}
      />,
    );
    const items = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual([
      'Se anulan 2 cuotas de Pedro García',
      'Se devuelven 20,00 € a Beatriz Cañas',
    ]);
    expect(screen.getByText('No se puede deshacer.')).toBeInTheDocument();
  });

  it('dos consecuencias con el mismo texto salen las dos, sin aviso de claves repetidas (cancelar en bloque: el mismo jugador cobrado en dos parejas)', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(
      <ConfirmModal
        {...baseProps({ consequences: ['Había cobrado 15,00 € a Pedro: devuélveselo.', 'Había cobrado 15,00 € a Pedro: devuélveselo.'] })}
      />,
    );
    expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(2);
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it('sin irreversible no dice «No se puede deshacer.»', () => {
    render(<ConfirmModal {...baseProps({ danger: true })} />);
    expect(screen.queryByText('No se puede deshacer.')).not.toBeInTheDocument();
  });
});

describe('ConfirmModal — accesibilidad: diálogo, foco y Escape', () => {
  it('es un diálogo modal con nombre (el título) y descripción', () => {
    render(<ConfirmModal {...baseProps()} />);
    const dialog = screen.getByRole('alertdialog', { name: 'Título de prueba' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleDescription('Descripción de prueba');
  });

  // Cambio (E2, spec §4.15, tabla «Foco al abrir»): sin danger ni focusCancel el
  // foco va a la acción principal. Antes iba al panel, donde Intro no hacía nada.
  it('sin danger ni focusCancel, al abrirse el foco va a la acción principal', () => {
    render(<ConfirmModal {...baseProps()} />);
    expect(screen.getByRole('button', { name: 'Confirmar' })).toHaveFocus();
  });

  it('con focusCancel, el foco inicial va a «Cancelar» (la opción segura) y no al diálogo', () => {
    const onConfirm = vi.fn();
    render(<ConfirmModal {...baseProps({ focusCancel: true, onConfirm })} />);
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    expect(screen.getByRole('alertdialog')).not.toHaveFocus();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  // Cambio (E2): el foco vuelve en el siguiente ciclo, cuando base-ui desmonta la
  // ventana; antes era en el mismo render. Por eso se espera con waitFor.
  it('con focusCancel y otro cancelLabel, el foco va a ese botón; al cerrarse, el foco vuelve a lo que lo abrió', async () => {
    const props = baseProps({ open: false, focusCancel: true, cancelLabel: 'No, volver' });
    const { rerender } = render(
      <>
        <button>Abrir</button>
        <ConfirmModal {...props} />
      </>,
    );
    const opener = screen.getByRole('button', { name: 'Abrir' });
    opener.focus();

    rerender(
      <>
        <button>Abrir</button>
        <ConfirmModal {...props} open />
      </>,
    );
    expect(screen.getByRole('button', { name: 'No, volver' })).toHaveFocus();

    rerender(
      <>
        <button>Abrir</button>
        <ConfirmModal {...props} open={false} />
      </>,
    );
    await waitFor(() => expect(opener).toHaveFocus());
  });

  // Cambio (E2, spec §4.15 y revisión C6): con danger el foco empieza en
  // «Cancelar» aunque no lleve focusCancel. Antes: «sin focusCancel nada cambia:
  // el foco sigue yendo al diálogo».
  it('con danger, el foco va a «Cancelar» aunque no lleve focusCancel', () => {
    render(<ConfirmModal {...baseProps({ danger: true })} />);
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    expect(screen.getByRole('alertdialog')).not.toHaveFocus();
  });

  it.each([
    ['danger', { danger: true }],
    ['focusCancel', { focusCancel: true }],
  ])('con %s, el foco está en «Cancelar» e Intro no confirma', async (_name, flags) => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(<ConfirmModal {...baseProps({ ...flags, onConfirm, onClose })} />);
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('con un campo dentro y sin danger, el foco va al campo', () => {
    render(
      <ConfirmModal {...baseProps()}>
        <input aria-label="Motivo" />
      </ConfirmModal>,
    );
    expect(screen.getByLabelText('Motivo')).toHaveFocus();
  });

  it('con la confirmación apagada y sin campos, el foco va a «Cancelar»', () => {
    render(<ConfirmModal {...baseProps({ confirmDisabled: true })} />);
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus();
  });

  // Cambio (E2): como arriba, ahora el foco va a la acción principal al abrir.
  it('si se abre después, el foco pasa a la acción principal en ese momento', () => {
    const props = baseProps({ open: false });
    const { rerender } = render(<ConfirmModal {...props} />);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    rerender(<ConfirmModal {...props} open />);
    expect(screen.getByRole('button', { name: 'Confirmar' })).toHaveFocus();
  });

  it('el tabulador no sale de la ventana', async () => {
    render(
      <>
        <button>Fuera</button>
        <ConfirmModal {...baseProps({ danger: true })} />
      </>,
    );
    const layer = screen.getByRole('alertdialog').parentElement!;
    const outside = screen.getByRole('button', { name: 'Fuera', hidden: true });
    for (const shift of [false, true]) {
      for (let i = 0; i < 6; i++) {
        await tabAndStayInside(userEvent, layer, shift);
        expect(document.activeElement).not.toBe(outside);
      }
    }
  });

  it('Escape llama a onClose', () => {
    const onClose = vi.fn();
    render(<ConfirmModal {...baseProps({ onClose })} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('otras teclas no cierran', () => {
    const onClose = vi.fn();
    render(<ConfirmModal {...baseProps({ onClose })} />);
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('mientras trabaja (loading), Escape no lo cierra', () => {
    const onClose = vi.fn();
    render(<ConfirmModal {...baseProps({ onClose, loading: true })} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });

  // Revisión de E2: antes llamaban a onClose aunque la acción siguiera en marcha,
  // y parecía que se había echado atrás (p. ej. cancelar una reserva con devolución)
  it('mientras trabaja (loading), «Cancelar» y la X están apagados y no llaman a onClose', () => {
    const onClose = vi.fn();
    render(<ConfirmModal {...baseProps({ onClose, loading: true })} />);
    const cancel = screen.getByRole('button', { name: 'Cancelar' });
    const close = screen.getByRole('button', { name: 'Cerrar' });
    expect(cancel).toBeDisabled();
    expect(close).toBeDisabled();
    fireEvent.click(cancel);
    fireEvent.click(close);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('cerrado, Escape no hace nada', () => {
    const onClose = vi.fn();
    render(<ConfirmModal {...baseProps({ onClose, open: false })} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('usa el onClose de ahora, no el del primer render', () => {
    const first = vi.fn();
    const second = vi.fn();
    const props = baseProps();
    const { rerender } = render(<ConfirmModal {...props} onClose={first} />);
    rerender(<ConfirmModal {...props} onClose={second} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  // Cambio (E2): al abrir el foco va a la acción principal (§4.15) y vuelve a lo
  // que la abrió cuando base-ui desmonta la ventana, en el siguiente ciclo.
  it('al cerrarse, el foco vuelve a lo que lo abrió', async () => {
    const props = baseProps({ open: false });
    const { rerender } = render(
      <>
        <button>Abrir</button>
        <ConfirmModal {...props} />
      </>,
    );
    const opener = screen.getByRole('button', { name: 'Abrir' });
    opener.focus();

    rerender(
      <>
        <button>Abrir</button>
        <ConfirmModal {...props} open />
      </>,
    );
    expect(screen.getByRole('button', { name: 'Confirmar' })).toHaveFocus();

    rerender(
      <>
        <button>Abrir</button>
        <ConfirmModal {...props} open={false} />
      </>,
    );
    await waitFor(() => expect(opener).toHaveFocus());
  });
  it('con hideConfirm solo informa: un único botón (el de cerrar) y sin confirmar', () => {
    const onClose = vi.fn();
    const onConfirm = vi.fn();
    render(<ConfirmModal {...baseProps({ hideConfirm: true, cancelLabel: 'Entendido', confirmLabel: 'Eliminar', onClose, onConfirm })} />);
    expect(screen.queryByRole('button', { name: 'Eliminar' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Entendido' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Entendido' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});

// Revisión de E2: base-ui no pinta el fondo de un diálogo anidado salvo con
// forceRender, y «Deshacer este cobro» (dentro de un SchoolDialog) salía sin oscurecer
describe('ConfirmModal — dentro de otra ventana', () => {
  it('dentro de un SchoolDialog pinta su propio fondo oscuro, además del de la ventana', () => {
    render(
      <SchoolDialog title="Cobros de la cuota" onClose={vi.fn()}>
        <ConfirmModal {...baseProps({ title: 'Deshacer este cobro' })} />
      </SchoolDialog>,
    );
    const confirm = screen.getByRole('alertdialog', { name: 'Deshacer este cobro' });
    // El fondo de la confirmación va en su portal, junto a ella (el de la ventana, en el suyo)
    const portal = confirm.closest('[data-base-ui-portal]')!;
    const own = Array.from(portal.children).find((el) => el.classList.contains('bg-black/60'));
    expect(own).toBeDefined();
    expect(own).not.toHaveAttribute('hidden');
    expect(document.querySelectorAll('[class~="bg-black/60"]')).toHaveLength(2);
  });
});

describe('ConfirmModal — en el tema A', () => {
  it('se monta dentro del contenedor del tema y el botón de salida dice «Volver»', () => {
    render(
      <div data-ui="a" data-testid="tema-a">
        <ConfirmModal {...baseProps({ danger: true })} />
      </div>,
    );
    const dialog = screen.getByRole('alertdialog', { name: 'Título de prueba' });
    expect(screen.getByTestId('tema-a').contains(dialog)).toBe(true);
    expect(within(dialog).getByRole('button', { name: 'Volver' })).toHaveFocus();
    expect(within(dialog).queryByRole('button', { name: 'Cancelar' })).not.toBeInTheDocument();
  });

  it('cancelLabel manda también en A', () => {
    render(
      <div data-ui="a">
        <ConfirmModal {...baseProps({ cancelLabel: 'Seguir aquí' })} />
      </div>,
    );
    expect(screen.getByRole('button', { name: 'Seguir aquí' })).toBeInTheDocument();
  });

  it('en el tema actual se monta en <body>, fuera del árbol de la pantalla', () => {
    const { container } = render(<ConfirmModal {...baseProps()} />);
    expect(container.contains(screen.getByRole('alertdialog'))).toBe(false);
  });

  it('en A pasa a la anchura media si lleva algo dentro o más de 2 consecuencias', () => {
    const { rerender } = render(<ConfirmModal {...baseProps()} />);
    expect(screen.getByRole('alertdialog').className).not.toContain('ui-a:max-w-md');
    rerender(<ConfirmModal {...baseProps({ consequences: ['Uno', 'Dos', 'Tres'] })} />);
    expect(screen.getByRole('alertdialog').className).toContain('ui-a:max-w-md');
    // En el tema actual se queda la anchura de hoy
    expect(screen.getByRole('alertdialog').className).toContain('max-w-sm');
  });
});
