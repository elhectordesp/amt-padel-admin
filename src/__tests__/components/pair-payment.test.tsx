/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PairPayment } from '../../../components/admin/pair-payment';

const registration = (overrides: any = {}): any => ({
  id:        'reg-1',
  userId:    'u-ana',
  partnerId: 'u-bea',
  user:      { name: 'Ana López' },
  partner:   { name: 'Bea Ruiz' },
  category:  { gender: 'F', level: '3a', price: 30 },
  paid:      true,
  partnerPayment: { paid: false },
  ...overrides,
});

describe('PairPayment', () => {
  it('un estado por jugador, en el orden de la pareja', () => {
    render(<PairPayment registration={registration()} onEdit={vi.fn()} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['Cobrado', 'Sin cobrar']);
    expect(buttons[0]).toHaveAttribute('title', expect.stringContaining('Ana López'));
    expect(buttons[1]).toHaveAttribute('title', expect.stringContaining('Bea Ruiz'));
  });

  it('cada chip se llama «Pago de {nombre}: {estado}», con o sin los nombres a la vista, y conserva su título', () => {
    const { rerender } = render(<PairPayment registration={registration()} onEdit={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Pago de Ana López: Cobrado' })).toHaveAttribute('title', 'Pago de Ana López: ver / editar');
    expect(screen.getByRole('button', { name: 'Pago de Bea Ruiz: Sin cobrar' })).toHaveAttribute('title', 'Pago de Bea Ruiz: ver / editar');

    rerender(<PairPayment registration={registration()} onEdit={vi.fn()} withNames />);
    expect(screen.getByRole('button', { name: 'Pago de Ana López: Cobrado' })).toHaveTextContent('Ana López: Cobrado');
    expect(screen.getByRole('button', { name: 'Pago de Bea Ruiz: Sin cobrar' })).toHaveTextContent('Bea Ruiz: Sin cobrar');
  });

  it('a 0 € y sin cobros, el nombre accesible dice «Gratis»', () => {
    render(<PairPayment registration={registration({ category: { gender: 'F', level: '3a', price: 0 }, paid: false })} onEdit={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Pago de Ana López: Gratis' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pago de Bea Ruiz: Gratis' })).toBeInTheDocument();
  });

  it('cada botón abre el pago de su jugador', () => {
    const onEdit = vi.fn();
    render(<PairPayment registration={registration()} onEdit={onEdit} />);
    fireEvent.click(screen.getByText('Sin cobrar'));
    expect(onEdit).toHaveBeenCalledWith('partner');
    fireEvent.click(screen.getByText('Cobrado'));
    expect(onEdit).toHaveBeenCalledWith('titular');
  });

  it('sin pareja, solo el titular', () => {
    render(<PairPayment registration={registration({ partnerId: null, partner: null })} onEdit={vi.fn()} />);
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('debajo, lo pagado de la pareja sobre su total: la mitad del precio por jugador que ha pagado', () => {
    const { rerender } = render(<PairPayment registration={registration()} onEdit={vi.fn()} />);
    expect(screen.getByTitle('Cobrado / total de la pareja')).toHaveTextContent('15,00 € / 30,00 €');

    rerender(<PairPayment registration={registration({ partnerPayment: { paid: true } })} onEdit={vi.fn()} />);
    expect(screen.getByTitle('Cobrado / total de la pareja')).toHaveTextContent('30,00 € / 30,00 €');
  });

  it('con withNames, cada uno con su nombre entero (dos compañeros pueden llamarse igual)', () => {
    render(
      <PairPayment
        registration={registration({ user: { name: 'Ana López' }, partner: { name: 'Ana Ruiz' } })}
        onEdit={vi.fn()}
        withNames
      />,
    );
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Ana López: Cobrado',
      'Ana Ruiz: Sin cobrar',
    ]);
  });

  it('con readOnly (sin permiso de caja) el estado de cada uno se ve, pero no es un botón ni abre el pago', () => {
    const onEdit = vi.fn();
    render(<PairPayment registration={registration()} onEdit={onEdit} readOnly />);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.getByText('Cobrado')).toBeInTheDocument();
    expect(screen.getByText('Sin cobrar')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Sin cobrar'));
    expect(onEdit).not.toHaveBeenCalled();
    // Lo pagado de la pareja sigue a la vista
    expect(screen.getByTitle('Cobrado / total de la pareja')).toHaveTextContent('15,00 € / 30,00 €');
  });
});

describe('PairPayment — en una rueda (por jugador)', () => {
  it('un suelto debe solo su mitad: pagado y total son los de un jugador, y el título no habla de la pareja', () => {
    render(<PairPayment registration={registration({ partnerId: null, partner: null, partnerPayment: null })} onEdit={vi.fn()} perPlayer />);
    expect(screen.getByTitle('Cobrado / total del jugador')).toHaveTextContent('15,00 € / 15,00 €');
    expect(screen.queryByTitle('Cobrado / total de la pareja')).toBeNull();
  });

  it('un suelto sin pagar: nada pagado de su mitad, no de la pareja entera', () => {
    render(<PairPayment registration={registration({ paid: false, partnerId: null, partner: null, partnerPayment: null })} onEdit={vi.fn()} perPlayer />);
    expect(screen.getByTitle('Cobrado / total del jugador')).toHaveTextContent('0,00 € / 15,00 €');
  });

  it('sin perPlayer (torneos), una inscripción sin compañero sigue diciendo «de la pareja»', () => {
    render(<PairPayment registration={registration({ partnerId: null, partner: null, partnerPayment: null })} onEdit={vi.fn()} />);
    expect(screen.getByTitle('Cobrado / total de la pareja')).toBeInTheDocument();
    expect(screen.queryByTitle('Cobrado / total del jugador')).toBeNull();
  });

  it('una pareja es como siempre: la mitad por cada jugador que ha pagado', () => {
    render(<PairPayment registration={registration()} onEdit={vi.fn()} perPlayer />);
    expect(screen.getByTitle('Cobrado / total de la pareja')).toHaveTextContent('15,00 € / 30,00 €');
  });
});

describe('PairPayment — a 0 € no se debe nada (O1)', () => {
  const free = (overrides: any = {}) =>
    registration({ category: { gender: 'F', level: '3a', price: 0 }, paid: false, partnerPayment: { paid: false }, ...overrides });

  it('sin ningún cobro, cada jugador sale «Gratis» en tono apagado, no «Sin cobrar» ni en ámbar', () => {
    render(<PairPayment registration={free()} onEdit={vi.fn()} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['Gratis', 'Gratis']);
    for (const b of buttons) {
      expect(b).toHaveClass('text-muted-foreground');
      expect(b).not.toHaveClass('text-yellow-400');
    }
    expect(screen.queryByText('Sin cobrar')).toBeNull();
    expect(screen.getByTitle('Cobrado / total de la pareja')).toHaveTextContent('0,00 € / 0,00 €');
  });

  it('cada «Gratis» sigue abriendo el pago de su jugador: el club puede cobrar algo igualmente', () => {
    const onEdit = vi.fn();
    render(<PairPayment registration={free()} onEdit={onEdit} />);
    const [titular, partner] = screen.getAllByText('Gratis');
    fireEvent.click(partner);
    expect(onEdit).toHaveBeenLastCalledWith('partner');
    fireEvent.click(titular);
    expect(onEdit).toHaveBeenLastCalledWith('titular');
  });

  it('con un cobro apuntado se ve como siempre: el que pagó, «Cobrado»; el otro, «Sin cobrar» en ámbar', () => {
    render(<PairPayment registration={free({ paid: true })} onEdit={vi.fn()} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['Cobrado', 'Sin cobrar']);
    expect(buttons[1]).toHaveClass('text-yellow-400');
    expect(screen.queryByText('Gratis')).toBeNull();
  });

  it('en las tarjetas del móvil (withNames) y sin permiso de caja (readOnly) también', () => {
    const { rerender } = render(<PairPayment registration={free()} onEdit={vi.fn()} withNames />);
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Ana López: Gratis', 'Bea Ruiz: Gratis']);

    rerender(<PairPayment registration={free()} onEdit={vi.fn()} readOnly />);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.getAllByText('Gratis')).toHaveLength(2);
    expect(screen.queryByText('Sin cobrar')).toBeNull();
  });

  it('en una rueda (perPlayer), un suelto a 0 € también sale «Gratis»', () => {
    render(<PairPayment registration={free({ partnerId: null, partner: null, partnerPayment: null })} onEdit={vi.fn()} perPlayer />);
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Gratis']);
    expect(screen.getByTitle('Cobrado / total del jugador')).toHaveTextContent('0,00 € / 0,00 €');
  });

  it('con precio, nadie pagado sigue «Sin cobrar» en ámbar', () => {
    render(<PairPayment registration={registration({ paid: false })} onEdit={vi.fn()} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['Sin cobrar', 'Sin cobrar']);
    for (const b of buttons) expect(b).toHaveClass('text-yellow-400');
  });
});
