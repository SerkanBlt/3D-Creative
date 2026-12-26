import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }, testInfo) => {
  if (!testInfo.title.startsWith('tanıtım ')) {
    await page.addInitScript(() => localStorage.setItem('daire-planner-welcome-tour-v1', 'dismissed'));
  }
});

async function showPanel(page: Page, name: 'Yeni Malzeme' | 'Sahne İçeriği') {
  const button = page.getByRole('button', { name, exact: true });
  if (await button.getAttribute('aria-expanded') !== 'true') await button.click();
}

async function downloadProject(page: Page) {
  await page.evaluate(() => Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }));
  await page.getByRole('button', { name: 'Farklı Kaydet' }).click();
  await page.getByRole('button', { name: 'İndir', exact: true }).click();
}

async function deselectScene(page: Page) {
  await page.keyboard.press('Escape');
  await page.locator('canvas').click({ position: { x: 20, y: 110 } });
  await expect(page.getByRole('heading', { name: 'Sahne' })).toBeVisible();
}

async function showShapes(page: Page) {
  await showPanel(page, 'Yeni Malzeme');
  const shapes = page.locator('#new-material-panel details').filter({ hasText: 'Şekiller' });
  if (await shapes.getAttribute('open') === null) await shapes.locator('summary').click();
}
test('sentetik projeyi açar, Orbit görünümünü çizer ve V7 dosyasını indirir', async ({ page }) => {
  const pageErrors: Error[] = [];
  page.on('pageerror', error => pageErrors.push(error));
  await page.goto('/');
  await page.getByLabel('Proje dosyası').setInputFiles('tests/fixtures/sentetik-plan.json');
  await expect(page.getByRole('heading', { name: 'sentetik-plan' })).toBeVisible();
  await showPanel(page, 'Sahne İçeriği');
  await expect(page.getByRole('heading', { name: 'Mobilyalar 1' })).toBeVisible();
  await page.keyboard.press('Escape');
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
  await downloadProject(page);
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
  await showShapes(page);
  await page.getByRole('button', { name: 'Kutu ekle' }).click();
  const item = page.getByRole('button', { name: 'Kutu 1', exact: true });
  await showPanel(page, 'Sahne İçeriği');
  await expect(item).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '2D Plan' }).click();
  await page.locator('canvas').click({ position: { x: 25, y: 140 } });
  await showPanel(page, 'Sahne İçeriği');
  await expect(item).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Escape');
  await page.locator('canvas').click();
  await showPanel(page, 'Sahne İçeriği');
  await expect(item).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('X konumu (m)').fill('0.13');
  await page.getByLabel('Genişlik (m)').fill('1.4');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('X konumu (m)')).toHaveValue('0.15');
  await expect(page.getByLabel('Genişlik (m)')).toHaveValue('1.40');
  await page.getByRole('button', { name: 'Geri al' }).click();
  await expect(page.getByLabel('Genişlik (m)')).toHaveValue('1.00');
  await page.getByRole('button', { name: 'Yinele' }).click();
  await expect(page.getByLabel('Genişlik (m)')).toHaveValue('1.40');
  await page.getByRole('button', { name: 'Mobilyayı sil' }).click();
  await showPanel(page, 'Sahne İçeriği');
  await expect(item).toHaveCount(0);
});

test('duvara pencere ekler, duvarı taşır ve işlemi geri alır', async ({ page }) => {
  await page.goto('/');
  await showPanel(page, 'Yeni Malzeme');
  await page.getByRole('button', { name: 'Zemin ekle' }).click();
  await showPanel(page, 'Sahne İçeriği');
  await expect(page.getByRole('button', { name: 'Zemin 1', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await showPanel(page, 'Yeni Malzeme');
  await page.getByRole('button', { name: 'Duvar ekle' }).click();
  await showPanel(page, 'Yeni Malzeme');
  await page.getByRole('button', { name: 'Pencere ekle' }).click();
  await page.getByLabel('Duvar boyunca mesafe (m)').fill('0.75');
  await page.keyboard.press('Enter');
  await showPanel(page, 'Sahne İçeriği');
  await page.getByRole('button', { name: 'Duvar 1', exact: true }).click();
  await page.getByLabel('X konumu (m)').fill('2');
  await page.keyboard.press('Enter');
  const pendingDownload = page.waitForEvent('download');
  await downloadProject(page);
  const download = await pendingDownload;
  const project = JSON.parse(await readFile((await download.path())!, 'utf8'));
  expect(project.windows[0]).toMatchObject({ x: 2.75, offset: .75, hostId: project.walls[0].id });
  await page.getByRole('button', { name: 'Geri al' }).click();
  await expect(page.getByLabel('X konumu (m)')).toHaveValue('0.00');
  await showPanel(page, 'Yeni Malzeme');
  await page.getByRole('button', { name: 'Kapı ekle' }).click();
  await page.getByLabel('Kapı açık').check();
  await expect(page.getByLabel('Kapı açık')).toBeChecked();
});

test('ikonlu araçlar erişilebilir kalır ve malzeme değişikliği geri alınabilir', async ({ page }) => {
  await page.goto('/');
  await showShapes(page);
  const add = page.getByRole('button', { name: 'Kutu ekle' });
  await expect(add.locator('svg')).toHaveCount(1);
  await expect(add).toHaveAttribute('title', 'Kutu ekle');
  await add.click();
  await expect(page.locator('summary').filter({ hasText: 'Malzeme' })).toBeVisible();
  await page.getByLabel('Renk', { exact: true }).fill('#b62f45');
  const changed = page.getByRole('button', { name: 'Kutu 1', exact: true }).locator('svg');
  await showPanel(page, 'Sahne İçeriği');
  await expect(changed).toHaveCSS('color', 'rgb(182, 47, 69)');
  await page.getByRole('button', { name: 'Geri al' }).click();
  await expect(page.getByLabel('Renk', { exact: true })).toHaveValue('#668975');
  await showPanel(page, 'Yeni Malzeme');
  await page.getByRole('button', { name: 'Zemin ekle' }).click();
  await page.getByLabel('Yüzey', { exact: true }).selectOption('tile');
  const pendingDownload = page.waitForEvent('download');
  await downloadProject(page);
  const download = await pendingDownload;
  const project = JSON.parse(await readFile((await download.path())!, 'utf8'));
  expect(project.floors[0]).toMatchObject({ surface: 'tile' });
});

test('2D ve Orbit sahnelerinde sürükleme tek adımda geri alınır ve Esc ile iptal edilir', async ({ page }) => {
  await page.goto('/');
  await showShapes(page);
  await page.getByRole('button', { name: 'Kutu ekle' }).click();
  await page.getByRole('button', { name: '2D Plan' }).click();
  const move = page.getByRole('button', { name: 'Taşı', exact: true });
  await move.click();
  await expect(move).toHaveAttribute('aria-pressed', 'true');

  async function dragFromCenter(dx: number, dy: number, cancel = false) {
    const bounds = (await page.locator('canvas').boundingBox())!;
    const x = bounds.x + bounds.width / 2;
    const y = bounds.y + bounds.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 6 });
    if (cancel) await page.keyboard.press('Escape');
    await page.mouse.up();
  }

  const x = page.getByLabel('X konumu (m)');
  const y = page.getByLabel('Y konumu (m)');
  const undo = page.getByRole('button', { name: 'Geri al' });
  await dragFromCenter(84, 22);
  await expect(x).not.toHaveValue('0.00');
  const coordinate = Number(await x.inputValue());
  expect(coordinate * 20).toBeCloseTo(Math.round(coordinate * 20));
  await undo.click();
  await expect(x).toHaveValue('0.00');
  await expect(y).toHaveValue('0.00');

  await page.keyboard.down('Control');
  await dragFromCenter(27, 0);
  await page.keyboard.up('Control');
  const unaligned = Number(await x.inputValue());
  expect(unaligned).toBeGreaterThan(0);
  expect(Math.abs(unaligned * 20 - Math.round(unaligned * 20))).toBeGreaterThan(.01);
  await undo.click();
  await expect(x).toHaveValue('0.00');

  await page.getByRole('button', { name: '3D Orbit' }).click();
  await dragFromCenter(75, 15, true);
  await expect(x).toHaveValue('0.00');
  await expect(y).toHaveValue('0.00');
  await dragFromCenter(75, 15);
  await expect(x).not.toHaveValue('0.00');
  await undo.click();
  await expect(x).toHaveValue('0.00');
});

test('3D gölge anahtarı zemindeki aydınlatmayı değiştirir', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Realistic', exact: true }).click();
  await showPanel(page, 'Yeni Malzeme');
  await page.getByRole('button', { name: 'Zemin ekle' }).click();
  await showShapes(page);
  await page.getByRole('button', { name: 'Kutu ekle' }).click();
  await page.getByRole('button', { name: 'Ortala' }).click();
  await deselectScene(page);
  const shadows = page.getByRole('checkbox', { name: 'Gölgeleri göster' });
  await expect(shadows).toBeChecked();
  const canvas = page.locator('canvas');
  const imageOptions = { style: '.toolbar { visibility: hidden; }' };
  const withShadows = await canvas.screenshot(imageOptions);
  await shadows.uncheck();
  await expect(shadows).not.toBeChecked();
  expect((await canvas.screenshot(imageOptions)).equals(withShadows)).toBe(false);
  await page.getByRole('button', { name: '2D Plan' }).click();
  await expect(shadows).toBeDisabled();
});

