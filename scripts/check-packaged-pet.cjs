// Start the shipped executable and verify the real renderer and packaged images.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');

(async () => {
  const { productName } = require('../package.json').build;
  const executable = path.resolve(process.argv[2] || `release/win-unpacked/${productName}.exe`);
  assert.ok(fs.existsSync(executable), `Build the Windows app first: ${executable}`);
  const output = path.resolve('output/packaged-pet', path.basename(executable, '.exe'));
  fs.mkdirSync(output, { recursive: true });
  const characterRoot = path.resolve('dist/character');
  const images = [];
  function visit(directory) {
    for (const item of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, item.name);
      if (item.isDirectory()) visit(file);
      else if (/\.(png|webp|apng)$/i.test(item.name)) {
        images.push('character/' + path.relative(characterRoot, file).replace(/\\/g, '/'));
      }
    }
  }
  visit(characterRoot);
  for (const file of ['idle.png', 'blink.webp', 'shy.png', 'thinking.webp']) {
    assert.ok(images.includes(`character/default/${file}`), `Missing built character asset: ${file}`);
  }
  const profileName = `pet-check-${Date.now()}`;
  assert.ok(process.env.APPDATA, 'The Windows application data directory is required');
  const profile = path.join(process.env.APPDATA, 'shinchan-pet-profiles', profileName);
  fs.mkdirSync(profile, { recursive: true });
  // Keep the test sprite independent of whichever app is in the foreground.
  fs.writeFileSync(path.join(profile, 'pet-window-activity.json'), JSON.stringify({ enabled: false }));
  const env = { ...process.env, SHINCHAN_PROFILE: profileName };
  for (const key of ['ELECTRON_RUN_AS_NODE', 'NODE_OPTIONS', 'ELECTRON_START_URL']) delete env[key];
  const application = await electron.launch({ executablePath: executable, env, timeout: 60000 });
  let pet;
  const errors = [];
  try {
    const until = Date.now() + 30000;
    while (!pet && Date.now() < until) {
      pet = application.windows().find(page => page.url().includes('/dist/index.html'));
      if (!pet) await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(pet, 'The packaged pet window must open');
    pet.on('pageerror', error => errors.push(error.message));
    assert.equal(await application.evaluate(({ app }) => app.isPackaged), true, 'Test must launch the packaged app');

    async function visibleCharacter() {
      await pet.waitForSelector('[data-pet-stage] [data-pet-character] img', { state: 'visible', timeout: 20000 });
      await pet.waitForFunction(() => [...document.querySelectorAll('[data-pet-character] img')].some(image => {
        const rect = image.getBoundingClientRect();
        return image.complete && image.naturalWidth > 0 && image.naturalHeight > 0
          && image.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
          && rect.width > 0 && rect.height > 0 && rect.right > 0 && rect.bottom > 0
          && rect.left < innerWidth && rect.top < innerHeight;
      }), null, { timeout: 20000 });
      assert.equal(await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
        .find(window => window.webContents.getURL().includes('/dist/index.html'))?.isVisible()), true);
    }
    await visibleCharacter();
    const failed = await pet.evaluate(async images => {
      const failures = [];
      for (const src of images) {
        const image = new Image();
        image.src = src;
        try {
          await image.decode();
          if (!image.naturalWidth || !image.naturalHeight) failures.push({ src, error: 'Empty image' });
        } catch (error) { failures.push({ src, error: String(error), width: image.naturalWidth }); }
      }
      return failures;
    }, images);
    assert.deepEqual(failed, [], 'Every character image inside app.asar must decode');
    await pet.screenshot({ path: path.join(output, 'pet-startup.png'), omitBackground: true });
    await pet.reload();
    await visibleCharacter();
    await pet.screenshot({ path: path.join(output, 'pet-reloaded.png'), omitBackground: true });
    assert.deepEqual(errors, [], 'The pet renderer must have no uncaught errors');
    await pet.evaluate(() => window.petAPI.openMenu());
    let menu;
    const menuDeadline = Date.now() + 15000;
    while (!menu && Date.now() < menuDeadline) {
      for (const page of application.windows()) {
        if (await page.title().catch(() => '') === '春日部控制台') menu = page;
      }
      if (!menu) await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(menu, 'The packaged control panel must open');
    menu.on('pageerror', error => errors.push(error.message));
    await menu.waitForSelector('#main-view');
    assert.equal(await menu.locator('#settings-view').isVisible(), false);
    for (const selector of ['#reminder-settings', '#activity-toggle', '#folder-cleanup-toggle', '[data-command="llmconfig"]']) {
      assert.equal(await menu.locator(selector).isVisible(), false, `${selector} belongs in settings`);
    }
    for (const command of ['friends', 'note', 'knowledge', 'passthrough', 'screen-help', 'size-reset', 'quit']) {
      assert.equal(await menu.locator(`#main-view [data-command="${command}"]`).isVisible(), true);
    }
    assert.equal(await menu.evaluate(() => {
      const view = document.getElementById('main-view');
      return view.scrollHeight <= view.clientHeight + 1 && document.querySelector('.menu').getBoundingClientRect().bottom <= innerHeight;
    }), true, 'Main screen must fit without clipping or scrolling');
    await menu.screenshot({ path: path.join(output, 'control-main.png'), omitBackground: true });
    await menu.locator('[data-view="settings"]').click();
    await menu.waitForSelector('#settings-view');
    assert.equal(await menu.locator('#main-view').isVisible(), false);
    await menu.locator('#reminder-minutes').fill('37');
    await menu.locator('#reminder-minutes').press('Tab');
    await pet.waitForFunction(async () => (await window.petAPI.getWalkingState()).intervalMinutes === 37);
    await menu.screenshot({ path: path.join(output, 'control-settings.png'), omitBackground: true });
    await menu.locator('[data-view="main"]').click();
    await menu.waitForSelector('#main-view');
    await menu.locator('[data-view="settings"]').click();
    assert.equal(await menu.locator('#reminder-minutes').inputValue(), '37');
    await menu.keyboard.press('Escape');
    await menu.waitForSelector('#main-view');
    await Promise.all([menu.waitForEvent('close'), menu.locator('#main-view [data-command="close-menu"]').click()]);
    assert.deepEqual(errors, [], 'Control panel navigation must have no uncaught errors');
    console.log('PASS: compact control panel, settings navigation, reminder save, back and Escape');
    fs.writeFileSync(path.join(output, 'result.json'), JSON.stringify({ executable, images: images.length, visible: true, reload: true }, null, 2));
    console.log(`PASS: packaged pet is visible on startup and reload; all ${images.length} character images decode`);
  } catch (error) {
    if (pet && !pet.isClosed()) await pet.screenshot({ path: path.join(output, 'failure.png'), omitBackground: true }).catch(() => {});
    throw error;
  } finally {
    await application.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
