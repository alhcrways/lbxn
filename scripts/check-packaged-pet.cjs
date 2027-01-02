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
    fs.writeFileSync(path.join(output, 'result.json'), JSON.stringify({ executable, images: images.length, visible: true, reload: true }, null, 2));
    console.log(`PASS: packaged pet is visible on startup and reload; all ${images.length} character images decode`);
  } catch (error) {
    if (pet && !pet.isClosed()) await pet.screenshot({ path: path.join(output, 'failure.png'), omitBackground: true }).catch(() => {});
    throw error;
  } finally {
    await application.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