test('katalogdan seçilen modeli boyutlandırır, taşır ve JSON kaydını yeniden açar', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '2D Plan' }).click();
  await showPanel(page, 'Yeni Malzeme');
  await page.locator('#new-material-panel summary').filter({ hasText: 'Mobilya kataloğu' }).click();
  await page.getByRole('button', { name: 'Koltuk ekle', exact: true }).dragTo(page.locator('canvas'));
  const item = page.getByRole('button', { name: 'Koltuk 1', exact: true });
  await showPanel(page, 'Sahne İçeriği');
  await expect(item).toHaveAttribute('aria-pressed', 'true');
  const width = page.getByLabel('Genişlik (m)');
  await expect(width).toHaveValue('2.05');
  await width.fill('2.4');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: '2D Plan' }).click();
  await page.getByRole('button', { name: 'Taşı', exact: true }).click();
  const bounds = (await page.locator('canvas').boundingBox())!;
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 63, y + 22, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByLabel('X konumu (m)')).not.toHaveValue('0.00');
  await page.getByRole('button', { name: '3D Orbit' }).click();

  const pendingDownload = page.waitForEvent('download');
  await downloadProject(page);
  const download = await pendingDownload;
  const buffer = await readFile((await download.path())!);
  expect(JSON.parse(buffer.toString()).objects[0]).toMatchObject({ model: 'sofa', w: 2.4 });
  await page.getByLabel('Proje dosyası').setInputFiles({
    name: download.suggestedFilename(), mimeType: 'application/json', buffer,
  });
  await showPanel(page, 'Sahne İçeriği');
  await item.click();
  await expect(width).toHaveValue('2.40');
});

test('uçuş duvarda durur ve kaydedilen rota zaman çizelgesinde oynatılır', async ({ page }) => {
  await page.goto('/');
  const project = {
    version: 4, units: 'm', objects: [], floors: [{ x: 0, y: 0, w: 4, d: 3 }],
    walls: [{ id: -1, x: 0, y: .9, w: 4, d: .15, h: 2.6 }], windows: [], doors: [], labels: [],
    view: { wh: 2.6, is2D: false },
  };
  await page.getByLabel('Proje dosyası').setInputFiles({
    name: 'uçuş-test.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(page.getByRole('heading', { name: 'uçuş-test' })).toBeVisible();
  await page.getByRole('button', { name: 'Uçuş', exact: true }).click();
  const timeline = page.getByRole('slider', { name: 'Uçuş zaman çizelgesi' });
  await page.getByRole('button', { name: 'Kaydı başlat' }).click();
  await page.keyboard.down('ArrowUp');
  await expect.poll(async () => Number(await timeline.inputValue())).toBeGreaterThan(720);
  await page.keyboard.up('ArrowUp');
  await page.getByRole('button', { name: 'Kaydı durdur' }).click();
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Uçuş kaydını indir' }).click();
  const download = await pending;
  const buffer = await readFile((await download.path())!);
  const route = JSON.parse(buffer.toString());
  expect(route.format).toBe('daire-camera-route');
  expect(route.frames[0].z).toBe(1.5);
  expect(route.frames.at(-1).z).toBeGreaterThanOrEqual(1.21);
  expect(route.frames.at(-1).z).toBeLessThan(1.35);
  await page.getByLabel('Uçuş kayıt dosyası').setInputFiles({
    name: 'rota.json', mimeType: 'application/json', buffer,
  });
  await expect(timeline).toHaveValue('0');
  await page.getByRole('button', { name: 'Oynat', exact: true }).click();
  await expect.poll(async () => Number(await timeline.inputValue())).toBeGreaterThan(40);
  await page.getByRole('button', { name: 'Duraklat' }).click();
  await timeline.fill('150');
  await expect(timeline).toHaveValue('150');
  await page.locator('canvas').focus();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: '3D Orbit' })).toHaveAttribute('aria-pressed', 'true');
});

test('kapı ve pencere açık durumları sahneye ve proje kaydına uygulanır', async ({ page }) => {
  await page.goto('/');
  await showPanel(page, 'Yeni Malzeme');
  await page.getByRole('button', { name: 'Pencere ekle' }).click();
  await page.getByRole('button', { name: 'Ortala' }).click();
  const canvas = page.locator('canvas');
  const windowClosed = await canvas.screenshot();
  await page.getByLabel('Pencere açık').check();
  await expect.poll(async () => (await canvas.screenshot()).equals(windowClosed)).toBe(false);
  await showPanel(page, 'Yeni Malzeme');
  await page.getByRole('button', { name: 'Kapı ekle' }).click();
  await page.getByLabel('Kapı açık').check();
  const pending = page.waitForEvent('download');
  await downloadProject(page);
  const download = await pending;
  const project = JSON.parse(await readFile((await download.path())!, 'utf8'));
  expect(project.windows[0].isOpen).toBe(true);
  expect(project.doors[0].isOpen).toBe(true);
});

test('dönüşüm tutamaçları kenarı, açıyı ve kotu düzenler; kısayollar geri alır ve yineler', async ({ page }) => {
  await page.goto('/');
  await showShapes(page);
  await page.getByRole('button', { name: 'Kutu ekle' }).click();
  await page.getByRole('button', { name: '2D Plan' }).click();
  await page.getByRole('button', { name: 'Dönüştür', exact: true }).click();
  const handle = page.getByRole('button', { name: 'Sağ kenarı boyutlandır' });
  const box = (await handle.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 52, y, { steps: 6 });
  await page.mouse.up();
  const width = page.getByLabel('Genişlik (m)');
  expect(Number(await width.inputValue())).toBeGreaterThan(1);
  await page.getByRole('button', { name: 'Döndür', exact: true }).press('ArrowRight');
  await expect(page.getByLabel('Dönüş (°)')).toHaveValue('15.00');
  await page.getByRole('button', { name: 'Yukarı veya aşağı taşı' }).press('ArrowUp');
  const z = page.getByLabel('Z konumu (m)');
  await expect(z).toHaveValue('0.05');
  await page.keyboard.press('Control+z');
  await expect(z).toHaveValue('0.00');
  await page.keyboard.press('Control+y');
  await expect(z).toHaveValue('0.05');
  await page.getByRole('button', { name: '3D Orbit' }).click();
  const liftHandle = page.getByRole('button', { name: 'Yukarı veya aşağı taşı' });
  await liftHandle.hover();
  const lift = (await liftHandle.boundingBox())!;
  await page.mouse.move(lift.x + lift.width / 2, lift.y + lift.height / 2);
  await page.mouse.down();
  await page.mouse.move(lift.x + lift.width / 2, lift.y + lift.height / 2 - 60, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => Number(await z.inputValue())).toBeGreaterThan(.05);
});

test('türe göre kaplama seçer ve Farklı Kaydet ile adlandırılmış bir JSON indirir', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }));
  await page.goto('/');
  await showShapes(page);
  await page.getByRole('button', { name: 'Kutu ekle' }).click();
  const covering = page.getByLabel('Kaplama', { exact: true });
  await covering.selectOption('fabric');
  await showPanel(page, 'Yeni Malzeme');
  await page.getByRole('button', { name: 'Duvar ekle' }).click();
  await expect(covering.locator('option[value="fabric"]')).toHaveCount(0);
  await covering.selectOption('brick');
  await showPanel(page, 'Yeni Malzeme');
  await page.getByRole('button', { name: 'Pencere ekle' }).click();
  await covering.selectOption('frosted');
  await page.getByRole('button', { name: 'Farklı Kaydet' }).click();
  await page.getByLabel('Dosya adı', { exact: true }).fill('deneme.json');
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'İndir', exact: true }).click();
  const saved = await pending;
  expect(saved.suggestedFilename()).toBe('deneme.json');
  const project = JSON.parse(await readFile((await saved.path())!, 'utf8'));
  expect(project.objects[0].covering).toBe('fabric');
  expect(project.walls[0].covering).toBe('brick');
  expect(project.windows[0].covering).toBe('frosted');
});

