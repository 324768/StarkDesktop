const assert = require("node:assert/strict");

// Exercises the built Electron window. Intercept only the native menu popup so
// the smoke test does not grab system input or open another app's menu.
module.exports = async function checkWindowsTitlebar({ app, page }) {
  if (process.platform !== "win32") return;
  const menu = page.locator(".windows-app-menu");
  await menu.waitFor();
  const initial = await app.evaluate(({ BrowserWindow, Menu }) => {
    const win = BrowserWindow.getAllWindows().find(w => w.isVisible());
    const popup = Menu.getApplicationMenu();
    const original = popup.popup;
    globalThis.windowsMenuProbe = [];
    popup.popup = function (opts) {
      globalThis.windowsMenuProbe.push(opts.window === win && opts.x >= 0 && opts.y >= 32);
      if (globalThis.windowsMenuProbe.length === 2) popup.popup = original;
    };
    return { bounds: win.getBounds(), menu: win.isMenuBarVisible(), labels: popup.items.map(i => i.label) };
  });
  assert.equal(initial.menu, false);
  assert.deepEqual(initial.labels, ["编辑", "视图", "窗口"]);
  await menu.click();
  // Playwright's DOM key events bypass Electron's before-input-event.
  const openings = await app.evaluate(({ BrowserWindow }) => {
    const { webContents } = BrowserWindow.getAllWindows().find(w => w.isVisible());
    webContents.sendInputEvent({ type: "keyDown", keyCode: "F10" });
    webContents.sendInputEvent({ type: "keyUp", keyCode: "F10" });
    return globalThis.windowsMenuProbe;
  });
  assert.deepEqual(openings, [true, true]);
  const sheet = await page.evaluateHandle(() => document.querySelector("#stark-appearance-runtime-css")?.sheet);
  await page.locator(".sidebar-row1 .sidebar-toggle-btn").click();
  await page.waitForFunction(() => document.querySelector("aside.sidebar")?.offsetWidth === 0);
  assert.ok(await page.evaluate(() =>
    document.querySelector(".topbar.sidebar-collapsed .sidebar-toggle-btn").getBoundingClientRect().left >=
    document.querySelector(".windows-app-menu").getBoundingClientRect().right));
  await page.locator(".topbar.sidebar-collapsed .sidebar-toggle-btn").click();
  await page.waitForFunction(() => document.querySelector("aside.sidebar")?.offsetWidth === 248);
  assert.equal(await page.evaluate(previous =>
    !!previous && previous === document.querySelector("#stark-appearance-runtime-css")?.sheet, sheet), true);
  await sheet.dispose();
  const bounds = async width => {
    await app.evaluate(({ BrowserWindow }, size) => {
      const win = BrowserWindow.getAllWindows().find(w => w.isVisible());
      win.setBounds(size, false);
    }, { ...initial.bounds, width });
    // Windows may exclude the resize borders from the renderer's outerWidth.
    await page.waitForFunction(w => Math.abs(window.outerWidth - w) < 24, width);
  };
  try {
    for (const width of new Set([1020, initial.bounds.width])) {
      await bounds(width);
      if (process.env.STARK_QA_CAPTURE) {
        await page.screenshot({ path: require("node:path").join(process.env.STARK_QA_CAPTURE, "bar-" + width + ".png") });
      }
      const layout = await page.evaluate(() => {
        const control = selector => document.querySelector(selector);
        const rect = selector => control(selector).getBoundingClientRect();
        const style = selector => getComputedStyle(control(selector));
        const menu = rect(".windows-app-menu");
        const toggle = rect(".sidebar-toggle-btn");
        const top = rect(".topbar");
        const title = rect(".thread-title-btn");
        const caption = navigator.windowControlsOverlay?.getTitlebarAreaRect();
        return {
          start: menu.x, menuWidth: menu.width, gap: toggle.x - menu.right,
          height: top.height, aligned: Math.abs(menu.y + menu.height / 2 - title.y - title.height / 2) < 2,
          font: parseFloat(style(".thread-title-btn").fontSize),
          fontMatches: style(".thread-title-btn").fontFamily === style(".brand-switcher").fontFamily,
          navigation: [...document.querySelectorAll(".sidebar-row1 button")].map(b => b.getBoundingClientRect().width),
          drag: style(".topbar").webkitAppRegion,
          clear: caption?.width > 0 && rect(".topbar-right").right <= caption.right,
        };
      });
      assert.ok(layout.start < 16 && layout.gap >= 0 && layout.menuWidth >= 32, JSON.stringify(layout));
      assert.ok(layout.aligned && layout.height >= 42 && layout.clear, JSON.stringify(layout));
      assert.ok(layout.font >= 15 && layout.fontMatches && layout.navigation.every(w => w >= 32), JSON.stringify(layout));
      assert.equal(layout.drag, "drag");
    }
  } finally {
    await bounds(initial.bounds.width);
  }
  console.log("Windows title bar aligned at minimum and standard widths, with native menu and caption controls");
};
