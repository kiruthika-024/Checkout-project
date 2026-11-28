// tests/checkout.spec.js
// ──────────────────────────────────────────────────────────────────────────────
// Six automated checks for the YOLO Store checkout page.
// The Playwright webServer fixture starts server.js automatically.
// Each test navigates to '/' for a clean page load (no shared state).
// ──────────────────────────────────────────────────────────────────────────────

const { test, expect } = require('@playwright/test');

// Product prices — keep in sync with checkout.html
const PRICES = {
  'wireless-headphones': 79.99,
  'mechanical-keyboard': 49.99,
};

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Click "+" for a product n times. */
async function addQty(page, productId, n = 1) {
  const btn = page.locator(`[data-action="inc"][data-id="${productId}"]`);
  for (let i = 0; i < n; i++) await btn.click();
}

/** Click "−" for a product n times. */
async function removeQty(page, productId, n = 1) {
  const btn = page.locator(`[data-action="dec"][data-id="${productId}"]`);
  for (let i = 0; i < n; i++) await btn.click();
}

/** Navigate to the checkout page (clean state each call). */
async function openCheckout(page) {
  await page.goto('/');
  // Page is ready when the Place Order button is visible
  await expect(page.locator('#btn-place-order')).toBeVisible();
}

// ═════════════════════════════════════════════════════════════════════════════
// TC-01 — Successful checkout shows a confirmation
// ═════════════════════════════════════════════════════════════════════════════
test('TC-01 | Successful checkout shows order confirmation', async ({ page }) => {
  await openCheckout(page);

  // Add 1 Wireless Headphone + 2 Mechanical Keyboards
  await addQty(page, 'wireless-headphones', 1);
  await addQty(page, 'mechanical-keyboard', 2);

  await page.fill('#customer-name', 'Jane Smith');

  await page.click('#btn-place-order');

  // Confirmation panel becomes visible
  const confirmation = page.locator('#confirmation');
  await expect(confirmation).toBeVisible();

  // Name appears correctly
  await expect(page.locator('#conf-name')).toHaveText('Jane Smith');

  // Reference number matches expected pattern
  const ref = await page.locator('#conf-ref').textContent();
  expect(ref).toMatch(/^ORD-[A-Z0-9]{8}$/);

  // Checkout form is hidden — not a second form
  await expect(page.locator('#checkout-form-panel')).toBeHidden();
});

// ═════════════════════════════════════════════════════════════════════════════
// TC-02 — Missing required name field blocks checkout
// ═════════════════════════════════════════════════════════════════════════════
test('TC-02 | Missing required name field blocks checkout', async ({ page }) => {
  await openCheckout(page);

  // Add 1 item so the cart is not the problem
  await addQty(page, 'wireless-headphones', 1);
  // Leave Full Name blank

  await page.click('#btn-place-order');

  // Validation banner is visible and mentions the name
  const banner = page.locator('#validation-msg');
  await expect(banner).toBeVisible();
  await expect(banner).toContainText('Full Name is required');

  // Name input is highlighted invalid
  await expect(page.locator('#customer-name')).toHaveClass(/invalid/);

  // Inline field error shown
  await expect(page.locator('#name-error')).toBeVisible();

  // Confirmation is NOT shown
  await expect(page.locator('#confirmation')).toBeHidden();

  // Also verify empty-cart blocking: remove the headphone, click again
  await removeQty(page, 'wireless-headphones', 1);
  await page.click('#btn-place-order');
  await expect(banner).toContainText('cart is empty');
});

// ═════════════════════════════════════════════════════════════════════════════
// TC-03 — Quantity changes update the exact order total
// ═════════════════════════════════════════════════════════════════════════════
test('TC-03 | Changing quantities updates the displayed order total correctly', async ({ page }) => {
  await openCheckout(page);
  const totalEl = page.locator('#total-amount');

  // Scenario A: 2 Headphones
  await addQty(page, 'wireless-headphones', 2);
  await expect(totalEl).toHaveText(`$${(2 * PRICES['wireless-headphones']).toFixed(2)}`); // $159.98

  // Scenario B: add 3 Keyboards
  await addQty(page, 'mechanical-keyboard', 3);
  const expectedB = (2 * PRICES['wireless-headphones'] + 3 * PRICES['mechanical-keyboard']).toFixed(2);
  await expect(totalEl).toHaveText(`$${expectedB}`);  // $309.95

  // Scenario C: remove 1 Keyboard
  await removeQty(page, 'mechanical-keyboard', 1);
  const expectedC = (2 * PRICES['wireless-headphones'] + 2 * PRICES['mechanical-keyboard']).toFixed(2);
  await expect(totalEl).toHaveText(`$${expectedC}`);  // $259.96

  // Scenario D: remove all — total row hides
  await removeQty(page, 'wireless-headphones', 2);
  await removeQty(page, 'mechanical-keyboard', 2);
  await expect(page.locator('#summary-total')).toBeHidden();
  await expect(page.locator('.empty-note')).toBeVisible();
});

