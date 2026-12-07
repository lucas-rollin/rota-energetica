import { expect, test } from '@playwright/test';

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
    await page
      .locator('astro-island[opts*="Simulator"]:not([ssr])')
      .waitFor({ timeout: 15_000 });

    const cardsRegion = page.locator(
      'section[aria-label="Métricas Comparativas por Trem de Força"]'
    );
    await expect(cardsRegion).toBeVisible();
    const initialCardsText = await cardsRegion.innerText();

    const regionalPreset = page.getByRole('button', { name: /Regional/ });
    await regionalPreset.click();
    await expect(regionalPreset).toHaveAttribute('aria-pressed', 'true');

    await expect
      .poll(async () => await cardsRegion.innerText())
      .not.toBe(initialCardsText);

    const longHaulPreset = page.getByRole('button', { name: /Longa Distância/ });
    await longHaulPreset.click();
    await expect(longHaulPreset).toHaveAttribute('aria-pressed', 'true');

    await expect(cardsRegion).toContainText('Menor TCO');
    await expect(cardsRegion).not.toContainText('Menor Emissão WtW');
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

    const originalBtn = region.getByRole('button', { name: 'Original' });
    await originalBtn.click();
    await expect(originalBtn).toHaveAttribute('aria-pressed', 'true');

    const tableBtn = region.getByRole('button', {
      name: 'Ver dados em tabela acessível',
    });
    await tableBtn.click();
    await expect(tableBtn).toHaveAttribute('aria-pressed', 'true');

    const table = region.locator('table');
    await expect(table).toBeVisible();
    await expect(table).toContainText('Semana ISO');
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
    await expect(corredoresSection).toContainText('-90,5%');
    await expect(corredoresSection).toContainText('-87,6%');

    const tableBtn = corredoresSection.getByRole('button', { name: /^Tabela \(/ });
    await tableBtn.click();
    await expect(tableBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(
      corredoresSection.getByRole('table', { name: 'Lista de pontos rodoviários' })
    ).toBeVisible();
  });

  test('typing zero in consumption inputs triggers no page errors and keeps islands healthy', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/rota-energetica/');
    await page
      .locator('astro-island[opts*="Simulator"]:not([ssr])')
      .waitFor({ timeout: 15_000 });

    const drawerSummary = page.getByText(
      'Parâmetros Completos, Selos de Qualidade e Fontes'
    );
    await drawerSummary.scrollIntoViewIfNeeded();
    await drawerSummary.click();

    const drawerSection = page.locator(
      'section[aria-label="Editor Avançado de Premissas e Proveniência"]'
    );

    const checks: { tabLabel: RegExp; inputId: string }[] = [
      { tabLabel: /Diesel B/, inputId: '#diesel-consumption-number' },
      { tabLabel: /^GNV$/, inputId: '#gnv-consumption-number' },
      { tabLabel: /Elétrico \(BEV\)/, inputId: '#eletrico-consumption-number' },
    ];

    for (const { tabLabel, inputId } of checks) {
      await drawerSection.getByRole('tab', { name: tabLabel }).click();
      const input = drawerSection.locator(inputId);
      await input.fill('0');
      await expect(
        drawerSection.getByText(/Valor deve ser maior que zero/)
      ).toBeVisible();
      await input.blur();
    }

    for (const id of ['#emissoes', '#benchmark-global']) {
      const section = page.locator(id);
      await section.scrollIntoViewIfNeeded();
      await expect(section).toBeVisible();
    }

    const globalSection = page.locator('#benchmark-global');
    await expect(globalSection).toContainText(/gCO₂eq\/km/);
    await expect(globalSection).not.toContainText('-18,4');
    await expect(globalSection).not.toContainText('Europa MCS');

    expect(pageErrors).toEqual([]);
  });

  test('sources and parameters route renders transparently under /rota-energetica/fontes', async ({
    page,
  }) => {
    await page.goto('/rota-energetica/');

    await page.getByRole('link', { name: /Fontes & parâmetros/i }).click();
    await expect(page).toHaveURL(/\/rota-energetica\/fontes\/?$/);
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('table').first()).toBeVisible();
  });
});
