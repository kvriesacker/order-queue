import {
  DEFAULT_MAX_PER_ORDER, MAX_PER_ORDER, NewOrderItem, QueueAction, QueueState, pizzasLeft, priceOf, typeLeft,
} from './models';
import { QueueCrypto } from './queue-crypto';

/**
 * Customers ordering for themselves, in the follow app (repository order-follow, which has its
 * own copy of these types: keep the two in step).
 *
 * The host turns it on in Settings, which gives the queue a shop id. The shop link
 * (follow app, #/order/<shop id>) only holds that id: it never gives the queue key. Staff
 * devices publish the menu customers can pick from in queues/<hash>, encrypted with a key from the
 * shop id; customers drop their order in queues/<hash>/drafts/<order id>; any open staff device takes it
 * into the queue (checking the menu, limits and prices itself), marked as not paid yet.
 *
 * Those paths are the ones the Firestore rules already allow for a queue and its order points'
 * drafts (a hash that is no real queue's), so this works without new rules: Koen could only
 * reach the Firebase console from an iPhone, where the rules editor doesn't work.
 */

/** What the customer's order page shows. */
export interface ShopMenu {
  shop: string;
  lang: 'nl' | 'en';
  /** Whether customers can order right now. */
  open: boolean;
  /** Most pizzas in one order from a customer. */
  maxPerOrder: number;
  /** Pizzas left in total, or null without a limit. */
  left: number | null;
  pizzas: ShopPizza[];
}

export interface ShopPizza {
  name: string;
  color: string;
  /** Price in euros (0: the shop shows no prices). */
  price: number;
  /** How many can still be ordered, or null without a limit. */
  left: number | null;
}

/** A customer's order, as they send it. */
export interface ShopRequest {
  /** The id the order gets: the customer follows it with that id. */
  orderId: string;
  customer: string;
  note: string;
  pizzas: { name: string; note: string }[];
  at: number;
}

export function shopCrypto(shopId: string): Promise<QueueCrypto> {
  return QueueCrypto.forQueue(`shop:${shopId}`);
}

/** The menu as customers can order from it now. */
export function shopMenu(state: QueueState): ShopMenu {
  const self = state.selfOrder;
  return {
    shop: state.name,
    lang: state.lang ?? 'nl',
    open: !!self?.on,
    maxPerOrder: self?.maxPerOrder ?? DEFAULT_MAX_PER_ORDER,
    left: pizzasLeft(state),
    pizzas: state.menu
      .filter((m) => m.enabled)
      .map((m) => ({ name: m.name, color: m.color, price: priceOf(state, m.name), left: typeLeft(state, m.name) })),
  };
}

/** Order ids look like the app's own: letters and digits. */
const ORDER_ID = /^[a-z0-9]{6,24}$/;

/** The order to add for a customer's request, or null when the request isn't valid. */
export function requestAction(req: ShopRequest | null): Extract<QueueAction, { type: 'add' }> | null {
  if (!req || typeof req !== 'object' || typeof req.orderId !== 'string' || !ORDER_ID.test(req.orderId)) return null;
  if (!Array.isArray(req.pizzas) || !req.pizzas.length || req.pizzas.length > MAX_PER_ORDER) return null;
  const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const items: NewOrderItem[] = req.pizzas.map((p) => ({
    name: text(p?.name, 60),
    qty: 1,
    note: text(p?.note, 120),
    color: '',
  }));
  if (items.some((i) => !i.name)) return null;
  return {
    type: 'add',
    id: req.orderId,
    customer: text(req.customer, 40),
    items,
    note: text(req.note, 200),
    self: true,
  };
}
