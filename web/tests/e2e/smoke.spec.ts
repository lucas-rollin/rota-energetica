import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

async function assertNoSeriousA11yViolations(
  page: import('@playwright/test').Page,
  label: string
) {
  // A theme toggle starts `transition-colors` fades; auditing mid-fade measures blended colors.
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every((a) => !(a instanceof CSSTransition) || a.playState !== 'running')
  );

  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();

  const seriousOrCritical = results.violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious'
  );
  const moderate = results.violations.filter((v) => v.impact === 'moderate');

  expect(
    seriousOrCritical,
    `Expected zero critical/serious WCAG AA violations (${label}), got:\n${seriousOrCritical
      .map(
        (v) =>
          `[${v.impact}] ${v.id}: ${v.help} (${v.nodes.length} nodes: ${v.nodes
            .slice(0, 3)
            .map((n) => n.target.join(' '))
            .join(', ')})`
      )
      .join('\n')}`
  ).toEqual([]);

  expect(
    moderate,
    `Expected zero moderate WCAG AA violations (${label}), got:\n${moderate
      .map(
        (v) =>
          `[${v.impact}] ${v.id}: ${v.help} (${v.nodes.length} nodes: ${v.nodes
            .slice(0, 3)
            .map((n) => n.target.join(' '))
            .join(', ')})`
      )
      .join('\n')}`
  ).toEqual([]);
}

async function waitForSimulatorHydrated(page: import('@playwright/test').Page) {
  // `@astrojs/react` wraps `hydrateRoot` in `startTransition`, so `[ssr]` is removed before React commits.
  await page
    .locator('astro-island[opts*="Simulator"]:not([ssr])')
    .waitFor({ timeout: 15_000 });
  await page.waitForFunction(
    () => {
      const btn = document.querySelector('astro-island[opts*="Simulator"] button');
      return (
        btn !== null && Object.keys(btn).some((key) => key.startsWith('__reactProps$'))
      );
    },
    { timeout: 15_000 }
  );
}