test('Kaydet sonraki değişiklikleri seçilmiş dosyaya tekrar yazar', async ({ page }) => {
  await page.addInitScript(() => {
    const mock = { pickCount: 0, writes: [] as string[] };
    Object.defineProperty(window, 'saveTest', { value: mock });
    Object.defineProperty(window, 'showSaveFilePicker', { configurable: true, value: async () => {
      mock.pickCount += 1;
      return {
        name: 'plan.json',
        createWritable: async () => ({
          write: async (contents: string) => { mock.writes.push(contents); },
          close: async () => {},
          abort: async () => {},
        }),
      };
    } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Kaydet', exact: true }).click();
  const stage = page.getByRole('region', { name: 'Görünüm' });
  await expect(stage.getByRole('status')).toContainText('Proje kaydedildi');
  await showShapes(page);
  await page.getByRole('button', { name: 'Kutu ekle' }).click();
  await page.getByRole('button', { name: 'Kaydet', exact: true }).click();
  const read = () => page.evaluate(() => (window as unknown as { saveTest: { pickCount: number; writes: string[] } }).saveTest);
  await expect.poll(async () => (await read()).writes.length).toBe(2);
  const result = await read();
  expect(result.pickCount).toBe(1);
  expect(JSON.parse(result.writes[0]).objects).toHaveLength(0);
  expect(JSON.parse(result.writes[1]).objects).toHaveLength(1);

  const newScene = page.locator('.workspace > header').getByRole('button', { name: 'Yeni sahne' });
  await newScene.click();
  await page.getByRole('button', { name: 'Vazgeç' }).click();
  await expect(page.getByLabel('Genişlik (m)')).toBeVisible();
  await expect(newScene).toBeEnabled();
  await newScene.click();
  await page.locator('.app-dialog').getByRole('button', { name: 'Yeni sahne' }).click();
  await expect(stage.getByRole('status')).toHaveText('Yeni sahne oluşturuldu.');
  await expect(page.getByRole('heading', { name: 'Yeni proje' })).toBeVisible();
  await expect(page.getByLabel('Genişlik (m)')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Geri al' })).toBeDisabled();
  await page.getByRole('button', { name: 'Kaydet', exact: true }).click();
  await expect.poll(async () => (await read()).writes.length).toBe(3);
  expect((await read()).pickCount).toBe(2);
  expect(JSON.parse((await read()).writes[2]).objects).toHaveLength(0);
  await expect(stage.getByRole('status')).toHaveText('Proje kaydedildi.');
  await expect(stage.getByRole('status')).toBeHidden({ timeout: 6500 });
});

test('güneş yönü gölgeyi değiştirir ve sağ panel sahneye yer açar', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Realistic', exact: true }).click();
  await showPanel(page, 'Yeni Malzeme');
  await page.getByRole('button', { name: 'Zemin ekle' }).click();
  await showShapes(page);
  await page.getByRole('button', { name: 'Kutu ekle' }).click();
  await page.getByRole('button', { name: 'Ortala' }).click();
  const canvas = page.locator('canvas');
  await deselectScene(page);
  const toolbar = page.getByRole('group', { name: 'Görünüm araçları' });
  const options = { style: '.toolbar, .alignment-controls { visibility: hidden; }' };
  await page.mouse.move(1, 1);
  await page.getByRole('heading', { name: 'Yeni proje' }).click();
  await expect(toolbar).toHaveCSS('opacity', '0.55');
  const initial = await canvas.screenshot(options);
  await toolbar.hover();
  await expect(toolbar).toHaveCSS('opacity', '1');
  const angle = page.getByRole('slider', { name: 'Gölge yönü' });
  await expect(angle).toBeVisible();
  await angle.fill('72');
  await expect.poll(async () => (await canvas.screenshot(options)).equals(initial)).toBe(false);
  const before = (await canvas.boundingBox())!.width;
  await page.getByRole('button', { name: 'Sağ paneli gizle' }).click();
  await expect(page.getByRole('complementary', { name: 'Proje özeti' })).toHaveCount(0);
  expect((await canvas.boundingBox())!.width).toBeGreaterThan(before);
  await page.getByRole('button', { name: 'Sağ paneli göster' }).click();
  await expect(page.getByRole('complementary', { name: 'Proje özeti' })).toBeVisible();
});

test('kapı ve pencereyi aynı yöntemle açar, dolap ve yatak modellerini ayarlar', async ({ page }) => {
  await page.goto('/');
  await showPanel(page, 'Yeni Malzeme');
  await page.getByRole('button', { name: 'Kapı ekle' }).click();
  await expect(page.getByLabel('Açılma biçimi')).toHaveValue('sliding');
  await page.getByRole('button', { name: 'Kapıyı aç' }).click();
  await expect(page.getByLabel('Kapı açık')).toBeChecked();
  await page.getByRole('button', { name: 'Kapıyı kapat' }).click();
  await expect(page.getByLabel('Kapı açık')).not.toBeChecked();
  await showPanel(page, 'Yeni Malzeme');
  await page.getByRole('button', { name: 'Pencere ekle' }).click();
  await page.getByRole('button', { name: 'Pencereyi aç' }).click();
  await expect(page.getByLabel('Pencere açık')).toBeChecked();

  await showPanel(page, 'Yeni Malzeme');
  await page.locator('#new-material-panel summary').filter({ hasText: 'Mobilya kataloğu' }).click();
  await page.getByRole('button', { name: 'Dolap ekle' }).dragTo(page.locator('canvas'));
  await page.getByLabel('Dolap kapı sayısı').selectOption('3');
  await page.getByRole('button', { name: 'Dolap kapılarını aç' }).click();
  await expect(page.getByRole('button', { name: 'Dolap kapılarını kapat' })).toBeVisible();
  await showPanel(page, 'Yeni Malzeme');
  await page.getByRole('button', { name: 'Yatak ekle' }).dragTo(page.locator('canvas'));
  await page.getByLabel('Yatak türü').selectOption('single');
  await expect(page.getByLabel('Genişlik (m)')).toHaveValue('0.90');

  await page.getByRole('button', { name: '2D Plan' }).click();
  await page.getByRole('button', { name: 'Taşı', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Döndür', exact: true })).toBeVisible();
  await deselectScene(page);
  await expect(page.getByRole('checkbox', { name: 'Snap · 5 cm' })).toBeChecked();
  await page.getByRole('checkbox', { name: 'Cling', exact: true }).check();
});

test('seçilen duvara kapı yerleştirir ve parametrik pencereyi kaydeder', async ({ page }) => {
  await page.goto('/');
  await showPanel(page, 'Yeni Malzeme');
  await page.getByRole('button', { name: 'Duvar ekle' }).click();
  await showPanel(page, 'Yeni Malzeme');
  await page.getByRole('button', { name: 'Kapı ekle' }).click();
  await expect(page.getByLabel('Duvar boyunca mesafe (m)')).toHaveValue('0.00');
  await showPanel(page, 'Sahne İçeriği');
  await page.getByRole('button', { name: 'Duvar 1', exact: true }).click();
  await showPanel(page, 'Yeni Malzeme');
  await page.getByRole('button', { name: 'Pencere ekle' }).click();
  await page.getByLabel('Açılma biçimi').selectOption('hinged');
  await page.getByLabel('Satır sayısı').selectOption('2');
  await page.getByLabel('Sütun sayısı').selectOption('3');
  await page.getByLabel('Satır 1 oranı').fill('2');
  await page.getByLabel('Sütun 2 oranı').fill('3');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Pencereyi aç' }).click();
  const pending = page.waitForEvent('download');
  await downloadProject(page);
  const download = await pending;
  const project = JSON.parse(await readFile((await download.path())!, 'utf8'));
  expect(project.doors[0]).toMatchObject({ hostId: project.walls[0].id, offset: 0 });
  expect(project.windows[0]).toMatchObject({ hostId: project.walls[0].id, motion: 'hinged', isOpen: true,
    grid: { rows: [2, 1], columns: [1, 3, 1] } });
});

test('beyaz eşya ve banyo öğelerini Shift ile seçer, birlikte taşır ve tek işlemde geri alır', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '2D Plan' }).click();
  async function savedObjects() {
    const pending = page.waitForEvent('download');
    await downloadProject(page);
    const download = await pending;
    return JSON.parse(await readFile((await download.path())!, 'utf8')).objects;
  }

  await showPanel(page, 'Yeni Malzeme');
  await page.locator('#new-material-panel summary').filter({ hasText: 'Beyaz eşya ve elektronik' }).click();
  await page.getByRole('button', { name: 'Buzdolabı ekle' }).dragTo(page.locator('canvas'));
  await showPanel(page, 'Yeni Malzeme');
  await page.locator('#new-material-panel summary').filter({ hasText: 'Banyo kataloğu' }).click();
  await page.getByRole('button', { name: 'Lavabo ekle' }).dragTo(page.locator('canvas'));
  await showPanel(page, 'Sahne İçeriği');
  await page.getByRole('button', { name: 'Buzdolabı 1', exact: true }).click({ modifiers: ['Shift'] });
  await expect(page.getByText('2 öğe seçili', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '2D Plan' }).click();
  await page.getByRole('button', { name: 'Taşı', exact: true }).click();
  const beforeMove = await savedObjects();
  const bounds = (await page.locator('canvas').boundingBox())!;
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 80, y + 25, { steps: 7 });
  await page.mouse.up();

  const moved = await savedObjects();
  expect(moved.map((item: { model: string }) => item.model)).toEqual(['fridge', 'basin']);
  expect(moved[0].x).toBeGreaterThan(0);
  expect(moved[1].x).toBe(moved[0].x);
  expect(moved[1].y).toBe(moved[0].y);
  await page.getByRole('button', { name: 'Geri al' }).click();
  expect(await savedObjects()).toEqual(beforeMove);
});

test('dolabın yalnızca tıklanan kapağını açar', async ({ page }) => {
  await page.goto('/');
  const project = {
    version: 4, units: 'm', floors: [], walls: [], windows: [], doors: [], labels: [],
    view: { is2D: false, yaw: 0, pitch: .15 },
    objects: [{ id: 1, name: 'İki kapaklı dolap', model: 'cabinet', x: 0, y: 0, z: 0,
      w: 1.5, d: .55, h: 1.8, a: 0, color: '#9b8266' }],
  };
  await page.getByLabel('Proje dosyası').setInputFiles({
    name: 'dolap-test.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(page.getByRole('heading', { name: 'dolap-test' })).toBeVisible();
  const canvas = page.locator('canvas');
  const bounds = (await canvas.boundingBox())!;
  await canvas.click({ position: { x: bounds.width / 2 - 48, y: bounds.height / 2 } });
  await expect(page.getByText('1 / 2', { exact: true })).toBeVisible();
  const pending = page.waitForEvent('download');
  await downloadProject(page);
  const download = await pending;
  const saved = JSON.parse(await readFile((await download.path())!, 'utf8'));
  expect(saved.objects[0].cabinetLeaves).toEqual([true, false]);
});

test('kapı tarafını ve pencere kanatlarını kaydeder, raf ve küvet ekler', async ({ page }) => {
  await page.goto('/');
  await showPanel(page, 'Yeni Malzeme');
  await page.getByRole('button', { name: 'Kapı ekle' }).click();
  await page.getByLabel('Kapı açılma tarafı').selectOption('left');
  await showPanel(page, 'Yeni Malzeme');
  await page.getByRole('button', { name: 'Pencere ekle' }).click();
  await page.getByLabel('Kanat 1.1').selectOption('fixed');
  await page.getByLabel('Kanat 1.2').selectOption('right');
  await page.getByRole('button', { name: 'Pencereyi aç' }).click();

  await showPanel(page, 'Yeni Malzeme');
  await page.locator('#new-material-panel summary').filter({ hasText: 'Mobilya kataloğu' }).click();
  await page.getByRole('button', { name: 'Raf ekle' }).dragTo(page.locator('canvas'));
  await page.getByLabel('Raf satır sayısı').fill('4');
  await page.getByLabel('Raf sütun sayısı').fill('3');
  await page.keyboard.press('Enter');
  await showPanel(page, 'Yeni Malzeme');
  await page.locator('#new-material-panel summary').filter({ hasText: 'Banyo kataloğu' }).click();
  await page.getByRole('button', { name: 'Küvet ekle' }).dragTo(page.locator('canvas'));

  const pending = page.waitForEvent('download');
  await downloadProject(page);
  const save = await pending;
  const project = JSON.parse(await readFile((await save.path())!, 'utf8'));
  expect(project.doors[0].openingSide).toBe('left');
  expect(project.windows[0].panes).toEqual([{ row: 0, column: 1, side: 'right', open: true }]);
  expect(project.objects[0]).toMatchObject({ model: 'shelf', shelfRows: 4, shelfColumns: 3 });
  expect(project.objects[1].model).toBe('tub');
});

test('uçuşta çift tıklama kapıyı açar ve otomatik tur başlatılıp durdurulur', async ({ page }) => {
  await page.goto('/');
  const fixture = { version: 4, objects: [], floors: [{ x: 0, y: 0, w: 4, d: 3 }], walls: [],
    windows: [], labels: [], doors: [{ id: 'door-test', name: 'Kapı', x: 1.5, y: .5, len: 1, closed: 0, open: 90, isOpen: false }] };
  await page.getByLabel('Proje dosyası').setInputFiles({
    name: 'uçuş-kapı.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(fixture)),
  });
  await expect(page.getByRole('heading', { name: 'uçuş-kapı' })).toBeVisible();
  const flight = page.getByRole('button', { name: 'Uçuş', exact: true });
  await flight.click();
  await page.locator('canvas').dblclick();
  await expect(page.getByLabel('Kapı açık')).toBeChecked();
  await flight.hover();
  await page.getByRole('button', { name: 'Otomatik uçuş', exact: true }).click();
  await expect(page.getByText('Otomatik uçuş · Esc ile durdur')).toBeVisible();
  const slider = page.getByRole('slider', { name: 'Uçuş zaman çizelgesi' });
  await expect.poll(async () => Number(await slider.inputValue())).toBeGreaterThan(100);
  await page.getByRole('button', { name: 'Otomatik uçuşu durdur' }).click();
  await expect(slider).toHaveValue('0');
});

test('katalog kapalı başlar, fareyle sürükleyerek ekler ve seçili öğeyi klavyeyle çoğaltır', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#new-material-panel .catalog[open]')).toHaveCount(0);
  await page.getByRole('button', { name: '2D Plan' }).click();
  await showPanel(page, 'Yeni Malzeme');
  await page.locator('#new-material-panel summary').filter({ hasText: 'Mobilya kataloğu' }).click();
  const preset = page.getByRole('button', { name: 'Koltuk ekle' });
  await expect(preset).toHaveAttribute('title', /2.05 × 0.86 × 0.88 m/);
  await preset.click();
  const item = page.getByRole('button', { name: 'Koltuk 1', exact: true });
  await showPanel(page, 'Sahne İçeriği');
  await expect(item).toHaveCount(0);
  await showPanel(page, 'Yeni Malzeme');
  await preset.dragTo(page.locator('canvas'));
  await showPanel(page, 'Sahne İçeriği');
  await expect(item).toHaveAttribute('aria-pressed', 'true');
  const originalX = Number(await page.getByLabel('X konumu (m)').inputValue());
  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+v');
  const copy = page.getByRole('button', { name: 'Koltuk 1 kopyası', exact: true });
  await showPanel(page, 'Sahne İçeriği');
  await expect(copy).toHaveAttribute('aria-pressed', 'true');
  expect(Number(await page.getByLabel('X konumu (m)').inputValue())).toBeCloseTo(originalX + .25);
  await page.getByRole('button', { name: 'Geri al' }).click();
  await showPanel(page, 'Sahne İçeriği');
  await expect(copy).toHaveCount(0);
});

test('Sahne İçeriği panelinden seçilen öğeye Orbit kamerasını taşır', async ({ page }) => {
  await page.goto('/');
  const fixture = {
    version: 4, floors: [], walls: [], doors: [], windows: [], labels: [], view: { is2D: false },
    objects: [-2, 2].map((x, index) => ({
      id: index + 1, name: 'Odak ' + index, x, y: 0, z: 0, w: 1, d: .6, h: .75, a: 0, color: '#668975',
    })),
  };
  await page.getByLabel('Proje dosyası').setInputFiles({
    name: 'odak.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(fixture)),
  });
  await expect(page.getByRole('heading', { name: 'odak', exact: true })).toBeVisible();
  await showPanel(page, 'Sahne İçeriği');
  const outliner = page.getByRole('complementary', { name: 'Sahne İçeriği' });
  await outliner.getByRole('button', { name: 'Odak 0', exact: true }).click();
  await page.getByRole('button', { name: 'Dönüştür' }).click();
  const handle = page.getByRole('button', { name: 'Sağ kenarı boyutlandır' });
  const first = await handle.boundingBox();
  expect(first).not.toBeNull();
  await expect.poll(async () => Math.abs((await handle.boundingBox())!.x - first!.x)).toBeGreaterThan(40);
  await showPanel(page, 'Sahne İçeriği');
  await expect(outliner.getByRole('button', { name: 'Odak 0', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('kenarı komşuya hizalar ve Ctrl ile serbest boyutlandırır', async ({ page }) => {
  await page.goto('/');
  const fixture = {
    version: 4, floors: [], walls: [], doors: [], windows: [], labels: [], view: { is2D: true },
    objects: [0, 1.63].map((x, index) => ({
      id: index + 1, name: 'Öğe ' + index, x, y: 0, z: 0, w: 1, d: .6, h: .75, a: 0, color: '#668975',
    })),
  };
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByLabel('Proje dosyası').setInputFiles({
    name: 'hizalama.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(fixture)),
  });
  await showPanel(page, 'Sahne İçeriği');
  await page.getByRole('button', { name: 'Öğe 0', exact: true }).click();
  await page.getByRole('button', { name: 'Dönüştür' }).click();
  const right = page.getByRole('button', { name: 'Sağ kenarı boyutlandır' });
  const left = page.getByRole('button', { name: 'Sol kenarı boyutlandır' });
  const width = page.getByLabel('Genişlik (m)');

  async function resize() {
    const a = (await left.boundingBox())!;
    const b = (await right.boundingBox())!;
    const x = b.x + b.width / 2;
    const y = b.y + b.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + .58 * (b.x - a.x), y, { steps: 4 });
    await page.mouse.up();
  }

  await resize();
  expect(Number(await width.inputValue())).toBeCloseTo(1.63);
  await page.getByRole('button', { name: 'Geri al' }).click();
  await expect(width).toHaveValue('1.00');
  await page.keyboard.down('Control');
  await resize();
  await page.keyboard.up('Control');
  const freeWidth = Number(await width.inputValue());
  expect(Math.abs(freeWidth - 1.63)).toBeGreaterThan(.025);
  expect(Math.abs(freeWidth * 20 - Math.round(freeWidth * 20))).toBeGreaterThan(.05);
});

test('kataloğu araç çubuğundan, sahne içeriğini sağ panelden açar', async ({ page }) => {
  await page.goto('/');
  const materials = page.getByRole('complementary', { name: 'Yeni Malzeme' });
  const contents = page.getByRole('complementary', { name: 'Sahne İçeriği' });
  const canvas = page.locator('canvas');
  const width = (await canvas.boundingBox())!.width;

  await expect(materials).toBeHidden();
  await expect(contents).toBeHidden();
  await expect(page.getByRole('group', { name: 'Görünüm araçları' }).getByRole('button', { name: 'Sahne İçeriği' })).toHaveCount(0);
  await showPanel(page, 'Yeni Malzeme');
  await expect(materials.locator('summary').filter({ hasText: 'Mobilya kataloğu' })).toBeVisible();
  await showShapes(page);
  await materials.getByRole('button', { name: 'Kutu ekle', exact: true }).click();
  await showPanel(page, 'Sahne İçeriği');
  await expect(materials).toBeHidden();
  await expect(contents.getByRole('button', { name: 'Kutu 1', exact: true })).toBeVisible();
  await expect(contents.getByRole('heading', { name: 'Mimari öğeler' })).toBeVisible();
  await expect(contents.getByRole('heading', { name: 'Sahne İçeriği' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Sahne İçeriği', exact: true })).toHaveText('Kutu 1');
  expect((await canvas.boundingBox())!.width).toBe(width);
  await page.keyboard.press('Escape');
  await expect(contents).toBeHidden();
  await expect(page.getByRole('button', { name: 'Sahne İçeriği', exact: true })).toBeFocused();

  await showPanel(page, 'Yeni Malzeme');
  await canvas.click({ position: { x: width - 25, y: 160 } });
  await expect(materials).toBeHidden();
});

test('sahne tam ekrana geçer ve hizalama ayarları sağ panelde çalışır', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'showSaveFilePicker', { configurable: true, value: undefined });
  });
  await page.goto('/');
  const stage = page.getByRole('region', { name: 'Görünüm' });
  const panel = page.getByRole('complementary', { name: 'Proje özeti' });
  const snap = panel.getByRole('checkbox', { name: 'Snap · 5 cm' });
  const cling = panel.getByRole('checkbox', { name: 'Cling' });
  await expect(stage.getByRole('checkbox')).toHaveCount(0);
  await snap.uncheck();
  await cling.check();
  await expect(snap).not.toBeChecked();
  await expect(cling).toBeChecked();
  await stage.getByRole('button', { name: 'Tam ekran', exact: true }).click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.className)).toBe('stage');
  await page.keyboard.press('Control+s');
  const saveDialog = stage.getByRole('dialog', { name: 'Proje dosya adı' });
  await expect(saveDialog).toBeVisible();
  await saveDialog.getByRole('button', { name: 'İptal' }).click();
  await stage.getByRole('button', { name: 'Tam ekrandan çık' }).click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement === null)).toBe(true);
});

test('iki panelde arama ve kategori filtresi uygular, sahne gruplarını kapatır', async ({ page }) => {
  await page.goto('/');
  await showPanel(page, 'Yeni Malzeme');
  const materials = page.getByRole('complementary', { name: 'Yeni Malzeme' });
  const addWall = materials.getByRole('button', { name: 'Duvar ekle' });
  await expect(addWall).toBeVisible();
  await expect(materials.getByRole('button', { name: 'Kutu ekle' })).toBeHidden();
  await addWall.click();
  const catalogSearch = materials.getByRole('searchbox', { name: 'Katalogda ara' });
  await catalogSearch.fill('silindir');
  await expect(materials.getByRole('button', { name: 'Silindir ekle' })).toBeVisible();
  await expect(materials.locator('summary').filter({ hasText: 'Mobilya kataloğu' })).toBeHidden();
  const catalogCategory = materials.getByRole('combobox');
  await catalogCategory.selectOption('Banyo kataloğu');
  await expect(materials.getByText('Katalogda eşleşme yok.')).toBeVisible();
  await catalogCategory.selectOption('shapes');
  await materials.getByRole('button', { name: 'Silindir ekle' }).click();

  await showPanel(page, 'Sahne İçeriği');
  const contents = page.getByRole('complementary', { name: 'Sahne İçeriği' });
  const cylinder = contents.getByRole('button', { name: 'Silindir 1', exact: true });
  const wall = contents.getByRole('button', { name: 'Duvar 1', exact: true });
  await expect(cylinder.locator('svg')).toHaveCSS('color', 'rgb(102, 137, 117)');
  await expect(wall.locator('svg')).toHaveCSS('color', 'rgb(246, 243, 235)');
  const furniture = contents.locator('summary').filter({ hasText: 'Mobilyalar' });
  await furniture.click();
  await expect(cylinder).toBeHidden();
  await furniture.click();
  await expect(cylinder).toBeVisible();
  await contents.getByRole('searchbox', { name: 'Sahnede ara' }).fill('duvar');
  await expect(cylinder).toBeHidden();
  await expect(wall).toBeVisible();
  await contents.getByRole('combobox').selectOption('objects');
  await expect(contents.getByText('Sahnede eşleşme yok.')).toBeVisible();
});

test('duvarların yüksekliğini birlikte değiştirir ve dönüştürmede ölçü gösterir', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'V7 JSON indir' })).toHaveCount(0);
  await showPanel(page, 'Yeni Malzeme');
  const addWall = page.getByRole('button', { name: 'Duvar ekle' });
  await addWall.click();
  await addWall.click();
  await page.getByLabel('Yükseklik (m)', { exact: true }).fill('1.70');
  await page.keyboard.press('Enter');
  await deselectScene(page);

  const slider = page.getByRole('slider', { name: 'Duvar yüksekliği', exact: true });
  await slider.press('ArrowLeft');
  await expect(slider).toHaveAttribute('aria-valuetext', '2.59 m');
  const save = page.waitForEvent('download');
  await downloadProject(page);
  const saved = JSON.parse(await readFile((await (await save).path())!, 'utf8'));
  expect(saved.walls[0].h).toBeCloseTo(2.6);
  expect(saved.walls[1].h).toBeCloseTo(1.70);
  expect(saved.view.wh).toBe(2.59);

  await page.getByRole('button', { name: 'Geri al' }).click();
  await expect(slider).toHaveValue('2.6');
  await showPanel(page, 'Sahne İçeriği');
  await page.getByRole('button', { name: 'Duvar 1', exact: true }).click();
  await page.getByRole('button', { name: 'Ortala' }).click();
  await page.getByRole('button', { name: 'Dönüştür', exact: true }).click();
  const handle = page.getByRole('button', { name: 'Sağ kenarı boyutlandır' });
  await expect(handle.getByText('4.00 m')).toBeVisible();

  await expect(slider).toBeHidden();
});

