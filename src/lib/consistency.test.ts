import { describe, expect, it } from 'bun:test';
import {
  aggregateRecordsAcrossPeriod,
  computePontoCegoFromCounts,
  getFilteredCount,
  summarizeScope,
} from './aggregation';
import { applyPopulationBackbone, rollupMunicipalToBrasil } from './csvParser';
import { mergeYearlyRecordMaps } from './dataService';
import { FilterState, INITIAL_FILTERS, LocalityRecord } from '../types/data';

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
    expect(brasilByYear[2023]['33'].total).toBe(120 + 35);
    expect(brasilByYear[2023]['33'].genero?.Feminino).toBe(40);
    expect(brasilByYear[2023]['33'].genero?.Masculino).toBe(115);
    expect(brasilByYear[2023]['35'].total).toBe(250);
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

    expect(mergedByYear[2024]['330455'].population).toBe(6200000);
    expect(mergedByYear[2024]['330093']).toBeDefined();
    expect(mergedByYear[2024]['330093'].total).toBe(0);
    expect(mergedByYear[2024]['330093'].population).toBe(10000);

    const brasil = rollupMunicipalToBrasil(mergedByYear);
    expect(brasil[2024]['33'].total).toBe(100);
    expect(brasil[2024]['33'].population).toBe(6210000);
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
    expect(mun.yearsWithData).toBe(3);
    expect(mun.sumCount).toBe(2);
    expect(mun.totalCount).toBeCloseTo(2 / 3, 10);
    expect(mun.sumPop).toBe(36000);
    expect(mun.population).toBeCloseTo(12000, 10);
    expect(mun.rate).toBeCloseTo((2 / 36000) * 100000, 10);

    const summary = summarizeScope(Object.values(agg));
    expect(summary.totalCount).toBeCloseTo(2 / 3, 10);
    expect(summary.sumPop).toBe(36000);
    expect(summary.rate).toBeCloseTo((2 / 36000) * 100000, 10);
    expect(summary.isEstimated).toBe(false);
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
    expect(rj.total).toBe(200);
    expect(rj.obitosComLacuna).toBe(20);
    expect(rj.lacunaDenom).toBe(100);
    expect(rj.intencaoIndeterminada).toBe(10);
    expect(rj.intencaoDenom).toBe(100);

    const pc = computePontoCegoFromCounts({
      rawTotal: rj.total,
      obitosComLacuna: rj.obitosComLacuna,
      lacunaDenom: rj.lacunaDenom,
      intencaoIndeterminada: rj.intencaoIndeterminada,
      intencaoDenom: rj.intencaoDenom,
    });
    expect(pc.hasExactLacuna).toBe(true);
    expect(pc.lacunaPct).toBeCloseTo(20, 10); // Não diluído para 10%
    expect(pc.lacunaCoveragePct).toBeCloseTo(50, 10);
    expect(pc.subnotificacaoPct).toBeCloseTo((10 / (100 + 10)) * 100, 10);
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
    expect(exact.count).toBe(25);
    expect(exact.estimated).toBe(false);

    const combinedFilters: FilterState = {
      ...INITIAL_FILTERS,
      genero: ['Feminino'],
      racial: ['Branca'],
    };
    const est = getFilteredCount(rec, combinedFilters);
    expect(est.count).toBe(15); // 100 * 0.25 * 0.60
    expect(est.estimated).toBe(true);

    const agg = aggregateRecordsAcrossPeriod({ 2024: { '35': rec } }, [2024], combinedFilters);
    expect(agg['35'].isEstimated).toBe(true);
    const summary = summarizeScope(Object.values(agg));
    expect(summary.isEstimated).toBe(true);

    // Município com 0 óbitos da espinha permanece com count 0 em filtro único
    const zeroRec: LocalityRecord = { name: 'Sem óbitos', total: 0, population: 5000 };
    const zeroFiltered = getFilteredCount(zeroRec, singleFilter);
    expect(zeroFiltered.count).toBe(0);
    expect(zeroFiltered.missingDimension).toBe(false);
  });

  it('6. Merge não destrutivo preserva obitosComLacuna e lacunaDenom da base integrada', () => {
    const builtin: Record<number, Record<string, LocalityRecord>> = {
      2024: {
        '33': {
          name: 'Rio de Janeiro',
          total: 200,
          population: 16000000,
          obitosComLacuna: 40,
          lacunaDenom: 200,
          intencaoIndeterminada: 15,
          intencaoDenom: 200,
        },
      },
    };
    const legacyFirestore: Record<number, Record<string, LocalityRecord>> = {
      2024: {
        '33': {
          name: 'Rio de Janeiro',
          total: 200,
          population: 16000000,
          genero: { Feminino: 50, Masculino: 150 },
        },
      },
    };

    const merged = mergeYearlyRecordMaps(builtin, legacyFirestore);
    expect(merged[2024]['33'].obitosComLacuna).toBe(40);
    expect(merged[2024]['33'].lacunaDenom).toBe(200);
    expect(merged[2024]['33'].intencaoIndeterminada).toBe(15);
    expect(merged[2024]['33'].intencaoDenom).toBe(200);
    expect(merged[2024]['33'].genero?.Feminino).toBe(50);
  });
});
