// Business module E2E. Run: npm run build && node e2e/business.cjs
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const URL = 'http://localhost:4180/';
let failures = 0;
const check = (n, c, x = '') => { console.log(`${c ? '✓' : '✗'} ${n}${x ? ' — ' + x : ''}`); if (!c) failures++; };
const has = (page, t, timeout = 4000) => page.getByText(t).first().waitFor({ timeout }).then(() => true, () => false);
const stat = async (page, label) => (await page.locator('.card', { hasText: label }).first().locator('.tabular-nums').first().innerText()).trim();

async function addEntry(page, { kind, amount, desc, category, mirror }) {
  await page.getByRole('button', { name: 'Add business entry' }).first().click();
  const d = page.getByRole('dialog');
  await d.getByRole('tab', { name: kind }).click();
  await d.getByLabel('Business amount').fill(amount);
  if (desc) await d.getByLabel('Business description').fill(desc);
  if (category) await d.getByLabel('Business category').selectOption(category);
  if (mirror === false) await d.getByLabel('Also add to household').uncheck();
  await d.getByRole('button', { name: 'Save', exact: true }).click();
}

(async () => {
  const server = spawn('npx', ['vite', 'preview', '--port', '4180', '--strictPort'], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 2500));
  const browser = await chromium.launch();
  const errors = [];
  try {
    // ---- Couple with a household AND a business (Duda & Patrick) ----
    const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(URL); await page.evaluate(() => localStorage.clear()); await page.reload();
    await page.getByRole('link', { name: 'Add our first account' }).click();
    await page.getByRole('button', { name: '+ Add account' }).click();
    await page.getByPlaceholder('e.g. CommBank Everyday').fill('Home Everyday');
    await page.getByPlaceholder('0.00').fill('1000');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.goto(URL);
    const homeSpentBefore = await stat(page, 'Expenses this month');

    await page.goto(URL + '#/business');
    await page.getByLabel('Business name').fill('Purify Cleaning');
    await page.getByRole('button', { name: 'Turn on the business module' }).click();
    check('business turned on → setup', await has(page, 'Business setup'));
    await page.getByLabel('Registered for GST').check();
    await page.getByRole('button', { name: 'Save details' }).click();
    await page.getByRole('button', { name: '+ Add account' }).click();
    await page.getByLabel('Business account name').fill('ANZ Business');
    await page.getByLabel('Business account balance').fill('2000');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    check('switcher Home/Business visible', (await page.getByRole('tab', { name: '🏢 Business' }).count()) > 0);

    await addEntry(page, { kind: 'Income', amount: '1100', desc: 'Invoice 101 – bond clean', category: 'Services' });
    await addEntry(page, { kind: 'Cost', amount: '220', desc: 'Cleaning products', category: 'Supplies & materials' });
    await addEntry(page, { kind: 'Cost', amount: '15', desc: 'Stripe fees', category: 'Bank & merchant fees' }); // GST-free by default
    await addEntry(page, { kind: 'Owner drawing', amount: '300', desc: 'weekly pay' });

    // own cost category + subcategory created from the form
    await page.getByRole('button', { name: 'Add business entry' }).first().click();
    {
      const d = page.getByRole('dialog');
      await d.getByRole('tab', { name: 'Cost' }).click();
      await d.getByLabel('Business amount').fill('0.01');
      await d.getByLabel('Business description').fill('test cat');
      await d.getByLabel('Business category').selectOption('__new__');
      await d.getByLabel('New business category name').fill('Uniforms');
      await d.getByRole('button', { name: 'Save', exact: true }).click();
    }
    await page.goto(URL + '#/categories');
    check('business tab lists the new category', (await has(page, '🏢 Business categories')) && (await has(page, 'Uniforms')));
    await page.getByLabel('New subcategory in Uniforms').fill('Polos');
    await page.getByRole('button', { name: 'Add subcategory to Uniforms' }).click();
    check('business subcategory added', await has(page, 'Polos'));
    await page.goto(URL + '#/business/transactions');
    await page.getByRole('button', { name: 'Edit test cat' }).click();
    await page.getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('button', { name: 'Confirm' }).click();

    await page.goto(URL + '#/business');
    await page.waitForTimeout(300);
    check('revenue ex GST', (await stat(page, 'Revenue ·')) === '$1,000.00', await stat(page, 'Revenue ·'));
    check('costs ex GST (fees GST-free)', (await stat(page, 'Operating costs')) === '$215.00', await stat(page, 'Operating costs'));
    check('profit (drawing is not a cost)', (await stat(page, 'Profit')) === '$785.00', await stat(page, 'Profit'));
    check('GST to pay this quarter', (await stat(page, 'GST to pay')) === '$80.00', await stat(page, 'GST to pay'));
    check('business cash', (await stat(page, 'Business cash')) === '$2,565.00', await stat(page, 'Business cash'));

    await page.goto(URL + '#/business/tax');
    check('BAS table shown', await has(page, 'BAS — GST by quarter'));
    check('P&L shown', await has(page, 'Profit & loss'));

    // Household: the drawing arrives as income; business costs don't touch household spending
    await page.getByRole('tab', { name: '🏠 Home' }).click();
    await page.waitForTimeout(300);
    check('switching to Home works', !page.url().includes('#/business'), page.url());
    check('household spending unaffected by business', (await stat(page, 'Expenses this month')) === homeSpentBefore, `${homeSpentBefore} → ${await stat(page, 'Expenses this month')}`);
    check('drawing shows as household income', (await stat(page, 'Income this month')) === '$300.00', await stat(page, 'Income this month'));
    await page.goto(URL + '#/accounts');
    check('household account received the drawing', await has(page, '$1,300.00'));

    // Delete the drawing → household income disappears too
    await page.goto(URL + '#/business/transactions');
    await page.getByRole('button', { name: 'Edit weekly pay' }).click();
    await page.getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('button', { name: 'Confirm' }).click();
    await page.getByRole('tab', { name: '🏠 Home' }).click();
    await page.waitForTimeout(300);
    check('deleting drawing removes household income', (await stat(page, 'Income this month')) === '$0.00');

    // Job costing: 3h job, charged $330 (incl GST), $55 materials, $22 taxi, 10 km → kept $55.30/h
    await page.goto(URL + '#/business/jobs');
    await page.getByRole('button', { name: '+ New job' }).click();
    await page.getByLabel('Job name').fill('Bond clean – Bondi');
    await page.getByLabel('Hours').fill('3');
    await page.getByLabel('Km driven').fill('10');
    await page.getByLabel('Amount charged').fill('330');
    await page.getByLabel('Materials cost').fill('55');
    await page.getByLabel('Travel cost').fill('22');
    await page.getByRole('button', { name: 'Add job' }).click();
    check('job detail opens', await has(page, 'What you really kept'));
    check('job: kept per hour', await has(page, '$55.30/h'));
    check('job: earned per hour', await has(page, '$100.00/h'));
    await page.getByRole('button', { name: '+ Other cost' }).click();
    await page.getByRole('dialog').getByLabel('Business amount').fill('11');
    await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();
    check('extra cost updates the job', await has(page, '$52.80/h')); // (300-50-20-8.80-10)=211.20 ×0.75=158.40 ÷3
    await page.keyboard.press('Escape');
    check('jobs list shows the job', await has(page, 'Bond clean – Bondi'));
    await page.goto(URL + '#/business');
    check('overview shows kept per hour', await has(page, 'Kept per hour (jobs)'));

    // If the mode setting got lost (e.g. overwritten by an older app version), Business still shows
    await page.evaluate(() => { const k = 'our-money-dashboard:data:v1'; const d = JSON.parse(localStorage.getItem(k)); delete d.settings.appMode; localStorage.setItem(k, JSON.stringify(d)); });
    await page.goto(URL + '#/business'); await page.reload();
    await page.waitForTimeout(500);
    check('business switcher shown even without a saved mode', (await page.locator('[role=tab]:visible', { hasText: '🏢 Business' }).count()) > 0);
    check('business bottom bar shown', (await page.getByTestId('bottom-nav').getByText('Tax & BAS').count()) > 0 && (await page.getByTestId('bottom-nav').getByText('Bills').count()) === 0);

    // ---- Friend who only has a business ----
    const p2 = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    p2.on('pageerror', (e) => errors.push(e.message));
    await p2.goto(URL); await p2.evaluate(() => localStorage.clear()); await p2.reload();
    await p2.getByLabel('Your name').fill('Ana');
    await p2.getByRole('button', { name: 'Use it for a business only' }).click();
    await p2.getByLabel('Business name').fill('Ana Hair Studio');
    await p2.getByRole('button', { name: 'Turn on the business module' }).click();
    check('business-only: no household switcher', (await p2.getByRole('tab', { name: '🏠 Home' }).count()) === 0);
    check('business-only: business nav', await has(p2, 'Tax & BAS'));
    await p2.goto(URL);
    await p2.waitForTimeout(300);
    check('business-only: home redirects to business', p2.url().includes('#/business'), p2.url());
    await addEntry(p2, { kind: 'Income', amount: '500', desc: 'Client cut & colour', category: 'Services' });
    await p2.goto(URL + '#/business');
    check('not GST registered: full amount is revenue', (await stat(p2, 'Revenue ·')) === '$500.00', await stat(p2, 'Revenue ·'));
    await p2.reload();
    check('business data persists', (await stat(p2, 'Revenue ·')) === '$500.00');

    // Create a business account straight from the entry form
    await p2.getByRole('button', { name: 'Add business entry' }).first().click();
    {
      const d = p2.getByRole('dialog');
      await d.getByRole('tab', { name: 'Income' }).click();
      await d.getByLabel('Business amount').fill('250');
      await d.getByLabel('Business description').fill('Client blow-dry');
      await d.getByLabel('Business account', { exact: true }).selectOption('__new__');
      await d.getByLabel('New business account name').fill('Ana Bank');
      await d.getByLabel('New business account balance').fill('100');
      await d.getByRole('button', { name: 'Save', exact: true }).click();
    }
    await p2.goto(URL + '#/business/settings');
    check('account created from the entry form', (await has(p2, 'Ana Bank')) && (await has(p2, '$350.00')));

    // Forecast: plan $7,000/month turnover → next FY $84,000 → GST warning + tax estimate
    await p2.goto(URL + '#/business/forecast');
    await p2.getByRole('tab', { name: 'Type our own plan' }).click();
    await p2.getByLabel('Planned turnover per month').fill('7000');
    await p2.getByLabel('Planned costs per month').fill('1500');
    await p2.getByRole('button', { name: 'Save forecast settings' }).click();
    check('forecast: next FY turnover', (await stat(p2, 'Turnover ·')) === '$84,000.00', await stat(p2, 'Turnover ·'));
    check('forecast: GST threshold warning', await has(p2, 'above the'));
    check('forecast: month GST kicks in', await has(p2, "you'd pass the threshold around"));
    check('forecast: simple % by default (25% of $66,000)', (await stat(p2, 'Tax to plan for')) === '$16,500.00', await stat(p2, 'Tax to plan for'));
    // Suggest the % from last year's income, with the Medicare levy exemption
    await p2.getByRole('button', { name: 'Edit' }).click();
    await p2.getByLabel('My Medicare exemption').check();
    await p2.getByLabel('My last year income').fill('46000');
    await p2.getByRole('button', { name: /Suggest my percent/ }).click();
    check('suggested % from $46k income without Medicare', (await p2.getByLabel('My tax percent').inputValue()) === '31.5', await p2.getByLabel('My tax percent').inputValue());
    await p2.getByRole('button', { name: 'Save forecast settings' }).click();
    check('forecast uses the suggested %', (await stat(p2, 'Tax to plan for')) === '$20,790.00', await stat(p2, 'Tax to plan for'));
    // Australian tax tables: business only, then with salary
    await p2.getByRole('button', { name: 'Edit' }).click();
    await p2.getByRole('tab', { name: 'Australian tax tables' }).click();
    await p2.getByLabel('My Medicare exemption').uncheck();
    await p2.getByRole('button', { name: 'Save forecast settings' }).click();
    check('tax tables: business only', (await stat(p2, 'Tax to plan for')) === '$11,362.00', await stat(p2, 'Tax to plan for'));
    check('tax tables: warns salary makes it higher', await has(p2, 'taxed on top'));
    await p2.getByRole('button', { name: 'Edit' }).click();
    await p2.getByLabel('Include our salaries').check();
    await p2.getByLabel('My yearly salary').fill('60000');
    await p2.getByRole('button', { name: 'Save forecast settings' }).click();
    check('tax tables: with salary', (await stat(p2, 'Tax to plan for')) === '$21,220.00', await stat(p2, 'Tax to plan for'));
    // Accountant notes: written once, shown on Forecast and Tax & BAS
    await p2.getByRole('button', { name: 'Add', exact: true }).click();
    await p2.getByLabel('Accountant notes').fill('Set aside 30% every month. Keep all receipts.');
    await p2.getByRole('button', { name: 'Save notes' }).click();
    await p2.goto(URL + '#/business/tax');
    check('accountant notes shown on Tax & BAS', await has(p2, 'Set aside 30% every month.'));
    // Editable tax rules in Setup
    await p2.goto(URL + '#/business/settings');
    check('tax rules section in Setup', await has(p2, 'Tax rules (editable)'));
  } catch (e) {
    console.error(e); failures++;
  } finally {
    check('no runtime errors', errors.length === 0, errors.join(' | '));
    await browser.close(); server.kill();
    console.log(failures ? `\n${failures} check(s) failed` : '\nAll business checks passed');
    process.exit(failures ? 1 : 0);
  }
})();
