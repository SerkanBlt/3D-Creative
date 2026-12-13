import { test, expect } from '@playwright/test';

test.use({ hasTouch: true });

test('2D planda dokunma, kaydırma ve iki parmakla yakınlaştırma', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('daire-planner-welcome-tour-v1', 'dismissed'));
  await page.goto('/');
  const data = { version: 4, floors: [{ x: 0, y: 0, z: 0, w: 5, d: 5 }], walls: [], objects: [], doors: [], windows: [], labels: [] };
  await page.getByLabel('Proje dosyası').setInputFiles({
    name: 'plan.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
  });
  await page.getByRole('button', { name: '2D Plan' }).tap();
  const box = (await page.locator('.viewport canvas').boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  const offset = Math.min(box.width, box.height) * .39;
  const session = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...positions: number[]) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: positions.map((dx, id) => ({ x: x + dx, y, id })) });
  const floor = page.locator('#project-panel .property-name-label');
  await page.touchscreen.tap(x, y);
  await expect(floor).toHaveText('Zemin 1');
  await page.touchscreen.tap(x + offset, y);
  await expect(floor).toHaveCount(0);
  await touch('touchStart', 0);
  await touch('touchMove', offset);
  await touch('touchEnd');
  await page.touchscreen.tap(x + offset, y);
  await expect(floor, 'Kaydırılan zemin parmağın altında olmalı').toHaveText('Zemin 1');
  await page.getByRole('button', { name: 'Ortala', exact: true }).tap();
  await page.touchscreen.tap(x + offset, y);
  await expect(floor).toHaveCount(0);
  await touch('touchStart', -45, 45);
  await touch('touchMove', -90, 90);
  await touch('touchEnd');
  await expect(floor).toHaveCount(0);
  await page.touchscreen.tap(x + offset, y);
  await expect(floor, 'Yakınlaştırılan zemin genişlemeli').toHaveText('Zemin 1');
  await page.getByRole('button', { name: 'Taşı', exact: true }).tap();
  const undo = page.getByRole('button', { name: 'Geri al', exact: true });
  await touch('touchStart', -90, 90);
  await touch('touchMove', -45, 45);
  await touch('touchEnd');
  await expect(undo).toBeDisabled();
  await touch('touchStart', 50);
  await touch('touchMove', 120);
  await touch('touchEnd');
  await expect(undo).toBeEnabled();
});
