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
  test('home page, static publishing assets, and skip-to-content link render cleanly', async ({
    page,
    request,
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

    const skipLink = page.getByRole('link', {
      name: 'Pular para o conteúdo principal',
    });
    await expect(skipLink).toHaveAttribute('href', '#conteudo-principal');
    await skipLink.focus();
    await expect(skipLink).toBeFocused();

    for (const id of ['#simulador', '#historico', '#emissoes', '#corredores']) {
      const section = page.locator(id);
      await section.scrollIntoViewIfNeeded();
      await expect(section).toBeVisible();
    }

    expect(pageErrors).toEqual([]);
    expect(failedResponses).toEqual([]);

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
  });

  test('simulator charts, residual sync, sensitivity tornado, and presets update consistently', async ({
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
    await expect(tcoRegion).toBeVisible();
    await expect(paybackRegion).toBeVisible();

    // Payback renders Revenda markLine and payback summary on default preset
    const paybackSvg = paybackRegion.locator('[role="img"] svg');
    await expect(paybackSvg).toContainText('Revenda');
    await expect(paybackRegion).toContainText(
      'Ponto de equilíbrio (payback) frente ao Diesel'
    );

    // Open accessible tables and verify TCO & Payback resale rows stay in sync across residual changes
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

    const eletricoTcoCell = await tcoTable
      .locator('tbody tr')
      .filter({ hasText: 'Elétrico' })
      .locator('td')
      .last()
      .innerText();
    expect(initialResaleText).toContain(eletricoTcoCell);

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

    // Restore Base residual before inspecting default-scenario sensitivity break-evens
    const baseResidualBtn = page
      .getByRole('group', { name: 'Cenário de valor residual' })
      .getByRole('button', { name: 'Base', exact: true });
    await baseResidualBtn.click();
    await expect(baseResidualBtn).toHaveAttribute('aria-pressed', 'true');

    // Switch back to chart view on TCO comparison; Sensitivity now lives in its own standalone card
    await tcoRegion.getByRole('button', { name: 'Ver como gráfico interativo' }).click();
    await expect(tcoRegion.getByRole('button', { name: 'Sensibilidade' })).toHaveCount(0);

    // Standalone Sensitivity card is immediately visible with Tornado SVG, inline energy break-even, and accessible table
    const sensitivityRegion = page.getByRole('region', {
      name: /Sensibilidade e Pontos de Empate/,
    });
    await expect(sensitivityRegion).toBeVisible();
    await expect(sensitivityRegion).toContainText('Elétrico mais barato');
    await expect(sensitivityRegion).toContainText('Pontos de empate de Elétrico');
    await expect(sensitivityRegion).toContainText('Eletricidade abaixo de');
    const tornadoSvg = sensitivityRegion.locator('[role="img"] svg');
    await expect(tornadoSvg).toContainText('Empate com Diesel');
    await expect(tornadoSvg).toContainText('Preço de aquisição');
    await expect(
      sensitivityRegion.getByRole('list', { name: 'Pontos de empate' })
    ).toContainText('Preço do diesel');

    await sensitivityRegion.getByRole('button', { name: 'GNV', exact: true }).click();
    await expect(sensitivityRegion).toContainText('GNV mais barato');
    await expect(sensitivityRegion).toContainText('Pontos de empate de GNV');
    await expect(sensitivityRegion).toContainText('GNV abaixo de');

    await sensitivityRegion
      .getByRole('button', { name: 'Ver dados em tabela acessível' })
      .click();
    const sensitivityTable = sensitivityRegion.getByRole('table');
    await expect(sensitivityTable).toBeVisible();
    await expect(sensitivityTable).toContainText('Faixa testada');
    await expect(sensitivityTable).toContainText('Inverte a vantagem?');
    await expect(sensitivityTable).toContainText('Ponto de empate');
    for (const driver of ['Preço do diesel', 'Distância anual', 'Taxa de desconto']) {
      await expect(sensitivityTable.locator('tbody')).toContainText(driver);
    }

    // Switch operational presets and confirm comparative powertrain cards recalculate
    const cardsRegion = page.locator(
      'section[aria-label="Métricas Comparativas por Trem de Força"]'
    );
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
    await expect(page.locator('#tuner-mileage')).toHaveValue('140000');
    await expect(cardsRegion).toContainText('Menor TCO');
    await expect(cardsRegion).not.toContainText('Consumo');
    await expect(cardsRegion).not.toContainText('Sobrepreço');
    await expect(cardsRegion).not.toContainText('Teto energia');
    await expect(cardsRegion).not.toContainText('Menor Emissão WtW');

    // TG6 garage preset applies 20-vehicle fleet dilution and shows diluted infrastructure CAPEX
    const tg6Preset = page.getByRole('button', { name: /Garagem SC \(TG6\)/ });
    await tg6Preset.click();
    await expect(tg6Preset).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#tuner-fleet-size')).toHaveValue('20');
    await expect(cardsRegion).toContainText('Infra. base/un');

    // Horizon >= 7 years displays BEV battery caveat with cumulative km and V13 source
    await page.getByRole('button', { name: '7a', exact: true }).click();
    await expect(page.locator('#simulador')).toContainText(
      'Baterias (7 anos · 840.000 km):'
    );
    await expect(page.locator('#simulador')).toContainText('troca do pack');
    await expect(page.locator('#simulador')).toContainText('V13');

    // Guided fleet setup wizard lives in the Simulator header (outside the sidebar) and applies cleanly
    await page.setViewportSize({ width: 1280, height: 900 });
    const presetsSection = page.locator(
      'section[aria-label="Cenários Rápidos de Operação"]'
    );
    const desktopPresetTops = await presetsSection
      .locator('button')
      .evaluateAll((buttons) =>
        buttons.map((b) => Math.round(b.getBoundingClientRect().top))
      );
    expect(desktopPresetTops.length).toBeGreaterThan(1);
    for (const top of desktopPresetTops) {
      expect(Math.abs(top - desktopPresetTops[0])).toBeLessThanOrEqual(2);
    }

    const sidebarAside = page.locator(
      'aside[aria-label="Painel de controle e ajuste de parâmetros da frota"]'
    );
    await expect(
      sidebarAside.getByRole('button', { name: /Configurar minha frota/ })
    ).toHaveCount(0);
    const sidebarFitsViewport = await sidebarAside.evaluate((el) => {
      const wrapper = el.parentElement;
      if (!wrapper) return false;
      return wrapper.scrollHeight <= wrapper.clientHeight + 1;
    });
    expect(sidebarFitsViewport).toBe(true);

    await page.locator('#tuner-fleet-size').fill('60');
    await page.locator('#tuner-fleet-size').blur();
    await expect(cardsRegion).toContainText('Potência (6h)');
    await expect(cardsRegion).toContainText('· AT');
    const depotStrip = page.getByRole('region', {
      name: 'Dimensionamento de potência elétrica na garagem',
    });
    await expect(depotStrip).toBeVisible();
    await expect(depotStrip).toContainText('Alta tensão (>4 MW)');
    await depotStrip.getByRole('button', { name: 'Detalhes', exact: true }).click();
    await expect(depotStrip).toContainText('Compressão gás:');
    await depotStrip.getByRole('button', { name: 'Detalhes', exact: true }).click();
    await depotStrip.getByRole('button', { name: 'Aplicar ref. infra elétrica' }).click();
    await expect(depotStrip).toContainText('CAPEX elétrico de garagem ativo no TCO:');
    await expect(cardsRegion).toContainText('Infra. base/un');
    await page
      .getByRole('button', {
        name: 'Padrão: restaurar parâmetros para os valores originais',
      })
      .click();
    await expect(page.locator('#tuner-fleet-size')).toHaveValue('1');
    await expect(depotStrip).toContainText('Média tensão (A4)');

    await page.getByRole('button', { name: /Configurar minha frota/ }).click();
    const wizardDialog = page.getByRole('dialog', { name: 'Configurar minha frota' });
    await expect(wizardDialog).toBeVisible();
    const wizardFleetInput = wizardDialog.locator('#wizard-fleet-size');
    await wizardFleetInput.fill('12');
    await wizardFleetInput.blur();
    await wizardDialog.getByRole('button', { name: 'Próximo' }).click();
    await wizardDialog.getByRole('button', { name: 'Próximo' }).click();
    await wizardDialog.getByRole('button', { name: 'Próximo' }).click();
    await wizardDialog.getByRole('button', { name: 'Aplicar no Simulador' }).click();
    await expect(wizardDialog).toBeHidden();
    await expect(page.locator('#tuner-fleet-size')).toHaveValue('12');

    expect(pageErrors).toEqual([]);
  });

  test('simulator drawer, input clamping, methodology, and source modal work cleanly', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/rota-energetica/');
    await waitForSimulatorHydrated(page);

    const fleetInput = page.locator('#tuner-fleet-size');
    await fleetInput.fill('-5');
    await fleetInput.blur();
    await expect(fleetInput).toHaveValue('1');
    await fleetInput.fill('500');
    await fleetInput.blur();
    await expect(fleetInput).toHaveValue('300');
    await fleetInput.fill('1');
    await fleetInput.blur();

    // Verify comma formatting and stepper wiring on a data-independent decimal input
    const dieselConsumptionSidebar = page.getByRole('spinbutton', {
      name: /Consumo \(km\/L\) — Diesel/,
    });
    await expect(dieselConsumptionSidebar).toHaveValue('2,5');
    await page
      .getByRole('button', { name: /Aumentar \(Consumo \(km\/L\) — Diesel/ })
      .click();
    await expect(dieselConsumptionSidebar).toHaveValue('2,6');
    await page
      .getByRole('button', { name: /Diminuir \(Consumo \(km\/L\) — Diesel/ })
      .click();
    await expect(dieselConsumptionSidebar).toHaveValue('2,5');

    const cardsRegion = page.locator(
      'section[aria-label="Métricas Comparativas por Trem de Força"]'
    );
    await expect(cardsRegion).toBeVisible();
    expect(await cardsRegion.innerText()).not.toMatch(/NaN|Infinity/);

    await page.getByRole('button', { name: /Todos os parâmetros e fontes/ }).click();
    const drawerSection = page.getByRole('dialog', {
      name: 'Parâmetros Completos, Selos de Qualidade e Fontes',
    });
    await expect(drawerSection).toBeVisible();

    const generalTab = drawerSection.getByRole('tab', { name: 'Globais & Operação' });
    const dieselTab = drawerSection.getByRole('tab', { name: /Diesel B/ });
    await generalTab.focus();
    await page.keyboard.press('ArrowRight');
    await expect(dieselTab).toHaveAttribute('aria-selected', 'true');
    await expect(dieselTab).toBeFocused();
    await expect(drawerSection.getByRole('tabpanel')).toHaveAttribute(
      'aria-labelledby',
      'advanced-tab-diesel'
    );

    const dieselConsumption = drawerSection.locator('#diesel-consumption-number');
    const originalDiesel = await dieselConsumption.inputValue();
    await dieselConsumption.fill('0');
    await expect(drawerSection.getByText(/Valor deve ser maior que zero/)).toBeVisible();
    await dieselConsumption.blur();
    await expect(dieselConsumption).toHaveValue(originalDiesel);

    const sourceChip = drawerSection
      .getByRole('button', { name: /^Ver detalhes da fonte / })
      .first();
    await sourceChip.click();
    const sourceDialog = page.locator('dialog[open]', {
      has: page.locator('#source-dialog-title'),
    });
    await expect(sourceDialog).toBeVisible();
    await expect(sourceDialog).toContainText('Premissa neste campo');
    await expect(sourceDialog.getByRole('link', { name: /Visitar fonte/ })).toBeVisible();
    await sourceDialog.getByRole('button', { name: 'Fechar', exact: true }).click();
    await expect(sourceDialog).toBeHidden();
    await expect(drawerSection).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(drawerSection).toBeHidden();

    await page.getByRole('link', { name: 'Ver limitações' }).click();
    const methodology = page.locator('#simulador-metodologia');
    await expect(methodology).toHaveAttribute('open', '');
    await expect(methodology).toContainText('Finalidade Educacional');

    // Open TCO calculation modal from header button (starts in compact mode)
    const simulatorSection = page.locator('#simulador');
    await simulatorSection.getByRole('button', { name: 'Como calculamos' }).click();
    const calcDialog = page.locator('dialog[open]', {
      has: page.locator('#tco-calculation-modal-title'),
    });
    await expect(calcDialog).toBeVisible();
    await expect(
      calcDialog.getByRole('button', { name: 'Resumo', exact: true })
    ).toHaveAttribute('aria-pressed', 'true');
    await expect(
      calcDialog.getByText('Fluxo de caixa descontado ano a ano (por veículo)')
    ).toBeHidden();

    // Toggle to detailed mode and verify year-by-year PV ledger
    await calcDialog.getByRole('button', { name: 'Detalhado', exact: true }).click();
    await expect(
      calcDialog.getByText('Fluxo de caixa descontado ano a ano (por veículo)')
    ).toBeVisible();
    await expect(calcDialog.getByRole('table')).toContainText('Total TCO (por veículo)');
    await calcDialog.getByRole('button', { name: 'Fechar', exact: true }).click();
    await expect(calcDialog).toBeHidden();

    // Result cards remain uncluttered without per-card "Ver cálculo" buttons;
    // re-opening via header resets to compact mode and allows switching fuels inside the modal
    await expect(cardsRegion.getByRole('button', { name: /Ver cálculo/ })).toHaveCount(0);
    await simulatorSection.getByRole('button', { name: 'Como calculamos' }).click();
    await expect(calcDialog).toBeVisible();
    await expect(
      calcDialog.getByRole('button', { name: 'Resumo', exact: true })
    ).toHaveAttribute('aria-pressed', 'true');
    const electricBtn = calcDialog.getByRole('button', {
      name: 'Elétrico (BEV)',
      exact: true,
    });
    await electricBtn.click();
    await expect(electricBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(calcDialog).toContainText('Ajuste de perdas na recarga');
    await page.keyboard.press('Escape');
    await expect(calcDialog).toBeHidden();

    expect(pageErrors).toEqual([]);
  });

  test('price history island retries on chunk failure, switches units, and displays accessible table', async ({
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
    await expect(region).toContainText(
      'Base em R$/km (Caminhão Pesado · apenas energia)'
    );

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

  test('corridors island retries on GeoJSON failure, switches selection/layers, and opens station table', async ({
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

    const select = page.locator('#map-corridor-select');
    await expect(select).toBeVisible();
    const safeRadiusBtn = corredoresSection.getByRole('button', {
      name: /Margem segura \(150 km\)/,
    });
    await expect(safeRadiusBtn).toHaveAttribute('aria-pressed', 'true');

    await select.selectOption('br116-sul');
    await expect(select).toHaveValue('br116-sul');
    await expect(corredoresSection).toContainText('BR-116');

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
    await expect(corredoresSection).toContainText('Diesel B15');
    await expect(corredoresSection).toContainText(/-\d+,\d+%/);

    const coverageToggleBtn = corredoresSection.getByRole('button', {
      name: 'Área de Cobertura',
    });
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

    const presetsSection = page.locator(
      'section[aria-label="Cenários Rápidos de Operação"]'
    );
    const presetBoxes = await presetsSection.locator('button').evaluateAll((buttons) =>
      buttons.map((b) => {
        const r = b.getBoundingClientRect();
        return { left: r.left, top: r.top, width: r.width };
      })
    );
    expect(presetBoxes.length).toBeGreaterThan(1);
    for (let i = 1; i < presetBoxes.length; i++) {
      expect(presetBoxes[i].left).toBeCloseTo(presetBoxes[0].left, 1);
      expect(presetBoxes[i].width).toBeCloseTo(presetBoxes[0].width, 1);
      expect(presetBoxes[i].top).toBeGreaterThan(presetBoxes[i - 1].top);
    }

    const regionalPreset = page.getByRole('button', { name: /Regional/ });
    await regionalPreset.scrollIntoViewIfNeeded();
    await regionalPreset.click();
    await expect(regionalPreset).toHaveAttribute('aria-pressed', 'true');

    // Switch to Urban Bus on mobile 390px and verify zero horizontal overflow
    const mobileBusRadio = page
      .getByRole('radiogroup', { name: 'Segmento' })
      .getByRole('radio', { name: /Ônibus Urbano/ });
    await mobileBusRadio.scrollIntoViewIfNeeded();
    await mobileBusRadio.click();
    await expect(mobileBusRadio).toHaveAttribute('aria-checked', 'true');
    const busOverflow = await page.evaluate(() => ({
      cw: document.documentElement.clientWidth,
      sw: document.documentElement.scrollWidth,
    }));
    expect(busOverflow.sw).toBeLessThanOrEqual(busOverflow.cw);

    // Restore Truck mode for the tooltip containment checks below
    const mobileTruckRadio = page
      .getByRole('radiogroup', { name: 'Segmento' })
      .getByRole('radio', { name: /Caminhão Pesado/ });
    await mobileTruckRadio.click();
    await expect(mobileTruckRadio).toHaveAttribute('aria-checked', 'true');

    const assertChartTooltipContained = async (
      region: import('@playwright/test').Locator,
      xFrac: number,
      yFrac: number
    ) => {
      const chartBoxEl = region.locator('[role="img"]');
      await chartBoxEl.scrollIntoViewIfNeeded();
      const box = await chartBoxEl.boundingBox();
      expect(box).not.toBeNull();
      await page.mouse.move(box!.x + box!.width * xFrac, box!.y + box!.height * yFrac);

      const tooltipBox = await chartBoxEl.evaluate((el) => {
        const tip = Array.from(el.querySelectorAll('div')).find(
          (d) =>
            d.style.position === 'absolute' &&
            d.style.display !== 'none' &&
            d.textContent &&
            d.textContent.trim().length > 0
        );
        if (!tip) return null;
        const r = tip.getBoundingClientRect();
        const cr = el.getBoundingClientRect();
        return { left: r.left, right: r.right, chartLeft: cr.left, chartRight: cr.right };
      });
      expect(tooltipBox).not.toBeNull();
      expect(tooltipBox!.left).toBeGreaterThanOrEqual(tooltipBox!.chartLeft - 1);
      expect(tooltipBox!.right).toBeLessThanOrEqual(tooltipBox!.chartRight + 1);
    };

    const sensitivityRegion = page.getByRole('region', {
      name: /Sensibilidade e Pontos de Empate/,
    });
    await assertChartTooltipContained(sensitivityRegion, 0.65, 0.45);

    const historicoSection = page.locator('#historico');
    await historicoSection.scrollIntoViewIfNeeded();
    const historyRegion = historicoSection.getByRole('region', {
      name: /Histórico Semanal/,
    });
    await expect(
      historyRegion.getByText('Carregando série histórica de preços...')
    ).toBeHidden({ timeout: 15_000 });
    await assertChartTooltipContained(historyRegion, 0.65, 0.5);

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

    for (const id of ['#historico', '#emissoes', '#corredores']) {
      await page.locator(id).scrollIntoViewIfNeeded();
    }
    await page.locator('#topo').scrollIntoViewIfNeeded();

    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-theme', 'light');
    await page.getByRole('link', { name: 'Ver limitações' }).click();
    await expect(page.locator('#simulador-metodologia')).toHaveAttribute('open', '');
    await assertNoSeriousA11yViolations(page, '/ light');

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
    for (const id of ['#historico', '#emissoes', '#corredores']) {
      await page.locator(id).scrollIntoViewIfNeeded();
    }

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
    await page.locator('#topo').scrollIntoViewIfNeeded();
    await assertNoSeriousA11yViolations(page, '/ dark (tables open)');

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
    await expect(page.locator('table')).toHaveCount(2);
    await expect(
      page.getByRole('heading', { name: /Ônibus Urbano \(Scania K 280/ })
    ).toBeVisible();
    for (const id of ['V14', 'V15', 'V16', 'V17']) {
      await expect(page.locator(`#source-${id}`)).toBeVisible();
    }
    expect(fontesErrors).toEqual([]);
    expect(fontesFailedResponses).toEqual([]);
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await assertNoSeriousA11yViolations(page, '/fontes dark');

    await page.locator('label[title="Alternar tema claro/escuro"]').click();
    await expect(html).toHaveAttribute('data-theme', 'light');
    await assertNoSeriousA11yViolations(page, '/fontes light');
  });

  test('vehicle segment toggle switches between truck and urban bus across islands and passes WCAG AA', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/rota-energetica/');
    await waitForSimulatorHydrated(page);

    const segmentGroup = page.getByRole('radiogroup', { name: 'Segmento' });
    const truckRadio = segmentGroup.getByRole('radio', { name: /Caminhão Pesado/ });
    const busRadio = segmentGroup.getByRole('radio', { name: /Ônibus Urbano/ });
    await expect(truckRadio).toHaveAttribute('aria-checked', 'true');
    await expect(busRadio).toHaveAttribute('aria-checked', 'false');

    const cardsRegion = page.locator(
      'section[aria-label="Métricas Comparativas por Trem de Força"]'
    );
    const truckCardsText = await cardsRegion.innerText();
    await expect(cardsRegion).toContainText('Carga útil (líq.)');

    // Keyboard navigation switches to Urban Bus; modifier+Arrow keys are ignored
    await truckRadio.focus();
    await page.keyboard.press('Alt+ArrowRight');
    await expect(truckRadio).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('End');
    await expect(busRadio).toHaveAttribute('aria-checked', 'true');
    await expect(busRadio).toBeFocused();
    await page.keyboard.press('Home');
    await expect(truckRadio).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('ArrowRight');
    await expect(busRadio).toHaveAttribute('aria-checked', 'true');

    // Bus defaults: 78,000 km/yr, 10y horizon (with 5a/10a/15a quick buttons), no freight payload row
    await expect(page.locator('#tuner-mileage')).toHaveValue('78000');
    await expect(page.getByRole('button', { name: '10a', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(page.getByRole('button', { name: '15a', exact: true })).toBeVisible();
    await expect(cardsRegion).not.toHaveText(truckCardsText, {
      useInnerText: true,
      timeout: 15_000,
    });
    await expect(cardsRegion).not.toContainText('Carga útil (líq.)');
    await expect(page.getByRole('button', { name: /Urbano Padrão SC/ })).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    // Freight payload toggle is hidden inside CAPEX, Infraestrutura & Insumos in bus mode
    await page.getByRole('button', { name: /CAPEX, Infraestrutura/ }).click();
    await expect(page.getByText('Penalizar carga útil no TCO')).toHaveCount(0);

    // Bus TG6 preset sets fleet size to 20 buses; leaving TG6 resets fleet size to 1
    const tg6BusPreset = page.getByRole('button', { name: /Garagem SC \(TG6\)/ });
    await tg6BusPreset.click();
    await expect(tg6BusPreset).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#tuner-fleet-size')).toHaveValue('20');
    await expect(page.locator('#simulador')).toContainText('20 ônibus');

    const municipalPreset = page.getByRole('button', { name: /Biometano Municipal/ });
    await municipalPreset.click();
    await expect(municipalPreset).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#tuner-fleet-size')).toHaveValue('1');
    await expect(
      page.getByRole('spinbutton', { name: 'Preço do Biometano', exact: true })
    ).toHaveValue('3,50');

    const brtPreset = page.getByRole('button', { name: /Alta Rodagem \/ BRT/ });
    await brtPreset.click();
    await expect(brtPreset).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#tuner-mileage')).toHaveValue('105000');

    // Verify all 5 bus presets stay on a single row at 1280px desktop and Garagem 120 un triggers HV badge
    await page.setViewportSize({ width: 1280, height: 900 });
    const busPresetsSection = page.locator(
      'section[aria-label="Cenários Rápidos de Operação"]'
    );
    const busPresetTops = await busPresetsSection
      .locator('button')
      .evaluateAll((buttons) =>
        buttons.map((b) => Math.round(b.getBoundingClientRect().top))
      );
    expect(busPresetTops).toHaveLength(5);
    for (const top of busPresetTops) {
      expect(Math.abs(top - busPresetTops[0])).toBeLessThanOrEqual(2);
    }

    const depot120Preset = page.getByRole('button', { name: /Garagem 120 un/ });
    await depot120Preset.click();
    await expect(depot120Preset).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#tuner-fleet-size')).toHaveValue('120');
    const busDepotStrip = page.getByRole('region', {
      name: 'Dimensionamento de potência elétrica na garagem',
    });
    await expect(busDepotStrip).toContainText('Alta tensão (>4 MW)');
    await expect(busDepotStrip).toContainText('CAPEX elétrico de garagem ativo no TCO:');
    await expect(cardsRegion).toContainText('Infra. base/un');

    await page.locator('#tuner-fleet-size').fill('5');
    await page.locator('#tuner-fleet-size').blur();
    await expect(busDepotStrip).toContainText('Média tensão (A4)');
    // Scaling down from Garagem 120 un to 5 buses flags stale HV fixed substation and offers 1-click MT sync + Zerar
    await expect(busDepotStrip).toContainText('mantém');
    await busDepotStrip.getByRole('button', { name: 'Atualizar p/ MT' }).click();
    await expect(busDepotStrip).not.toContainText('mantém');
    await busDepotStrip.getByRole('button', { name: 'Zerar' }).click();
    await expect(busDepotStrip).toContainText('Aplicar ref. infra elétrica');

    // Restore clean bus defaults before downstream checks
    await page.getByRole('button', { name: /Urbano Padrão SC/ }).click();
    await expect(page.locator('#tuner-fleet-size')).toHaveValue('1');

    // Calculation modal and Fleet Setup Wizard reflect Urban Bus wording and horizons
    await page
      .locator('#simulador')
      .getByRole('button', { name: 'Como calculamos' })
      .click();
    const calcDialog = page.getByRole('dialog');
    await expect(calcDialog).toContainText('Aquisição do ônibus (V₀)');
    await page.keyboard.press('Escape');
    await expect(calcDialog).toBeHidden();

    await page
      .locator('#simulador')
      .getByRole('button', { name: 'Configurar minha frota' })
      .click();
    const wizardDialog = page.getByRole('dialog');
    await expect(wizardDialog.getByRole('button', { name: '15 anos' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(wizardDialog).toBeHidden();

    // Downstream islands sync with Urban Bus segment
    const historicoSection = page.locator('#historico');
    await historicoSection.scrollIntoViewIfNeeded();
    await expect(historicoSection).toContainText(
      'Base em R$/km (Ônibus Urbano · apenas energia)'
    );

    const esgSection = page.locator('#emissoes');
    await esgSection.scrollIntoViewIfNeeded();
    await expect(esgSection).toContainText('Ônibus Urbano');
    await expect(esgSection).toContainText('30 ônibus');
    await expect(esgSection).toContainText('6.500 km/mês');

    const corridorsSection = page.locator('#corredores');
    await corridorsSection.scrollIntoViewIfNeeded();
    await expect(corridorsSection).toContainText('Escopo rodoviário de carga');
    await expect(corridorsSection).toContainText('-1.400 kg');

    // WCAG 2.1 AA audit in Urban Bus mode (light & dark)
    await page.locator('#topo').scrollIntoViewIfNeeded();
    await assertNoSeriousA11yViolations(page, '/ light (bus mode)');

    await page.locator('label[title="Alternar tema claro/escuro"]').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await assertNoSeriousA11yViolations(page, '/ dark (bus mode)');

    await page.locator('label[title="Alternar tema claro/escuro"]').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    // Return to Truck mode preserves original defaults, payload UI, and ESG defaults
    await truckRadio.click();
    await expect(truckRadio).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('#tuner-mileage')).toHaveValue('120000');
    await expect(page.getByRole('button', { name: '5a', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(cardsRegion).toContainText('Carga útil (líq.)');
    await expect(page.getByText('Penalizar carga útil no TCO')).toBeVisible();
    await expect(esgSection).toContainText('45 caminhões');
    await expect(esgSection).toContainText('10.000 km/mês');
    await expect(corridorsSection).not.toContainText('Escopo rodoviário de carga');

    expect(pageErrors).toEqual([]);
  });
});