test.describe('Rota Energética E2E smoke suite', () => {
  test('home page renders all major sections with zero uncaught errors', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const failedResponses: string[] = [];

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.status() >= 400 && res.url().includes('/rota-energetica/')) {
        failedResponses.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.goto('/rota-energetica/');
    await expect(page.locator('#hero-title')).toHaveText('Rota Energética');

    for (const id of [
      '#simulador',
      '#historico',
      '#emissoes',
      '#corredores',
      '#benchmark-global',
    ]) {
      const section = page.locator(id);
      await section.scrollIntoViewIfNeeded();
      await expect(section).toBeVisible();
    }

    expect(pageErrors).toEqual([]);
    expect(failedResponses).toEqual([]);
  });

  test('simulator preset selection recalculates comparative powertrain cards', async ({
    page,
  }) => {
    await page.goto('/rota-energetica/');
    await waitForSimulatorHydrated(page);

    const cardsRegion = page.locator(
      'section[aria-label="Métricas Comparativas por Trem de Força"]'
    );
    await expect(cardsRegion).toBeVisible();
    const initialCardsText = await cardsRegion.innerText();

    const regionalPreset = page.getByRole('button', { name: /Regional/ });
    await regionalPreset.click();
    await expect(regionalPreset).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#tuner-mileage')).toHaveValue('50000');

    await expect(cardsRegion).not.toHaveText(initialCardsText, {
      useInnerText: true,
      timeout: 15_000,
    });

    const longHaulPreset = page.getByRole('button', { name: /Longa Distância/ });
    await longHaulPreset.click();
    await expect(longHaulPreset).toHaveAttribute('aria-pressed', 'true');

    await expect(cardsRegion).toContainText('Menor TCO');
    await expect(cardsRegion).not.toContainText('Menor Emissão WtW');
  });

  test('residual scenario updates both TCO and Payback charts consistently', async ({
    page,
  }) => {
    await page.goto('/rota-energetica/');
    await waitForSimulatorHydrated(page);

    const tcoRegion = page.getByRole('region', { name: /Composição do TCO/ });
    const paybackRegion = page.getByRole('region', {
      name: /Evolução dos Custos Acumulados e Payback/,
    });
    await expect(tcoRegion).toBeVisible();
    await expect(paybackRegion).toBeVisible();

    await expect(paybackRegion).toContainText('Elétrico: 5 anos com a revenda');

    await tcoRegion
      .getByRole('button', { name: 'Ver dados em tabela acessível' })
      .click();
    await paybackRegion
      .getByRole('button', { name: 'Ver dados em tabela acessível' })
      .click();

    const tcoTable = tcoRegion.locator('table');
    const paybackResaleRow = paybackRegion
      .locator('table tbody tr')
      .filter({ hasText: 'Fim do Ano 5 (após revenda / TCO)' });

    await expect(paybackResaleRow).toBeVisible();
    const initialResaleText = await paybackResaleRow.innerText();
    const initialTcoText = await tcoTable.innerText();

    // Extract Elétrico TCO from TCO table and confirm it matches Payback resale row
    const eletricoTcoCell = await tcoTable
      .locator('tbody tr')
      .filter({ hasText: 'Elétrico' })
      .locator('td')
      .last()
      .innerText();
    expect(initialResaleText).toContain(eletricoTcoCell);

    // Switch residual scenario to Alto (+15pp) and verify both tables update in sync
    const highResidualBtn = page.getByRole('button', { name: 'Alto (+15pp)' });
    await highResidualBtn.click();
    await expect(highResidualBtn).toHaveAttribute('aria-pressed', 'true');

    await expect(tcoTable).not.toHaveText(initialTcoText, {
      useInnerText: true,
      timeout: 15_000,
    });
    await expect(paybackResaleRow).not.toHaveText(initialResaleText, {
      useInnerText: true,
      timeout: 15_000,
    });

    const updatedEletricoTcoCell = await tcoTable
      .locator('tbody tr')
      .filter({ hasText: 'Elétrico' })
      .locator('td')
      .last()
      .innerText();
    await expect(paybackResaleRow).toContainText(updatedEletricoTcoCell);
  });

  test('TCO sensitivity tornado shows break-evens and accessible table, and Payback renders crossover pins', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/rota-energetica/');
    await waitForSimulatorHydrated(page);

    const tcoRegion = page.getByRole('region', {
      name: /(Composição|Sensibilidade) do TCO/,
    });
    const paybackRegion = page.getByRole('region', {
      name: /Evolução dos Custos Acumulados e Payback/,
    });

    // Payback chart renders SVG markPoint labels for operational crossover (~X,Xa) and Revenda
    const paybackSvg = paybackRegion.locator('[role="img"] svg');
    await expect(paybackSvg).toContainText(/~\d+,\da/);
    await expect(paybackSvg).toContainText('Revenda');
    await expect(paybackRegion).toContainText('Elétrico: 5 anos com a revenda');

    // Switch TCO chart to Sensibilidade mode: tornado for Elétrico vs Diesel by default
    const sensitivityBtn = tcoRegion.getByRole('button', { name: 'Sensibilidade' });
    await sensitivityBtn.click();
    await expect(sensitivityBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(tcoRegion).toContainText('Sensibilidade do TCO');
    await expect(tcoRegion).toContainText('Elétrico mais barato');
    const tornadoSvg = tcoRegion.locator('[role="img"] svg');
    await expect(tornadoSvg).toContainText('Empate com Diesel');
    await expect(tornadoSvg).toContainText('Preço de aquisição');
    await expect(tcoRegion.getByRole('list', { name: 'Pontos de empate' })).toContainText(
      'Preço do diesel'
    );

    // Switching the compared alternative updates directional cue and break-evens
    await tcoRegion.getByRole('button', { name: 'GNV', exact: true }).click();
    await expect(tcoRegion).toContainText('GNV mais barato');
    await expect(tcoRegion.getByRole('list', { name: 'Pontos de empate' })).toContainText(
      'Preço do GNV'
    );

    await tcoRegion
      .getByRole('button', { name: 'Ver dados em tabela acessível' })
      .click();
    const table = tcoRegion.locator('table');
    await expect(table).toBeVisible();
    await expect(table).toContainText('Faixa testada');
    await expect(table).toContainText('Inverte a vantagem?');
    await expect(table).toContainText('Ponto de empate');
    for (const driver of ['Preço do diesel', 'Distância anual', 'Taxa de desconto']) {
      await expect(table.locator('tbody')).toContainText(driver);
    }

    expect(pageErrors).toEqual([]);
  });

  test('price history shows an error with retry when the series chunk fails to load', async ({
    page,
  }) => {
    // Matches both Vite production chunks (`_astro/prices_history.<hash>.js`) and dev URLs (`prices_history.json`).
    const historyChunk = /prices_history.*\.(?:js|json)/;
    await page.route(historyChunk, (route) => route.abort());
    await page.goto('/rota-energetica/');
    const historicoSection = page.locator('#historico');
    await historicoSection.scrollIntoViewIfNeeded();

    const region = historicoSection.getByRole('region', { name: /Histórico Semanal/ });
    const alert = region.getByRole('alert');
    await expect(alert).toContainText('Não foi possível carregar a série histórica', {
      timeout: 15_000,
    });

    await page.unroute(historyChunk);
    await alert.getByRole('button', { name: 'Tentar novamente' }).click();
    await expect(alert).toBeHidden({ timeout: 15_000 });
    await expect(region.getByText('Carregando série histórica de preços...')).toBeHidden({
      timeout: 15_000,
    });
  });

  test('corridors map shows an error with retry when the GeoJSON chunk fails to load', async ({
    page,
  }) => {
    const geoChunk = /brazil_states\.geo.*\.(?:js|json)/;
    await page.route(geoChunk, (route) => route.abort());
    await page.goto('/rota-energetica/');
    const corredoresSection = page.locator('#corredores');
    await corredoresSection.scrollIntoViewIfNeeded();

    const alert = corredoresSection.getByRole('alert');
    await expect(alert).toContainText('Não foi possível carregar a malha territorial.', {
      timeout: 15_000,
    });

    await page.unroute(geoChunk);
    await alert.getByRole('button', { name: 'Tentar novamente' }).click();
    await expect(alert).toBeHidden({ timeout: 15_000 });
    await expect(
      corredoresSection.getByText('Carregando malha territorial...')
    ).toBeHidden({
      timeout: 15_000,
    });
  });

  test('price history island loads JSON series, switches units, and displays accessible table', async ({
    page,
  }) => {
    await page.goto('/rota-energetica/');
    const historicoSection = page.locator('#historico');
    await historicoSection.scrollIntoViewIfNeeded();
    await page
      .locator('astro-island[opts*="PriceHistoryChart"]:not([ssr])')
      .waitFor({ timeout: 15_000 });

    const region = historicoSection.getByRole('region', {
      name: /Histórico Semanal/,
    });
    await expect(region).toBeVisible();
    await expect(region.getByText('Carregando série histórica de preços...')).toBeHidden({
      timeout: 15_000,
    });

    const brentBtn = region.getByRole('button', { name: 'Brent 1987+' });
    await brentBtn.click();
    await expect(brentBtn).toHaveAttribute('aria-pressed', 'true');
    const originalBtn = region.getByRole('button', { name: 'Original' });
    await expect(originalBtn).toHaveAttribute('aria-pressed', 'true');

    const tableBtn = region.getByRole('button', {
      name: 'Ver dados em tabela acessível',
    });
    await tableBtn.click();
    await expect(tableBtn).toHaveAttribute('aria-pressed', 'true');

    const table = region.locator('table');
    await expect(table).toBeVisible();
    await expect(table).toContainText('Semana ISO');
    await expect(table).toContainText('Brent');
    await expect(table.locator('tbody tr').first()).toBeVisible();
  });

  test('corridors island switches corridor selection, toggles HPC stations, and opens station table', async ({
    page,
  }) => {
    await page.goto('/rota-energetica/');
    const corredoresSection = page.locator('#corredores');
    await corredoresSection.scrollIntoViewIfNeeded();
    await page
      .locator('astro-island[opts*="CorridorInfrastructureMap"]:not([ssr])')
      .waitFor({ timeout: 15_000 });

    const select = page.locator('#map-corridor-select');
    await expect(select).toBeVisible();

    const secondValue = await select.locator('option').nth(1).getAttribute('value');
    expect(secondValue).toBeTruthy();
    await select.selectOption(secondValue!);
    await expect(select).toHaveValue(secondValue!);

    const hpcToggle = corredoresSection.getByRole('checkbox', {
      name: /Eletropostos HPC/,
    });
    await hpcToggle.check();
    await expect(hpcToggle).toBeChecked();
    await expect(corredoresSection).toContainText('Ressalva para eletropostos HPC');
    await expect(corredoresSection).toContainText('MCS (≥400 kW)');

    const highFlowToggle = corredoresSection.getByRole('checkbox', {
      name: /Apenas alta vazão/,
    });
    await expect(highFlowToggle).toBeChecked();
    await highFlowToggle.uncheck();
    await expect(highFlowToggle).not.toBeChecked();
    await highFlowToggle.check();

    await expect(corredoresSection).toContainText('Diesel B15');
    await expect(corredoresSection).toContainText(/-\d+,\d+%/);

    const coverageToggleBtn = corredoresSection.getByRole('button', {
      name: 'Área de Cobertura',
    });
    await expect(coverageToggleBtn).toBeVisible();
    await expect(coverageToggleBtn).toHaveAttribute('aria-pressed', 'false');
    await coverageToggleBtn.click();
    await expect(coverageToggleBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(corredoresSection).toContainText('Área combinada de cobertura');
    await coverageToggleBtn.click();
    await expect(coverageToggleBtn).toHaveAttribute('aria-pressed', 'false');

    const tableBtn = corredoresSection.getByRole('button', { name: /^Tabela \(/ });
    await tableBtn.click();
    await expect(tableBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(
      corredoresSection.getByRole('table', { name: 'Lista de pontos rodoviários' })
    ).toBeVisible();
  });

  test('simulator input validation clamps or reverts without NaN or errors', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/rota-energetica/');
    await waitForSimulatorHydrated(page);

    const fleetInput = page.locator('#tuner-fleet-size');
    await fleetInput.fill('-5');
    await expect(fleetInput).toHaveValue('1');

    await fleetInput.fill('');
    await fleetInput.blur();
    await expect(fleetInput).toHaveValue('1');

    await fleetInput.fill('500');
    await fleetInput.blur();
    await expect(fleetInput).toHaveValue('300');
    await fleetInput.fill('1');

    const mileageInput = page.locator('#tuner-mileage');
    await mileageInput.fill('-10000');
    await mileageInput.blur();

    const cardsRegion = page.locator(
      'section[aria-label="Métricas Comparativas por Trem de Força"]'
    );
    await expect(cardsRegion).toBeVisible();
    const cardsText = await cardsRegion.innerText();
    expect(cardsText).not.toMatch(/NaN|Infinity/);

    await page.getByRole('button', { name: /Todos os parâmetros e fontes/ }).click();

    const drawerSection = page.getByRole('dialog', {
      name: 'Parâmetros Completos, Selos de Qualidade e Fontes',
    });
    await expect(drawerSection).toBeVisible();

    const checks: { tabLabel: RegExp; inputId: string }[] = [
      { tabLabel: /Diesel B/, inputId: '#diesel-consumption-number' },
      { tabLabel: /^GNV$/, inputId: '#gnv-consumption-number' },
      { tabLabel: /Elétrico \(BEV\)/, inputId: '#eletrico-consumption-number' },
    ];

    for (const { tabLabel, inputId } of checks) {
      await drawerSection.getByRole('tab', { name: tabLabel }).click();
      const input = drawerSection.locator(inputId);
      const original = await input.inputValue();
      await input.fill('0');
      await expect(
        drawerSection.getByText(/Valor deve ser maior que zero/)
      ).toBeVisible();
      await input.blur();
      // An invalid draft reverts instead of snapping to the minimum.
      await expect(input).toHaveValue(original);
    }

    await drawerSection.getByRole('tab', { name: /Diesel B/ }).click();
    const dieselConsumption = drawerSection.locator('#diesel-consumption-number');
    const originalDiesel = await dieselConsumption.inputValue();
    await dieselConsumption.fill('-3');
    await expect(drawerSection.getByText(/Valor deve ser maior que zero/)).toBeVisible();
    await dieselConsumption.blur();
    await expect(dieselConsumption).toHaveValue(originalDiesel);

    await drawerSection.getByRole('tab', { name: /Globais/ }).click();
    const discountInput = drawerSection.locator('#param-discount-rate-number');
    await discountInput.fill('0');
    await expect(drawerSection.getByText(/Informe uma fração/)).toBeHidden();
    await discountInput.blur();
    await expect(discountInput).toHaveValue('0');

    await drawerSection.getByRole('tab', { name: /Biometano/ }).click();
    const bioCiInput = drawerSection.locator('#biometano-carbon-intensity-number');
    const originalBioCi = await bioCiInput.inputValue();
    await bioCiInput.fill('-10');
    await expect(drawerSection.getByText(/Valor não pode ser negativo/)).toBeVisible();
    await bioCiInput.blur();
    await expect(bioCiInput).toHaveValue(originalBioCi);

    const sourceChip = drawerSection
      .getByRole('button', { name: /^Ver detalhes da fonte / })
      .first();
    await sourceChip.click();
    const sourceDialog = page.locator('dialog[open]', {
      has: page.locator('#source-dialog-title'),
    });
    await expect(sourceDialog).toBeVisible();
    await sourceDialog.getByRole('button', { name: 'Fechar', exact: true }).click();
    await expect(sourceDialog).toBeHidden();
    await expect(drawerSection).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(drawerSection).toBeHidden();

    await page.getByRole('button', { name: /Todos os parâmetros e fontes/ }).click();
    await expect(drawerSection).toBeVisible();
    await drawerSection
      .getByRole('button', { name: 'Fechar editor de parâmetros' })
      .click();
    await expect(drawerSection).toBeHidden();

    await page.getByRole('link', { name: 'Ver limitações' }).click();
    const methodology = page.locator('#simulador-metodologia');
    await expect(methodology).toHaveAttribute('open', '');
    await expect(methodology).toContainText('Finalidade Educacional');

    for (const id of ['#emissoes', '#benchmark-global']) {
      const section = page.locator(id);
      await section.scrollIntoViewIfNeeded();
      await expect(section).toBeVisible();
    }

    await expect(page.locator('#benchmark-global')).toContainText(/gCO₂eq\/km/);

    expect(pageErrors).toEqual([]);
  });

  test('mobile viewport renders without horizontal overflow and keeps controls interactive', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/rota-energetica/');
    await waitForSimulatorHydrated(page);

    const overflowInfo = await page.evaluate(() => {
      const cw = document.documentElement.clientWidth;
      const sw = document.documentElement.scrollWidth;
      const isClippedByAncestor = (el: Element): boolean => {
        let p = el.parentElement;
        while (p && p !== document.documentElement) {
          const ox = getComputedStyle(p).overflowX;
          if (ox === 'auto' || ox === 'scroll' || ox === 'hidden' || ox === 'clip') {
            return true;
          }
          p = p.parentElement;
        }
        return false;
      };
      const offenders = Array.from(document.querySelectorAll('*'))
        .filter(
          (el) => el.getBoundingClientRect().right > cw + 1 && !isClippedByAncestor(el)
        )
        .slice(0, 8)
        .map(
          (el) =>
            `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}.${Array.from(el.classList).slice(0, 3).join('.')} (right=${Math.round(el.getBoundingClientRect().right)})`
        );
      return { cw, sw, offenders };
    });
    expect(
      overflowInfo.sw,
      `Overflow offenders: ${overflowInfo.offenders.join(', ')}`
    ).toBeLessThanOrEqual(overflowInfo.cw);

    const regionalPreset = page.getByRole('button', { name: /Regional/ });
    await regionalPreset.scrollIntoViewIfNeeded();
    await regionalPreset.click();
    await expect(regionalPreset).toHaveAttribute('aria-pressed', 'true');

    const openAdvancedBtn = page.getByRole('button', {
      name: /Todos os parâmetros e fontes/,
    });
    await openAdvancedBtn.scrollIntoViewIfNeeded();
    await openAdvancedBtn.click();
    const mobileDialog = page.getByRole('dialog', {
      name: 'Parâmetros Completos, Selos de Qualidade e Fontes',
    });
    await expect(mobileDialog).toBeVisible();
    const dialogOverflowsViewport = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(dialogOverflowsViewport).toBe(false);
    await mobileDialog
      .getByRole('button', { name: 'Fechar editor de parâmetros' })
      .click();
    await expect(mobileDialog).toBeHidden();

    const esgSection = page.locator('#emissoes');
    await esgSection.scrollIntoViewIfNeeded();
    await esgSection.getByRole('button', { name: /Elétrico \(BEV\)/ }).click();
    const scopeCard = esgSection
      .getByRole('heading', { name: /Enquadramento por Escopo/ })
      .locator('xpath=ancestor::div[contains(@class, "rounded-xl")]');
    const scopeOverflows = await scopeCard.evaluate((el) => {
      const cardRect = el.getBoundingClientRect();
      return Array.from(el.querySelectorAll('span')).some(
        (span) => span.getBoundingClientRect().right > cardRect.right + 1
      );
    });
    expect(scopeOverflows).toBe(false);
  });

  test('accessibility audit passes WCAG 2.1 AA in light and dark modes on / and /fontes', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/rota-energetica/');
    await waitForSimulatorHydrated(page);

    for (const id of ['#historico', '#emissoes', '#corredores', '#benchmark-global']) {
      const section = page.locator(id);
      await section.scrollIntoViewIfNeeded();
    }
    await page.locator('#topo').scrollIntoViewIfNeeded();

    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-theme', 'light');
    await assertNoSeriousA11yViolations(page, '/ light');

    await page.getByRole('link', { name: 'Ver limitações' }).click();
    await expect(page.locator('#simulador-metodologia')).toHaveAttribute('open', '');
    await assertNoSeriousA11yViolations(page, '/ light (methodology open)');

    await page.getByRole('button', { name: /Todos os parâmetros e fontes/ }).click();
    const a11yDialog = page.getByRole('dialog', {
      name: 'Parâmetros Completos, Selos de Qualidade e Fontes',
    });
    await expect(a11yDialog).toBeVisible();
    await assertNoSeriousA11yViolations(page, '/ light (dialog open)');
    await page.keyboard.press('Escape');
    await expect(a11yDialog).toBeHidden();

    await page.locator('#topo').scrollIntoViewIfNeeded();
    await page.locator('label[title="Alternar tema claro/escuro"]').click();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('#theme-controller')).toBeChecked();

    await page.reload();
    await waitForSimulatorHydrated(page);
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('#theme-controller')).toBeChecked();
    for (const id of ['#historico', '#emissoes', '#corredores', '#benchmark-global']) {
      await page.locator(id).scrollIntoViewIfNeeded();
    }
    await page.locator('#topo').scrollIntoViewIfNeeded();
    await assertNoSeriousA11yViolations(page, '/ dark');

    await page.getByRole('button', { name: /Todos os parâmetros e fontes/ }).click();
    await expect(a11yDialog).toBeVisible();
    await assertNoSeriousA11yViolations(page, '/ dark (dialog open)');
    await page.keyboard.press('Escape');
    await expect(a11yDialog).toBeHidden();

    const tcoRegion = page.getByRole('region', { name: /Composição do TCO/ });
    await tcoRegion
      .getByRole('button', { name: 'Ver dados em tabela acessível' })
      .click();
    await expect(tcoRegion.locator('table')).toBeVisible();

    const corridorsSection = page.locator('#corredores');
    await corridorsSection.scrollIntoViewIfNeeded();
    await corridorsSection.getByRole('button', { name: /^Tabela \(/ }).click();
    await expect(
      corridorsSection.locator('table', { hasText: 'Ponto / Hub' })
    ).toBeVisible();
    await assertNoSeriousA11yViolations(
      page,
      '/ dark (chart table & stations table open)'
    );

    const sourceChip = page
      .getByRole('button', { name: /^Ver detalhes da fonte / })
      .first();
    await sourceChip.click();
    const sourceDialog = page.locator('dialog[open]', {
      has: page.locator('#source-dialog-title'),
    });
    await expect(sourceDialog).toBeVisible();
    await assertNoSeriousA11yViolations(page, '/ dark (SourceModal open)');
    await sourceDialog.getByRole('button', { name: 'Fechar', exact: true }).click();
    await expect(sourceDialog).toBeHidden();

    const fontesErrors: string[] = [];
    const fontesFailedResponses: string[] = [];
    page.on('pageerror', (err) => fontesErrors.push(err.message));
    page.on('response', (res) => {
      if (res.status() >= 400 && res.url().includes('/rota-energetica/')) {
        fontesFailedResponses.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.getByRole('link', { name: /Fontes & parâmetros/i }).click();
    await expect(page).toHaveURL(/\/rota-energetica\/fontes\/?$/);
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('table').first()).toBeVisible();
    expect(fontesErrors).toEqual([]);
    expect(fontesFailedResponses).toEqual([]);
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await assertNoSeriousA11yViolations(page, '/fontes dark');

    await page.locator('label[title="Alternar tema claro/escuro"]').click();
    await expect(html).toHaveAttribute('data-theme', 'light');
    await assertNoSeriousA11yViolations(page, '/fontes light');
  });

  test('static publishing assets and skip-to-content link work cleanly', async ({
    page,
    request,
  }) => {
    const robotsRes = await request.get('/rota-energetica/robots.txt');
    expect(robotsRes.status()).toBe(200);
    expect(await robotsRes.text()).toContain('sitemap.xml');

    const sitemapRes = await request.get('/rota-energetica/sitemap.xml');
    expect(sitemapRes.status()).toBe(200);
    const sitemapBody = await sitemapRes.text();
    expect(sitemapBody).toContain('https://lucas-rollin.github.io/rota-energetica/');
    expect(sitemapBody).toContain(
      'https://lucas-rollin.github.io/rota-energetica/fontes/'
    );

    const manifestRes = await request.get('/rota-energetica/manifest.webmanifest');
    expect(manifestRes.status()).toBe(200);
    const manifestJson = await manifestRes.json();
    expect(manifestJson.short_name).toBe('Rota Energética');

    await page.goto('/rota-energetica/404.html');
    await expect(
      page.getByRole('heading', { name: /Página não encontrada/ })
    ).toBeVisible();
    await page.getByRole('link', { name: 'Voltar ao início' }).click();
    await expect(page).toHaveURL(/\/rota-energetica\/?$/);

    const skipLink = page.getByRole('link', {
      name: 'Pular para o conteúdo principal',
    });
    await expect(skipLink).toHaveAttribute('href', '#conteudo-principal');
    await skipLink.focus();
    await expect(skipLink).toBeFocused();
  });

  test('advanced tablist supports arrow keys and default 12-week price preset does not mark custom', async ({
    page,
  }) => {
    await page.goto('/rota-energetica/');
    await waitForSimulatorHydrated(page);

    await page.getByRole('button', { name: /Todos os parâmetros e fontes/ }).click();
    const dialog = page.getByRole('dialog', {
      name: 'Parâmetros Completos, Selos de Qualidade e Fontes',
    });
    await expect(dialog).toBeVisible();

    const generalTab = dialog.getByRole('tab', { name: 'Globais & Operação' });
    const dieselTab = dialog.getByRole('tab', { name: /Diesel B/ });
    await generalTab.focus();
    await page.keyboard.press('ArrowRight');
    await expect(dieselTab).toHaveAttribute('aria-selected', 'true');
    await expect(dieselTab).toBeFocused();
    await expect(dialog.getByRole('tabpanel')).toHaveAttribute(
      'aria-labelledby',
      'advanced-tab-diesel'
    );
    await page.keyboard.press('Escape');

    const resetBtn = page.getByRole('button', { name: /Padrão — restaurar/ });
    await expect(resetBtn).toBeDisabled();

    await page.getByRole('button', { name: /Por período/ }).click();
    await page.getByRole('button', { name: 'Pico 2022' }).click();
    await expect(resetBtn).toBeEnabled();

    await page.getByRole('button', { name: 'Últimas 12 sem.' }).click();
    await expect(resetBtn).toBeDisabled();
  });
});
