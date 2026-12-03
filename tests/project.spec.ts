import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test('sentetik projeyi açar, Orbit görünümünü çizer ve V7 dosyasını indirir', async ({ page }) => {
  const pageErrors: Error[] = [];
  page.on('pageerror', error => pageErrors.push(error));
  await page.goto('/');
  await page.getByLabel('Proje dosyası').setInputFiles('tests/fixtures/sentetik-plan.json');
  await expect(page.getByRole('heading', { name: 'sentetik-plan' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mobilyalar 1' })).toBeVisible();
  await expect(page.getByRole('button', { name: '2D Plan' })).toHaveAttribute('aria-pressed', 'true');
  const canvas = page.locator('canvas');
  await expect(canvas).toBeVisible();
  const plan = await canvas.screenshot();
  await page.getByRole('button', { name: '3D Orbit' }).click();
  const beforeOrbit = await canvas.screenshot();
  expect(beforeOrbit.equals(plan)).toBe(false);
  const bounds = (await canvas.boundingBox())!;
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 85, y - 30, { steps: 8 });
  await page.mouse.up();
  expect((await canvas.screenshot()).equals(beforeOrbit)).toBe(false);
  expect(pageErrors).toEqual([]);
  await expect(page.getByRole('alert')).toHaveCount(0);

  const pendingDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'V7 JSON indir' }).click();
  const download = await pendingDownload;
  expect(download.suggestedFilename()).toBe('sentetik-plan-v7.json');
  const contents = await readFile((await download.path())!);
  expect(JSON.parse(contents.toString())).toMatchObject({
    version: 7, units: 'm', format: 'daire-project', view: { is2D: false },
  });
  await page.getByLabel('Proje dosyası').setInputFiles({
    name: download.suggestedFilename(), mimeType: 'application/json', buffer: contents,
  });
  await expect(page.getByRole('heading', { name: 'sentetik-plan-v7' })).toBeVisible();
});

test('bozuk dosya açık sahneyi değiştirmez', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Proje dosyası').setInputFiles({
    name: 'bozuk.json', mimeType: 'application/json', buffer: Buffer.from('{"version":4}'),
  });
  await expect(page.getByRole('alert')).toContainText('Proje açılamadı.');
  await expect(page.getByRole('heading', { name: 'Yeni proje' })).toBeVisible();
});


test('mobilya seçimini, düzenlemeyi, geri almayı ve silmeyi tamamlar', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Mobilya ekle' }).click();
  const item = page.getByRole('button', { name: 'Mobilya 1', exact: true });
  await expect(item).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '2D Plan' }).click();
  await page.locator('canvas').click({ position: { x: 25, y: 140 } });
  await expect(item).toHaveAttribute('aria-pressed', 'false');
  await page.locator('canvas').click();
  await expect(item).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('X konumu (m)').fill('0.13');
  await page.getByLabel('Genişlik (m)').fill('1.4');
  await page.getByRole('button', { name: 'Uygula' }).click();
  await expect(page.getByLabel('X konumu (m)')).toHaveValue('0.15');
  await expect(page.getByLabel('Genişlik (m)')).toHaveValue('1.4');
  await page.getByRole('button', { name: 'Geri al' }).click();
  await expect(page.getByLabel('Genişlik (m)')).toHaveValue('1');
  await page.getByRole('button', { name: 'Yinele' }).click();
  await expect(page.getByLabel('Genişlik (m)')).toHaveValue('1.4');
  await page.getByRole('button', { name: 'Mobilyayı sil' }).click();
  await expect(item).toHaveCount(0);
});

test('duvara pencere ekler, duvarı taşır ve işlemi geri alır', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Zemin ekle' }).click();
  await expect(page.getByRole('button', { name: 'Zemin 1', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Duvar ekle' }).click();
  await page.getByRole('button', { name: 'Pencere ekle' }).click();
  await page.getByLabel('Duvar boyunca mesafe (m)').fill('0.75');
  await page.getByRole('button', { name: 'Uygula' }).click();
  await page.getByRole('button', { name: 'Duvar 1', exact: true }).click();
  await page.getByLabel('X konumu (m)').fill('2');
  await page.getByRole('button', { name: 'Uygula' }).click();
  const pendingDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'V7 JSON indir' }).click();
  const download = await pendingDownload;
  const project = JSON.parse(await readFile((await download.path())!, 'utf8'));
  expect(project.windows[0]).toMatchObject({ x: 2.75, offset: .75, hostId: project.walls[0].id });
  await page.getByRole('button', { name: 'Geri al' }).click();
  await expect(page.getByLabel('X konumu (m)')).toHaveValue('0');
  await page.getByRole('button', { name: 'Kapı ekle' }).click();
  await page.getByLabel('Kapı açık').check();
  await page.getByRole('button', { name: 'Uygula' }).click();
  await expect(page.getByLabel('Kapı açık')).toBeChecked();
});
