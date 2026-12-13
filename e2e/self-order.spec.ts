import { expect, test } from '@playwright/test';
import { PASSWORD } from './password';
import { savedTrack } from './track-doc';
import { ShopMenu, ShopRequest, shopCrypto } from '../src/app/shop';

const START = '?emulator=127.0.0.1#/';
const FIRESTORE = 'http://127.0.0.1:8085/v1/projects/demo-pizza-queue/databases/(default)/documents';

/** The shop's document path, as the follow app finds it from the shop id. */
async function shopPath(shopId: string) {
  const crypto = await shopCrypto(shopId);
  return { crypto, path: `${FIRESTORE}/queues/${crypto.topic.slice(crypto.topic.lastIndexOf('/') + 1)}` };
}

/** The menu customers see, decrypted like the follow app does (null while there is none). */
async function savedShop(shopId: string): Promise<ShopMenu | null> {
  const { crypto, path } = await shopPath(shopId);
  const response = await fetch(path, { headers: { authorization: 'Bearer owner' } });
  if (!response.ok) return null;
  const data = (await response.json()).fields?.data?.stringValue;
  return typeof data === 'string' ? crypto.decrypt<ShopMenu>(data) : null;
}

/** A customer's order, as the follow app sends it. */
async function sendRequest(shopId: string, request: ShopRequest): Promise<void> {
  const { crypto, path } = await shopPath(shopId);
  const response = await fetch(`${path}/drafts/${request.orderId}`, {
    method: 'PATCH',
    headers: { authorization: 'Bearer owner', 'content-type': 'application/json' },
    body: JSON.stringify({ fields: { data: { stringValue: await crypto.encrypt(request) } } }),
  });
  expect(response.ok).toBe(true);
}

/** Customers' orders not taken in yet (taken-in ones are overwritten with a marker). */
async function requestCount(shopId: string): Promise<number> {
  const { crypto, path } = await shopPath(shopId);
  const response = await fetch(`${path}/drafts`, { headers: { authorization: 'Bearer owner' } });
  const docs: { fields: { data: { stringValue: string } } }[] = (await response.json()).documents ?? [];
  const requests = await Promise.all(docs.map((d) => crypto.decrypt<Partial<ShopRequest>>(d.fields.data.stringValue)));
  return requests.filter((r) => r?.orderId).length;
}

const newId = () => `c${Math.random().toString(36).slice(2, 11)}`;

test('customers order on their phone; staff see it to pay and mark it paid', async ({ page }) => {
  await page.goto(START);
  await page.getByLabel('Queue password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Start queue' }).click();
  await expect(page).toHaveURL(/#\/q\/\w+$/);

  // The host turns it on in Settings and gets the link and QR code for customers.
  await page.getByRole('navigation').getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByLabel('Most pizzas per customer order').fill('3');
  await page.getByLabel('Most pizzas per customer order').blur();
  await page.getByLabel('Customers can order on their phone').check();
  const link = await page.locator('.self-order-link .link-text').textContent();
  expect(link).toMatch(/#\/order\/[a-z0-9]{16}$/);
  await expect(page.locator('.self-order-link .qr svg')).toBeVisible();
  const shopId = link!.slice(link!.lastIndexOf('/') + 1);

  // The menu customers pick from is online, with the price.
  await expect.poll(() => savedShop(shopId).then((m) => m && { open: m.open, max: m.maxPerOrder })).toEqual({
    open: true,
    max: 3,
  });
  const menu = (await savedShop(shopId))!;
  expect(menu.pizzas.find((p) => p.name === 'Margherita')).toMatchObject({ price: 10, left: null });

  // A customer's order comes in: it goes to the kitchen, marked to pay.
  const orderId = newId();
  await sendRequest(shopId, {
    orderId,
    customer: 'Bram',
    note: '',
    pizzas: [{ name: 'Margherita', note: '' }, { name: 'Funghi', note: '' }],
    at: Date.now(),
  });
  await page.getByRole('navigation').getByRole('link', { name: 'Orders', exact: true }).click();
  await expect(page.locator('.unpaid-count')).toHaveText('1 to pay');
  await page.locator('.open-toggle').click();
  const card = page.locator('.open-orders .order', { hasText: 'Bram' });
  await expect(card.locator('.self-tag')).toBeVisible();
  await expect(card.locator('.pay-row.unpaid')).toContainText('To pay: €20.00');
  await expect.poll(() => savedTrack(orderId).then((t) => t?.['unpaid'])).toBe(20);
  await expect.poll(() => requestCount(shopId)).toBe(0);

  // Paid at the counter: the customer's page no longer asks for money.
  await card.getByRole('button', { name: 'Paid', exact: true }).click();
  await expect(card.locator('.pay-row.paid')).toContainText('Paid (€20.00)');
  await expect(page.locator('.unpaid-count')).toHaveCount(0);
  await expect.poll(() => savedTrack(orderId).then((t) => t && 'unpaid' in t)).toBe(false);

  // Too many pizzas at once (or one not on the menu): refused, and the customer is told.
  const tooMany = newId();
  await sendRequest(shopId, {
    orderId: tooMany,
    customer: 'Lies',
    note: '',
    pizzas: Array.from({ length: 4 }, () => ({ name: 'Margherita', note: '' })),
    at: Date.now(),
  });
  await expect.poll(() => savedTrack(tooMany).then((t) => t?.['status'])).toBe('refused');
  await expect(page.locator('.open-orders .order', { hasText: 'Lies' })).toHaveCount(0);

  // Turned off: the menu says so.
  await page.locator('.open-orders').getByRole('button', { name: /Close/ }).click();
  await page.getByRole('navigation').getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByLabel('Customers can order on their phone').uncheck();
  await expect.poll(() => savedShop(shopId).then((m) => m?.open)).toBe(false);
});
