import { QueueState, applyAction, normalizeState } from './models';
import { requestAction, shopMenu } from './shop';
import { orderTrack } from './tracking';

describe('customers ordering themselves', () => {
  const base: QueueState = {
    id: 'q',
    name: 'Napoli',
    nextNumber: 1,
    menu: [
      { name: 'Margherita', color: '#e53935', enabled: true, price: 9 },
      { name: 'Funghi', color: '#6d4c41', enabled: true, max: 1 },
      { name: 'Calzone', color: '#00acc1', enabled: false },
    ],
    timing: { prepareMinutes: 3, bakeMinutes: 8, counterMinutes: 2, ovens: 1, pizzasPerOven: 4, maxPizzas: 10, price: 10 },
    orders: [],
    soldCleared: 0,
    soldClearedByType: {},
    ovensOut: [],
    hostEpoch: 0,
    hostId: '',
  };
  const on = applyAction(base, { type: 'self-order', on: true, maxPerOrder: 3, id: 'shop0123456789ab' });
  const request = (pizzas: string[], orderId = 'order12345') =>
    requestAction({ orderId, customer: ' Bram ', note: '', pizzas: pizzas.map((name) => ({ name, note: '' })), at: 1 })!;

  it('is off until the host turns it on, and keeps its shop id after that', () => {
    expect(applyAction(base, request(['Margherita']))).toBe(base);
    expect(on.selfOrder).toEqual({ id: 'shop0123456789ab', on: true, maxPerOrder: 3 });
    const off = applyAction(on, { type: 'self-order', on: false, maxPerOrder: 3, id: 'anotherid0123456' });
    expect(off.selfOrder).toEqual({ id: 'shop0123456789ab', on: false, maxPerOrder: 3 });
    expect(applyAction(off, request(['Margherita']))).toBe(off);
    expect(normalizeState(off).selfOrder).toEqual(off.selfOrder);
  });

  it('adds a customer order as not paid, with the menu colors and prices', () => {
    const s = applyAction(on, request(['Margherita', 'Funghi']));
    const order = s.orders[0];
    expect(order).toMatchObject({ id: 'order12345', customer: 'Bram', self: true, unpaid: true, status: 'new' });
    expect(order.items.map((i) => [i.name, i.color, i.price])).toEqual([
      ['Margherita', '#e53935', 9],
      ['Funghi', '#6d4c41', 10],
    ]);
    expect(orderTrack(s, order, undefined).unpaid).toBe(19);
  });

  it('refuses pizzas not on the menu, too many at once, or more than are left', () => {
    expect(applyAction(on, request(['Calzone']))).toBe(on);
    expect(applyAction(on, request(['Hawaii']))).toBe(on);
    expect(applyAction(on, request(['Margherita', 'Margherita', 'Margherita', 'Margherita']))).toBe(on);
    expect(applyAction(on, request(['Funghi', 'Funghi']))).toBe(on);
  });

  it('lets staff mark it paid, and only customer orders', () => {
    let s = applyAction(on, request(['Margherita']));
    s = applyAction(s, { type: 'paid', id: 'order12345', paid: true });
    expect(s.orders[0].unpaid).toBe(false);
    expect(orderTrack(s, s.orders[0], undefined).unpaid).toBeUndefined();
    s = applyAction(s, { type: 'paid', id: 'order12345', paid: false });
    expect(s.orders[0].unpaid).toBe(true);
    const staff = applyAction(s, { type: 'add', id: 'staff1', customer: '', items: [{ name: 'Margherita', qty: 1, note: '', color: '#e53935' }], note: '' });
    expect(applyAction(staff, { type: 'paid', id: 'staff1', paid: true })).toBe(staff);
  });

  it('only accepts well-formed requests', () => {
    expect(requestAction(null)).toBeNull();
    expect(requestAction({ orderId: '../x', customer: '', note: '', pizzas: [{ name: 'Margherita', note: '' }], at: 1 })).toBeNull();
    expect(requestAction({ orderId: 'abcdefgh', customer: '', note: '', pizzas: [], at: 1 })).toBeNull();
    expect(request(['Margherita'])).toMatchObject({ type: 'add', self: true, items: [{ name: 'Margherita', qty: 1 }] });
  });

  it('shows customers only the pizzas on the menu, with prices and what is left', () => {
    const menu = shopMenu(applyAction(on, request(['Funghi'])));
    expect(menu).toMatchObject({ shop: 'Napoli', open: true, maxPerOrder: 3, left: 9 });
    expect(menu.pizzas).toEqual([
      { name: 'Margherita', color: '#e53935', price: 9, left: null },
      { name: 'Funghi', color: '#6d4c41', price: 10, left: 0 },
    ]);
  });
});