test('sahne renkleri ve ışık ayarları kaydedilir ve yeniden açılır', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Realistic', exact: true }).click();
  const properties = page.getByRole('region', { name: 'Sahne' });
  const background = properties.getByLabel('Arka plan rengi');
  await expect(background).toHaveValue('#2c2c2c');
  const light = properties.getByLabel('Işık rengi');
  await expect(properties.getByRole('slider', { name: 'Duvar yüksekliği' })).toHaveCount(0);
  const canvas = page.locator('canvas');
  const initial = await canvas.screenshot();
  await background.fill('#123456');
  await expect.poll(async () => (await canvas.screenshot()).equals(initial)).toBe(false);
  await light.fill('#abc123');
  await properties.getByRole('slider', { name: 'Gölge yönü' }).fill('72');
  await properties.getByRole('slider', { name: 'Gölge yüksekliği' }).fill('40');
  await properties.getByRole('checkbox', { name: 'Gölgeleri göster' }).uncheck();
  const pending = page.waitForEvent('download');
  await downloadProject(page);
  const buffer = await readFile((await (await pending).path())!);
  expect(JSON.parse(buffer.toString()).view).toMatchObject({
    backgroundColor: '#123456', lightColor: '#abc123', sunAzimuth: 72, sunElevation: 40, shadows: false,
  });

  await background.fill('#ffffff');
  await page.getByLabel('Proje dosyası').setInputFiles({
    name: 'sahne-renkleri.json', mimeType: 'application/json', buffer,
  });
  await expect(background).toHaveValue('#123456');
  await expect(light).toHaveValue('#abc123');
  await expect(properties.getByRole('checkbox', { name: 'Gölgeleri göster' })).not.toBeChecked();
});