// ═════════════════════════════════════════════════════════════════════════════
// TC-04 — Rapid double-click produces exactly one confirmation (MT-02 automated)
// ═════════════════════════════════════════════════════════════════════════════
test('TC-04 | Rapid double-click on Place Order produces exactly one confirmation', async ({ page }) => {
  await openCheckout(page);

  await addQty(page, 'wireless-headphones', 1);
  await page.fill('#customer-name', 'Quick Click');

  // Fire two clicks in rapid succession using dispatchEvent to bypass
  // any Playwright click de-bounce, simulating a true double-click
  await page.locator('#btn-place-order').dispatchEvent('click');
  await page.locator('#btn-place-order').dispatchEvent('click');

  // Exactly one confirmation visible
  const confirmation = page.locator('#confirmation');
  await expect(confirmation).toBeVisible();

  // The name appears exactly once — there must not be two panels
  const confPanels = page.locator('#confirmation');
  await expect(confPanels).toHaveCount(1);

  // Reference number exists and is well-formed
  const ref = await page.locator('#conf-ref').textContent();
  expect(ref).toMatch(/^ORD-[A-Z0-9]{8}$/);

  // Checkout form remains hidden — no duplicate shown
  await expect(page.locator('#checkout-form-panel')).toBeHidden();
});

// ═════════════════════════════════════════════════════════════════════════════
// TC-05 — "Place Another Order" fully resets the page
// ═════════════════════════════════════════════════════════════════════════════
test('TC-05 | Place Another Order resets the page to a clean state', async ({ page }) => {
  await openCheckout(page);

  // Complete a successful order first
  await addQty(page, 'mechanical-keyboard', 2);
  await page.fill('#customer-name', 'Reset Tester');
  await page.fill('#customer-email', 'reset@example.com');
  await page.click('#btn-place-order');
  await expect(page.locator('#confirmation')).toBeVisible();

  // Click "Place Another Order"
  await page.click('#btn-new-order');

  // Form panel is back; confirmation is hidden
  await expect(page.locator('#checkout-form-panel')).toBeVisible();
  await expect(page.locator('#confirmation')).toBeHidden();

  // Form fields are cleared
  await expect(page.locator('#customer-name')).toHaveValue('');
  await expect(page.locator('#customer-email')).toHaveValue('');

  // Cart is empty: total row hidden, empty note shown
  await expect(page.locator('#summary-total')).toBeHidden();
  await expect(page.locator('.empty-note')).toBeVisible();

  // Quantity displays all read 0
  for (const p of Object.keys(PRICES)) {
    await expect(page.locator(`[data-qty-for="${p}"]`)).toHaveText('0');
  }

  // Place Order button is re-enabled and shows correct label
  const btn = page.locator('#btn-place-order');
  await expect(btn).toBeEnabled();
  await expect(btn).toHaveText('Place Order');
});

// ═════════════════════════════════════════════════════════════════════════════
// TC-06 — Invalid email format is caught and blocks checkout
// ═════════════════════════════════════════════════════════════════════════════
test('TC-06 | Invalid email format blocks checkout with a clear message', async ({ page }) => {
  await openCheckout(page);

  await addQty(page, 'wireless-headphones', 1);
  await page.fill('#customer-name', 'Valid Name');
  await page.fill('#customer-email', 'not-a-valid-email');  // malformed

  await page.click('#btn-place-order');

  // Validation banner appears and mentions email
  const banner = page.locator('#validation-msg');
  await expect(banner).toBeVisible();
  await expect(banner).toContainText('Email address is not valid');

  // Email input is marked invalid
  await expect(page.locator('#customer-email')).toHaveClass(/invalid/);

  // Inline error shown
  await expect(page.locator('#email-error')).toBeVisible();

  // Confirmation is hidden
  await expect(page.locator('#confirmation')).toBeHidden();

  // Fix the email → validation clears on input
  await page.fill('#customer-email', 'valid@example.com');
  await expect(page.locator('#customer-email')).not.toHaveClass(/invalid/);
  await expect(page.locator('#email-error')).toBeHidden();

  // Now placing order succeeds
  await page.click('#btn-place-order');
  await expect(page.locator('#confirmation')).toBeVisible();
});
