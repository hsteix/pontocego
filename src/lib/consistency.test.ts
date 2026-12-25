import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateRecordsAcrossPeriod,
  computePontoCegoFromCounts,
  getFilteredCount,
  summarizeScope,
} from './aggregation';
import { applyPopulationBackbone, rollupMunicipalToBrasil } from './csvParser';
import { FilterState, INITIAL_FILTERS, LocalityRecord } from '../types/data';

function assertCloseTo(actual: number | null, expected: number, epsilon = 1e-9) {
  assert.ok(actual !== null, `Esperado número próximo de ${expected}, recebeu null`);
  assert.ok(
    Math.abs(actual - expected) <= epsilon,
    `Esperado ${actual} próximo de ${expected} (±${epsilon})`,
  );
}

describe('Consistência estatística — Observatório Ponto Cego', () => {
  it('1. Conservação de óbitos: soma municipal == total estadual no rollup', () => {
    const municipalByYear: Record<number, Record<string, LocalityRecord>> = {
      2023: {
        '330455': {
          name: 'Rio de Janeiro',
          total: 120,
          population: 6200000,
          genero: { Feminino: 30, Masculino: 90 },
          racial: { Branca: 50, Preta: 20, Parda: 45, Ignorado: 5 },
        },
        '330330': {
          name: 'Niterói',
          total: 35,
          population: 480000,
          genero: { Feminino: 10, Masculino: 25 },
          racial: { Branca: 20, Preta: 5, Parda: 10 },
        },
        '355030': {
          name: 'São Paulo',
          total: 250,
          population: 11450000,
          genero: { Feminino: 60, Masculino: 190 },
        },
      },
    };

    const brasilByYear = rollupMunicipalToBrasil(municipalByYear);
    assert.equal(brasilByYear[2023]['33'].total, 120 + 35);
    assert.equal(brasilByYear[2023]['33'].genero?.Feminino, 40);
    assert.equal(brasilByYear[2023]['33'].genero?.Masculino, 115);
    assert.equal(brasilByYear[2023]['35'].total, 250);
  });

  it('2. Conservação populacional: município com 0 óbitos permanece no denominador estadual', () => {
    const mergedByYear: Record<number, Record<string, LocalityRecord>> = {
      2024: {
        '330455': {
          name: 'Rio de Janeiro',
          total: 100,
          population: 1, // será padronizado pela espinha oficial
        },
      },
    };
    const popByYear: Record<number, Record<string, number>> = {
      2024: {
        '330455': 6200000,
        '330093': 10000, // ausente no SIM -> deve entrar com total: 0 e população 10.000
      },
    };

    applyPopulationBackbone(mergedByYear, popByYear);

    assert.equal(mergedByYear[2024]['330455'].population, 6200000);
    assert.ok(mergedByYear[2024]['330093']);
    assert.equal(mergedByYear[2024]['330093'].total, 0);
    assert.equal(mergedByYear[2024]['330093'].population, 10000);

    const brasil = rollupMunicipalToBrasil(mergedByYear);
    assert.equal(brasil[2024]['33'].total, 100);
    assert.equal(brasil[2024]['33'].population, 6210000);
  });

  it('3. Janela de 3 anos com 1 ano zerado: média 2/3 e taxa acumulada por pessoa-tempo', () => {
    const yearlyMaps: Record<number, Record<string, LocalityRecord>> = {
      2022: {
        '330093': { name: 'Comendador Levy Gasparian', total: 1, population: 10000 },
      },
      2023: {
        '330093': { name: 'Comendador Levy Gasparian', total: 0, population: 12000 },
      },
      2024: {
        '330093': { name: 'Comendador Levy Gasparian', total: 1, population: 14000 },
      },
    };

    const agg = aggregateRecordsAcrossPeriod(yearlyMaps, [2022, 2023, 2024], INITIAL_FILTERS);
    const mun = agg['330093'];
    assert.equal(mun.yearsWithData, 3);
    assert.equal(mun.sumCount, 2);
    assertCloseTo(mun.totalCount, 2 / 3);
    assert.equal(mun.sumPop, 36000);
    assertCloseTo(mun.population, 12000);
    assertCloseTo(mun.rate, (2 / 36000) * 100000);

    const summary = summarizeScope(Object.values(agg));
    assertCloseTo(summary.totalCount, 2 / 3);
    assert.equal(summary.sumPop, 36000);
    assertCloseTo(summary.rate, (2 / 36000) * 100000);
    assert.equal(summary.isEstimated, false);
  });

  it('4. Cobertura do Ponto Cego: município sem coluna complementar não dilui o percentual', () => {
    const municipalByYear: Record<number, Record<string, LocalityRecord>> = {
      2024: {
        '330455': {
          name: 'Município A',
          total: 100,
          population: 500000,
          obitosComLacuna: 20, // 20% dos óbitos cobertos
          intencaoIndeterminada: 10,
        },
        '330330': {
          name: 'Município B',
          total: 100,
          population: 500000,
          // Sem cobertura de obitosComLacuna nem intencaoIndeterminada
        },
      },
    };

    const brasil = rollupMunicipalToBrasil(municipalByYear);
    const rj = brasil[2024]['33'];
    assert.equal(rj.total, 200);
    assert.equal(rj.obitosComLacuna, 20);
    assert.equal(rj.lacunaDenom, 100);
    assert.equal(rj.intencaoIndeterminada, 10);
    assert.equal(rj.intencaoDenom, 100);

    const pc = computePontoCegoFromCounts({
      rawTotal: rj.total,
      obitosComLacuna: rj.obitosComLacuna,
      lacunaDenom: rj.lacunaDenom,
      intencaoIndeterminada: rj.intencaoIndeterminada,
      intencaoDenom: rj.intencaoDenom,
    });
    assert.equal(pc.hasExactLacuna, true);
    assertCloseTo(pc.lacunaPct, 20); // Não diluído para 10%
    assertCloseTo(pc.lacunaCoveragePct, 50);
    assertCloseTo(pc.subnotificacaoPct, (10 / (100 + 10)) * 100);
  });

  it('5. Filtros simultâneos (2+ dimensões) retornam estimated: true e propagam isEstimated', () => {
    const rec: LocalityRecord = {
      name: 'São Paulo',
      total: 100,
      population: 1000000,
      genero: { Feminino: 25, Masculino: 75 },
      racial: { Branca: 60, Parda: 40 },
    };

    const singleFilter: FilterState = {
      ...INITIAL_FILTERS,
      genero: ['Feminino'],
    };
    const exact = getFilteredCount(rec, singleFilter);
    assert.equal(exact.count, 25);
    assert.equal(exact.estimated, false);

    const combinedFilters: FilterState = {
      ...INITIAL_FILTERS,
      genero: ['Feminino'],
      racial: ['Branca'],
    };
    const est = getFilteredCount(rec, combinedFilters);
    assert.equal(est.count, 15); // 100 * 0.25 * 0.60
    assert.equal(est.estimated, true);

    const agg = aggregateRecordsAcrossPeriod({ 2024: { '35': rec } }, [2024], combinedFilters);
    assert.equal(agg['35'].isEstimated, true);
    const summary = summarizeScope(Object.values(agg));
    assert.equal(summary.isEstimated, true);

    // Município com 0 óbitos da espinha permanece com count 0 em filtro único
    const zeroRec: LocalityRecord = { name: 'Sem óbitos', total: 0, population: 5000 };
    const zeroFiltered = getFilteredCount(zeroRec, singleFilter);
    assert.equal(zeroFiltered.count, 0);
    assert.equal(zeroFiltered.missingDimension, false);
  });

  it('6. Filtros simultâneos não truncam frações em municípios pequenos antes da soma', () => {
    const yearlyMaps: Record<number, Record<string, LocalityRecord>> = {
      2024: {
        '330001': {
          name: 'Município A',
          total: 1,
          population: 10000,
          genero: { Feminino: 1, Masculino: 0 },
          racial: { Branca: 0, Parda: 1 },
        },
        '330002': {
          name: 'Município B',
          total: 2,
          population: 10000,
          genero: { Feminino: 1, Masculino: 1 },
          racial: { Branca: 1, Parda: 1 },
        },
      },
    };

    const combined: FilterState = {
      ...INITIAL_FILTERS,
      genero: ['Feminino'],
      racial: ['Branca'],
    };

    // Município B: 2 * 0.5 * 0.5 = 0.5 (sem arredondamento prematuro)
    const agg = aggregateRecordsAcrossPeriod(yearlyMaps, [2024], combined);
    assertCloseTo(agg['330002'].totalCount, 0.5);
    const summary = summarizeScope(Object.values(agg));
    assertCloseTo(summary.totalCount, 0.5);
  });
});