test('en yüksek duvardan başlayan sınırı indirir ve özgün ölçüleri korur', async ({ page }) => {
  await page.goto('/');
  const fixture = { version: 4, floors: [], objects: [], windows: [], doors: [], labels: [],
    walls: [1.7, 2.2].map((h, index) => ({ id: -1 - index, x: 0, y: index, w: 4, d: .15, h })),
    view: { wh: 2.6 },
  };
  await page.getByLabel('Proje dosyası').setInputFiles({
    name: 'farkli-duvarlar.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(fixture)),
  });
  const slider = page.getByRole('slider', { name: 'Duvar yüksekliği', exact: true });
  await expect(slider).toHaveValue('2.2');
  await slider.press('ArrowLeft');
  await expect(slider).toHaveValue('2.19');
  const pending = page.waitForEvent('download');
  await downloadProject(page);
  const saved = JSON.parse(await readFile((await (await pending).path())!, 'utf8'));
  expect(saved.view.wh).toBeCloseTo(2.19);
  expect(saved.walls[0].h).toBeCloseTo(1.7);
  expect(saved.walls[1].h).toBeCloseTo(2.2);
  await slider.press('End');
  await expect(slider).toHaveValue('2.2');
});

test('TV ve duşakabin ayarlarını uygular ve proje kaydına taşır', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'JSON aç' })).toHaveAttribute('title', 'Dosya Aç');
  const fixture = { version: 4, floors: [], walls: [], windows: [], doors: [], labels: [],
    objects: ['tv', 'shower'].map((model, index) => ({
      id: 1 + index, name: index ? 'Duşakabin' : 'TV', model, x: index * 2, y: 0,
      z: 0, w: 1, d: .9, a: 0, h: 1.8, color: '#ccddee',
    })),
  };
  await page.getByLabel('Proje dosyası').setInputFiles({
    name: 'modeller.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(fixture)),
  });
  await showPanel(page, 'Sahne İçeriği');
  await page.getByRole('button', { name: 'TV', exact: true }).click();
  await page.getByLabel('TV ayağı').selectOption('wall');
  await showPanel(page, 'Sahne İçeriği');
  await page.getByRole('button', { name: 'Duşakabin', exact: true }).click();
  await page.getByLabel('Duşakabin tipi').selectOption('oval');
  await page.getByLabel('Raylı kapı yönü').selectOption('left');
  await page.getByRole('button', { name: 'Kapakları aç' }).click();
  await expect(page.getByRole('button', { name: 'Kapakları kapat' })).toBeVisible();
  const pendingDownload = page.waitForEvent('download');
  await downloadProject(page);
  const saved = JSON.parse(await readFile((await (await pendingDownload).path())!, 'utf8'));
  expect(saved.objects[0]).toMatchObject({ tvStand: false });
  expect(saved.objects[1]).toMatchObject({ showerType: 'oval', showerSlide: 'left', applianceLeaves: [true] });
});

