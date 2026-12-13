import { expect, test } from '@playwright/test';
import { PASSWORD } from './password';

const START = '?emulator=127.0.0.1#/';

test('promo screen: pizzas, prices, about how long, and the code to order on your phone', async ({ page }) => {
  await page.goto(START);
  await page.getByLabel('Queue password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Start queue' }).click();
  await expect(page).toHaveURL(/#\/q\/\w+$/);
  const queueUrl = page.url();

  await page.getByRole('link', { name: /Promo screen/ }).click();
  await expect(page).toHaveURL(/#\/q\/\w+\/promo$/);
  const promo = page.locator('.promo');
  await expect(promo.locator('h1')).toHaveText('Pizza queue');
  await expect(promo.locator('.promo-menu li').first()).toContainText(/Margherita\s*€10\.00/);
  // A pizza now: prepare 3 + bake 8 + counter 2 minutes, rounded up to 5.
  await expect(promo.locator('.promo-wait')).toHaveText(/Ready in about\s*15 min/);
  // No staff controls, and no code until customers may order themselves.
  await expect(promo.getByRole('navigation')).toHaveCount(0);
  await expect(promo.locator('.promo-qr')).toHaveCount(0);
  await expect(promo.locator('.promo-off')).toBeVisible();

  await page.goto(`${queueUrl}/menu`);
  await page.getByLabel('Customers can order on their phone').check();
  const link = await page.locator('.self-order-link .link-text').textContent();
  await page.goto(`${queueUrl}/promo`);
  await expect(promo.locator('.promo-qr svg')).toBeVisible();
  await expect(promo.locator('.promo-qr')).toHaveAttribute('data-link', link!);
  await expect(promo.locator('.promo-link')).toHaveText(link!);
  await expect(promo.locator('.promo-call')).toHaveText('Order on your phone');
});