test('sahne kısayolları araçları ve otomatik uçuşu açar', async ({ page }) => {
  await page.goto('/');
  const canvas = page.locator('canvas');
  await page.getByRole('button', { name: 'JSON aç' }).focus();
  await page.keyboard.press('1');
  await expect(page.getByRole('complementary', { name: 'Yeni Malzeme' })).toBeHidden();
  await canvas.focus();
  await page.keyboard.press('1');
  await expect(page.getByRole('complementary', { name: 'Yeni Malzeme' })).toBeVisible();
  const search = page.getByRole('searchbox', { name: 'Katalogda ara' });
  await search.press('2');
  await expect(search).toHaveValue('2');
  await canvas.focus();
  await page.keyboard.press('2');
  await expect(page.getByRole('complementary', { name: 'Sahne İçeriği' })).toBeHidden();
  await expect(page.getByRole('button', { name: '2D Plan' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('3');
  await expect(page.getByRole('button', { name: '3D Orbit' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('6');
  await expect(page.getByRole('button', { name: 'Taşı', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('7');
  await expect(page.getByRole('button', { name: 'Dönüştür', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.down('4');
  await page.keyboard.press('Alt+ArrowRight');
  await page.keyboard.up('4');
  await expect(page.getByText('Otomatik uçuş · Esc ile durdur')).toBeVisible();
});

test('otomatik oda turunda balık gözü gölgelendiricisini derler', async ({ page }) => {
  await page.addInitScript(() => {
    const originalFrame = window.requestAnimationFrame.bind(window);
    let tick = 0;
    window.requestAnimationFrame = callback => originalFrame(time => callback(time + ++tick * 50));
    const originalSource = WebGL2RenderingContext.prototype.shaderSource;
    WebGL2RenderingContext.prototype.shaderSource = function(shader, source) {
      if (source.includes('float radiusSquared') && source.includes('uniform float lens')) {
        document.documentElement.dataset.roomLens = 'true';
      }
      originalSource.call(this, shader, source);
    };
  });
  const shaderErrors: string[] = [];
  page.on('console', message => {
    if (message.type() === 'error' && /shader/i.test(message.text())) shaderErrors.push(message.text());
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Uçuş', exact: true }).hover();
  await page.getByRole('button', { name: 'Otomatik uçuş', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-room-lens', 'true', { timeout: 20000 });
  await expect(page.locator('canvas')).toBeVisible();
  expect(shaderErrors).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(page.getByText('Otomatik uçuş · Esc ile durdur')).toBeHidden();
});

test('mutfak ve banyo model tiplerini ve menteşeleri dosyada korur', async ({ page }) => {
  await page.goto('/');
  const fixture = { version: 4, floors: [], walls: [], windows: [], doors: [], labels: [],
    objects: [
      { model: 'fridge', name: 'Buzdolabı', w: .7, d: .68, h: 1.84 },
      { model: 'washer', name: 'Çamaşır makinesi', w: .6, d: .6, h: .85 },
      { model: 'toilet', name: 'Klozet', w: .4, d: .68, h: .79 },
      { model: 'basin', name: 'Lavabo', w: .58, d: .46, h: .88 },
    ].map((item, index) => ({ ...item, id: index + 1, x: index * 2, y: 0, z: 0, a: 0, color: '#ccddee' })),
  };
  await page.getByLabel('Proje dosyası').setInputFiles({
    name: 'tipler.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(fixture)),
  });
  async function choose(name: string) {
    await showPanel(page, 'Sahne İçeriği');
    await page.getByRole('button', { name, exact: true }).click();
  }

  await choose('Buzdolabı');
  const fridge = page.getByLabel('Buzdolabı tipi');
  await expect(fridge.locator('option')).toHaveText(['Dondurucu Üstte', 'Dondurucu Altta', 'Gardırop Tipi', 'Çok Kapılı', 'Tezgah Altı']);
  await fridge.selectOption('undercounter');
  await page.getByLabel('Buzdolabı menteşe tarafı').selectOption('left');
  await expect(page.getByLabel('Yükseklik (m)', { exact: true })).toHaveValue('0.84');

  await choose('Çamaşır makinesi');
  await page.getByLabel('Çamaşır makinesi menteşe tarafı').selectOption('right');

  await choose('Klozet');
  const toilet = page.getByLabel('Klozet tipi');
  await expect(toilet.locator('option')).toHaveText(['Asma', 'Duvara Sıfır', 'Klasik', 'Monoblok']);
  await toilet.selectOption('suspended');

  await choose('Lavabo');
  const basin = page.getByLabel('Lavabo tipi');
  await expect(basin.locator('option')).toHaveText(['Çanak', 'Klasik', 'Etajerli', 'Ayaklı', 'Asma']);
  await basin.selectOption('vanity');
  const pending = page.waitForEvent('download');
  await downloadProject(page);
  const saved = JSON.parse(await readFile((await (await pending).path())!, 'utf8'));
  expect(saved.objects).toMatchObject([{ fridgeType: 'undercounter', fridgeHinge: 'left' },
    { washerHinge: 'right' }, { toiletType: 'suspended' }, { basinType: 'vanity' }]);
});

test('sandalye, masa ve koltuk tiplerini değiştirip proje dosyasına kaydeder', async ({ page }) => {
  await page.goto('/');
  const fixture = { version: 4, floors: [], walls: [], windows: [], doors: [], labels: [],
    objects: [
      { model: 'chair', name: 'Sandalye', w: .48, d: .50, h: .88 },
      { model: 'table', name: 'Masa', w: .90, d: .90, h: .75 },
      { model: 'sofa', name: 'Koltuk', w: 2.05, d: .86, h: .88 },
    ].map((item, index) => ({ ...item, id: index + 1, x: 2 * index, y: 0, z: 0, a: 0, color: '#ccddee' })),
  };
  await page.getByLabel('Proje dosyası').setInputFiles({
    name: 'mobilya-tipleri.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(fixture)),
  });
  const cases = [
    ['Sandalye', 'office', ['Yemek Masası', 'Bar', 'Ada', 'Ofis', 'Berjer']],
    ['Masa', 'round', ['Kare', 'Yuvarlak']],
    ['Koltuk', 'single', ['Tekli', 'İkili', 'Üçlü']],
  ] as const;
  for (const [name, choice, labels] of cases) {
    await showPanel(page, 'Sahne İçeriği');
    await page.getByRole('button', { name, exact: true }).click();
    const field = page.getByLabel(name + ' tipi');
    await expect(field.locator('option')).toHaveText([...labels]);
    await field.selectOption(choice);
  }
  const pending = page.waitForEvent('download');
  await downloadProject(page);
  const saved = JSON.parse(await readFile((await (await pending).path())!, 'utf8'));
  expect(saved.objects).toMatchObject([
    { chairType: 'office', h: 1.02 }, { tableType: 'round', w: 1.05, d: 1.05 }, { sofaType: 'single', w: .92 },
  ]);
});

test('gizli öğe listede kalır, geri alınabilir ve kayıtta korunur', async ({ page }) => {
  await page.goto('/');
  await showShapes(page);
  await page.getByRole('button', { name: 'Kutu ekle' }).click();
  await showPanel(page, 'Sahne İçeriği');
  const list = page.getByRole('complementary', { name: 'Sahne İçeriği' });
  const hide = list.getByRole('button', { name: 'Kutu 1 · Gizle', exact: true });
  const show = list.getByRole('button', { name: 'Kutu 1 · Göster', exact: true });
  await hide.click();
  await expect(show).toBeVisible();
  await expect(page.getByRole('button', { name: 'Kutu 1', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Geri al' }).click();
  await showPanel(page, 'Sahne İçeriği');
  await expect(hide).toBeVisible();
  await hide.click();
  const pending = page.waitForEvent('download');
  await downloadProject(page);
  const saved = JSON.parse(await readFile((await (await pending).path())!, 'utf8'));
  expect(saved.objects[0].hidden).toBe(true);
  await showPanel(page, 'Sahne İçeriği');
  await show.click();
  await expect(hide).toBeVisible();
});

test('araç düğmeleri normal görünür, 2D yakınlaştırma sahnede kalır ve döndürme tıkla veya Ctrl ile çalışır', async ({ page }) => {
  await page.goto('/');
  const save = page.getByRole('button', { name: 'Kaydet', exact: true });
  const panelToggle = page.getByRole('button', { name: 'Sağ paneli gizle' });
  await expect(save).not.toHaveClass(/primary/);
  expect(await panelToggle.getAttribute('aria-pressed')).toBeNull();
  await expect(panelToggle).toHaveAttribute('aria-expanded', 'true');

  await showShapes(page);
  await page.getByRole('button', { name: 'Kutu ekle' }).click();
  await page.getByRole('button', { name: '2D Plan' }).click();
  const canvas = page.locator('canvas');
  const panel = page.getByRole('complementary', { name: 'Proje özeti' });
  const width = (await panel.boundingBox())!.width;
  const initial = await canvas.screenshot();
  await canvas.hover();
  await page.mouse.wheel(0, -100);
  await expect.poll(async () => (await canvas.screenshot()).equals(initial)).toBe(false);
  await panel.hover();
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -100);
  await page.keyboard.up('Control');
  expect((await panel.boundingBox())!.width).toBe(width);

  await page.getByRole('button', { name: 'Dönüştür', exact: true }).click();
  const rotate = page.getByRole('button', { name: 'Döndür', exact: true });
  const angle = page.getByLabel('Dönüş (°)');
  await rotate.click();
  await expect(angle).toHaveValue('90.00');
  await rotate.click();
  await expect(angle).toHaveValue('180.00');
  const hit = (await rotate.boundingBox())!;
  const x = hit.x + hit.width / 2;
  const y = hit.y + hit.height / 2;
  await page.keyboard.down('Control');
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 20, y, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up('Control');
  await expect(angle).toHaveValue('207.00');
});

test('taban ızgarasını 2D Plan ve 3D Orbit görünümlerinde WebGL hatası olmadan çizer', async ({ page }) => {
  await page.addInitScript(() => {
    const source = WebGL2RenderingContext.prototype.shaderSource;
    WebGL2RenderingContext.prototype.shaderSource = function(shader, code) {
      if (code.includes('float gridLine(')) document.documentElement.dataset.groundGrid = 'true';
      source.call(this, shader, code);
    };
  });
  const errors: string[] = [];
  page.on('console', message => {
    if (message.type() === 'error' && /shader/i.test(message.text())) errors.push(message.text());
  });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-ground-grid', 'true');
  const canvas = page.locator('canvas');
  const options = { style: '.toolbar, .fullscreen-button { visibility: hidden; }' };
  const orbit = await canvas.screenshot(options);
  await page.getByRole('button', { name: '2D Plan' }).click();
  expect((await canvas.screenshot(options)).equals(orbit)).toBe(false);
  expect(errors).toEqual([]);
});

test('çoklu seçimde ortak alanları düzenler ve ayrı değerleri korur', async ({ page }) => {
  await page.goto('/');
  await showShapes(page);
  await page.getByRole('button', { name: 'Kutu ekle' }).click();
  const x = page.getByLabel('X konumu (m)');
  await x.fill('1');
  await page.keyboard.press('Enter');
  await showShapes(page);
  await page.getByRole('button', { name: 'Kutu ekle' }).click();
  await showPanel(page, 'Sahne İçeriği');
  await page.getByRole('button', { name: 'Kutu 1', exact: true }).click({ modifiers: ['Shift'] });
  await expect(page.getByRole('heading', { name: 'Ortak özellikler' })).toBeVisible();
  await expect(x).toHaveValue('');
  await page.getByLabel('Genişlik (m)').fill('1.5');
  await page.getByLabel('Renk', { exact: true }).fill('#123456');

  const pending = page.waitForEvent('download');
  await downloadProject(page);
  const saved = JSON.parse(await readFile((await (await pending).path())!, 'utf8'));
  expect(saved.objects).toMatchObject([{ x: 1, w: 1.5, color: '#123456' }, { x: 0, w: 1.5, color: '#123456' }]);
  await page.getByRole('button', { name: 'Geri al' }).click();
  await expect(page.getByLabel('Genişlik (m)')).toHaveValue('1.50');
  await page.getByRole('button', { name: 'Geri al' }).click();
  await expect(page.getByLabel('Genişlik (m)')).toHaveValue('1.00');
});

test('tanıtım ilk açılışta görünür, ileri ve geri gider ve tercih hatırlanır', async ({ page }) => {
  await page.goto('/');
  const tour = page.getByRole('dialog', { name: '3D Daire Planlayıcı’ya hoş geldin' });
  await expect(tour).toBeVisible();
  const preview = tour.getByRole('img', { name: /örnek sahnesi/ });
  await expect.poll(() => preview.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(100);
  await tour.getByRole('button', { name: 'İlerle' }).click();
  const dialog = page.locator('.welcome-tour');
  await expect(dialog.getByRole('heading', { name: 'Yeni sahne' })).toBeVisible();
  await expect(dialog.locator('.tour-highlight')).toBeVisible();
  await dialog.getByRole('button', { name: 'Geri' }).click();
  await expect(tour).toBeVisible();
  await dialog.getByRole('button', { name: 'Atla' }).click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(tour).toBeVisible();
  await tour.getByRole('checkbox', { name: 'Bir daha gösterme' }).check();
  await tour.getByRole('button', { name: 'Atla' }).click();
  await page.reload();
  await expect(dialog).toHaveCount(0);
  const info = page.locator('.app-heading').getByRole('button', { name: 'Tanıtım turu' });
  await expect(info).toHaveAttribute('title', 'Uygulama kullanımı tanıtım turu için tıklayınız');
  await info.click();
  await expect(tour).toBeVisible();
});

test('tanıtım son adımda kapanır ve sonraki açılışta yeniden gösterilmez', async ({ page }) => {
  await page.goto('/');
  const dialog = page.locator('.welcome-tour');
  const progress = dialog.getByRole('progressbar');
  const steps = Number(await progress.getAttribute('aria-valuemax'));
  for (let index=1; index<steps; index++) {
    await dialog.getByRole('button', { name: 'İlerle' }).click();
  }
  await expect(dialog.getByRole('heading', { name: 'Tasarlamaya hazırsın' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Sonlandır' }).click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(dialog).toHaveCount(0);
});

test('zemin kaplaması türe göre değişir ve dış ölçüler korunur', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Realistic', exact: true }).click();
  await showPanel(page, 'Yeni Malzeme');
  await page.getByRole('button', { name: 'Zemin ekle' }).click();
  const surface = page.getByLabel('Yüzey', { exact: true });
  await expect(surface.locator('option[value="wood"]')).toHaveText('Parke');
  const canvas = page.locator('canvas');
  const before = await canvas.screenshot();
  await page.getByLabel('Parke tipi').selectOption('herringbone');
  expect((await canvas.screenshot()).equals(before)).toBe(false);
  await surface.selectOption('tile');
  await expect(page.getByLabel('Parke tipi')).toHaveCount(0);
  await page.getByLabel('Seramik şekli').selectOption('hexTile');
  const color = page.getByLabel('Zemin rengi');
  await expect(color).toHaveValue('#aebbbd');
  await color.fill('#527c94');
  await expect(page.getByLabel('Zemin biçimi')).toHaveCount(0);
  const pending = page.waitForEvent('download');
  await downloadProject(page);
  const saved = JSON.parse(await readFile((await (await pending).path())!, 'utf8'));
  expect(saved.floors[0]).toMatchObject({ surface: 'tile', color: '#527c94', surfaceVariant: 'hexTile', w: 4, d: 3 });
  await page.getByRole('button', { name: 'Varsayılan yüzey rengini kullan' }).click();
  await expect(color).toHaveValue('#aebbbd');
});

test('işlem süresince yalnızca kullanılan düğmede yükleme simgesini gösterir', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'showSaveFilePicker', { configurable: true, value: async () => ({
      name: 'bekletilen.json',
      createWritable: async () => ({
        write: () => new Promise<void>(resolve => {
          Object.assign(window, { finishTestSave: resolve });
        }),
        close: async () => {},
        abort: async () => {},
      }),
    }) });
  });
  await page.goto('/');
  const save = page.getByRole('button', { name: 'Kaydet', exact: true });
  const saveAs = page.getByRole('button', { name: 'Farklı Kaydet' });
  const fresh = page.getByRole('button', { name: 'Yeni sahne' });
  await save.click();
  await expect(save).toHaveAttribute('aria-busy', 'true');
  await expect(save.locator('.icon-spinner')).toBeVisible();
  await expect(saveAs.locator('.icon-spinner')).toHaveCount(0);
  await page.waitForFunction(() => typeof (window as unknown as { finishTestSave?: () => void }).finishTestSave === 'function');
  await page.evaluate(() => (window as unknown as { finishTestSave: () => void }).finishTestSave());
  await expect(save.locator('svg')).toBeVisible();
  await expect(save).toBeEnabled();

  await page.evaluate(() => Object.defineProperty(window, 'showSaveFilePicker', { configurable: true, value: undefined }));
  await saveAs.click();
  await expect(saveAs).toHaveAttribute('aria-busy', 'true');
  await page.getByRole('button', { name: 'İptal' }).click();
  await expect(saveAs).toBeEnabled();
  await expect(saveAs.locator('.icon-spinner')).toHaveCount(0);

  await fresh.evaluate(button => {
    const observer = new MutationObserver(() => {
      if (!button.querySelector('.icon-spinner')) return;
      button.setAttribute('data-spinner-seen', 'true');
      observer.disconnect();
    });
    observer.observe(button, { childList: true });
  });
  await fresh.click();
  await expect(fresh).toHaveAttribute('data-spinner-seen', 'true');
  await expect(page.getByRole('region', { name: 'Görünüm' }).getByRole('status')).toHaveText('Yeni sahne oluşturuldu.');
  await expect(fresh).toBeEnabled();
  await expect(fresh.locator('svg')).toBeVisible();
});


test('sahne öğesini kilitler, bağımsız olarak gizler ve kilidini açar', async ({ page }) => {
  await page.goto('/');
  await showShapes(page);
  await page.getByRole('button', { name: 'Kutu ekle', exact: true }).click();
  await showPanel(page, 'Sahne İçeriği');
  const contents = page.getByRole('complementary', { name: 'Sahne İçeriği' });
  const row = contents.getByRole('button', { name: 'Kutu 1', exact: true });
  const listLock = contents.getByRole('button', { name: 'Kutu 1 · Kilitle', exact: true });
  const listHide = contents.getByRole('button', { name: 'Kutu 1 · Gizle', exact: true });
  await expect(listLock.locator('svg')).toHaveCSS('color', 'rgb(160, 160, 160)');
  await expect(listHide).toHaveCSS('border-top-width', '0px');
  await expect(listHide.locator('svg')).toHaveCSS('color', 'rgb(160, 160, 160)');
  await listLock.click();
  await expect(contents.getByRole('button', { name: 'Kutu 1 · Kilidi aç' }).locator('svg')).toHaveCSS('color', 'rgb(156, 221, 173)');
  await expect(row).toBeEnabled();
  await contents.getByRole('button', { name: 'Kutu 1 · Gizle', exact: true }).click();
  await expect(contents.getByRole('button', { name: 'Kutu 1 · Göster', exact: true }).locator('svg')).toHaveCSS('color', 'rgb(156, 221, 173)');
  await expect(row).toBeEnabled();
  await contents.getByRole('button', { name: 'Kutu 1 · Göster', exact: true }).click();
  const trigger = page.getByRole('button', { name: 'Sahne İçeriği', exact: true });
  const box = (await trigger.boundingBox())!;
  const popup = (await contents.boundingBox())!;
  expect(popup.x).toBeCloseTo(box.x);
  expect(popup.width).toBeCloseTo(box.width);
  expect(popup.y - (box.y + box.height)).toBeGreaterThan(0);
  expect(popup.y - (box.y + box.height)).toBeLessThan(8);
  await expect(page.locator('#project-panel #scene-content-panel')).toHaveCount(0);
  await row.click();
  await expect(contents).toBeHidden();
  const width = page.getByLabel('Genişlik (m)');
  await expect(width).toBeDisabled();
  const actions = page.getByRole('group', { name: 'Öğe görünürlüğü ve kilidi' });
  const actionButtons = actions.getByRole('button');
  await expect(actionButtons.nth(0)).toHaveAccessibleName('Kutu 1 · Gizle');
  await expect(actionButtons.nth(1)).toHaveAccessibleName('Kutu 1 · Kilidi aç');
  await expect(actionButtons.nth(2)).toHaveAccessibleName('Mobilyayı sil');
  await expect(actionButtons.nth(0)).toHaveCSS('color', 'rgb(160, 160, 160)');
  await expect(actionButtons.nth(1)).toHaveCSS('color', 'rgb(156, 221, 173)');
  const lockBox = (await actionButtons.nth(1).boundingBox())!;
  const deleteBox = (await actionButtons.nth(2).boundingBox())!;
  expect(deleteBox.x - lockBox.x - lockBox.width).toBeLessThan(2);
  await expect(actionButtons.nth(2)).toHaveCSS('border-top-width', '0px');
  await expect(actionButtons.nth(2).locator('svg')).toHaveCSS('color', 'rgb(255, 120, 120)');
  await actions.getByRole('button', { name: 'Kutu 1 · Kilidi aç' }).click();
  await actions.getByRole('button', { name: 'Kutu 1 · Gizle' }).click();
  await expect(actions.getByRole('button', { name: 'Kutu 1 · Göster' })).toBeVisible();
  await expect(width).toBeEnabled();
  await width.fill('2.436');
  await width.press('Enter');
  await expect(width).toHaveValue('2.44');
  const pending = page.waitForEvent('download');
  await downloadProject(page);
  const saved = JSON.parse(await readFile((await (await pending).path())!, 'utf8'));
  expect(saved.objects[0]).toMatchObject({ w: 2.44, hidden: true, locked: false });
  await expect(page.getByRole('button', { name: 'Sahne İçeriği', exact: true })).toHaveText('Kutu 1');
});


test('öğe adını sağ panelde düzenler, iptal eder ve dosyaya kaydeder', async ({ page }) => {
  await page.goto('/');
  const picker = page.getByRole('button', { name: 'Sahne İçeriği', exact: true });
  const panel = page.getByRole('complementary', { name: 'Proje özeti' });
  await expect(picker).toHaveText('Malzeme seçiniz...');
  await expect(panel.getByRole('heading', { name: 'Sahne', exact: true })).toBeVisible();

  await showShapes(page);
  await page.getByRole('button', { name: 'Kutu ekle', exact: true }).click();
  await panel.getByRole('button', { name: 'Kutu 1 · Adı düzenle', exact: true }).click();
  const name = panel.getByRole('textbox', { name: 'Öğe adı' });
  await name.fill('  Salon kutusu  ');
  await name.press('Enter');
  await expect(picker).toHaveText('Salon kutusu');
  await expect(name).toBeHidden();
  await panel.getByRole('button', { name: 'Salon kutusu · Adı düzenle', exact: true }).click();
  await name.fill('İptal edilecek ad');
  await name.press('Escape');
  await expect(picker).toHaveText('Salon kutusu');

  await showPanel(page, 'Yeni Malzeme');
  await page.getByRole('button', { name: 'Duvar ekle', exact: true }).click();
  await panel.getByRole('button', { name: 'Duvar 1 · Adı düzenle', exact: true }).click();
  await name.fill('Kuzey duvarı');
  await name.blur();
  await expect(picker).toHaveText('Kuzey duvarı');
  await showPanel(page, 'Sahne İçeriği');
  const contents = page.getByRole('complementary', { name: 'Sahne İçeriği' });
  await expect(contents.getByRole('button', { name: 'Kuzey duvarı', exact: true })).toBeVisible();
  await expect(contents.getByRole('button', { name: 'Salon kutusu', exact: true })).toBeVisible();

  const pending = page.waitForEvent('download');
  await downloadProject(page);
  const saved = JSON.parse(await readFile((await (await pending).path())!, 'utf8'));
  expect(saved).toMatchObject({ objects: [{ name: 'Salon kutusu' }], walls: [{ name: 'Kuzey duvarı' }] });
});


test('masaüstünde yerel projeyi açar, aynı dosyaya kaydeder ve farklı konum seçer', async ({ page }) => {
  await page.addInitScript(() => {
    const calls: { command: string; args?: { id?: number; contents?: string } }[] = [];
    let savedAs = false;
    function invoke(command: string, args?: { id?: number; contents?: string }) {
          calls.push({ command, args });
          if (command === 'pick_project') return {
            target: { id: 1, name: 'Salon.json' },
            contents: JSON.stringify({ version: 4, objects: [], floors: [], walls: [], windows: [], doors: [], labels: [] }),
          };
          if (command === 'pick_save_target') {
            if (savedAs) return null;
            savedAs = true;
            return { id: 2, name: 'Salon kopyası.json' };
          }
          if (command === 'write_project' || command === 'release_project') return;
          throw new Error('Beklenmeyen masaüstü komutu: ' + command);
    }
    const channel = new EventTarget();
    const webview = Object.assign(channel, {
      postMessage({ requestId, command, ...args }: { requestId: number; command: string; id?: number; contents?: string }) {
        queueMicrotask(() => channel.dispatchEvent(new MessageEvent('message', { data: { requestId, result: invoke(command, args) } })));
      },
    });
    const chrome = (window as Window & { chrome?: object }).chrome ?? {};
    Object.assign(chrome, { webview });
    Object.assign(window, { daireDesktop: true, desktopCalls: calls, chrome });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'JSON aç' }).click();
  await expect(page.getByRole('heading', { name: 'Salon', exact: true })).toBeVisible();

  await showShapes(page);
  await page.getByRole('button', { name: 'Kutu ekle', exact: true }).click();
  await page.getByRole('button', { name: 'Kaydet', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Proje kaydedildi.');
  await page.getByRole('button', { name: 'Farklı Kaydet' }).click();
  await expect(page.getByRole('heading', { name: 'Salon kopyası', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Farklı Kaydet' }).click();
  await expect(page.getByRole('button', { name: 'Farklı Kaydet' })).toBeEnabled();
  await expect(page.getByRole('heading', { name: 'Salon kopyası', exact: true })).toBeVisible();

  const calls = await page.evaluate(() => (window as unknown as {
    desktopCalls: { command: string; args?: { id?: number; contents?: string } }[];
  }).desktopCalls);
  const writes = calls.filter(call => call.command === 'write_project');
  expect(writes.map(call => call.args?.id)).toEqual([1, 2]);
  for (const write of writes) {
    expect(JSON.parse(write.args!.contents!)).toMatchObject({ version: 7, objects: [{ name: 'Kutu 1' }] });
  }
  expect(calls).toContainEqual({ command: 'release_project', args: { id: 1 } });
});
