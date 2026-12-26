import {
  BreakdownDimensionKey,
  LocalityRecord,
  UF_BY_CODE,
} from '../types/data';

export interface BuiltinDataset {
  brasilData: Record<number, Record<string, LocalityRecord>>;
  ufDataByCode: Record<string, Record<number, Record<string, LocalityRecord>>>;
  years: number[];
  availableUfs: Record<
    string,
    { sigla: string; name: string; years: number[]; municipalCount: number; updatedAt: string }
  >;
  availableDimensions: Partial<Record<BreakdownDimensionKey | 'meses', boolean>>;
  rowsValid: number;
}

const DIM_KEYS_FOR_ROLLUP: Array<BreakdownDimensionKey | 'meses'> = [
  'genero',
  'faixaEtaria',
  'racial',
  'estciv',
  'esc2010',
  'lococor',
  'meses',
  'renda',
  'moradia',
  'identidadeGenero',
  'antecedentes',
];

/**
 * Aggregates municipal records (6-digit IBGE codes) across all UFs into Brazil state-level records (2-digit UF codes).
 */
export function rollupMunicipalToBrasil(
  byYearMunicipal: Record<number, Record<string, LocalityRecord>>,
): Record<number, Record<string, LocalityRecord>> {
  const brasilByYear: Record<number, Record<string, LocalityRecord>> = {};

  for (const [yrStr, munMap] of Object.entries(byYearMunicipal)) {
    const yr = Number(yrStr);
    if (!Number.isInteger(yr)) continue;
    const statesMap: Record<string, LocalityRecord> = {};

    for (const [code6, mun] of Object.entries(munMap)) {
      const ufCode = code6.slice(0, 2);
      const ufInfo = UF_BY_CODE[ufCode];
      if (!ufInfo) continue;

      if (!statesMap[ufCode]) {
        statesMap[ufCode] = {
          name: ufInfo.name,
          total: 0,
          population: 0,
        };
      }
      const st = statesMap[ufCode];
      st.total += mun.total || 0;
      if (mun.population && mun.population > 0) {
        st.population = (st.population || 0) + mun.population;
      }
      if (mun.obitosComLacuna !== undefined) {
        st.obitosComLacuna = (st.obitosComLacuna ?? 0) + mun.obitosComLacuna;
        st.lacunaDenom = (st.lacunaDenom ?? 0) + (mun.lacunaDenom ?? mun.total ?? 0);
      }
      if (mun.intencaoIndeterminada !== undefined) {
        st.intencaoIndeterminada = (st.intencaoIndeterminada ?? 0) + mun.intencaoIndeterminada;
        st.intencaoDenom = (st.intencaoDenom ?? 0) + (mun.intencaoDenom ?? mun.total ?? 0);
      }

      for (const dimKey of DIM_KEYS_FOR_ROLLUP) {
        const src = mun[dimKey];
        if (!src) continue;
        if (!st[dimKey]) st[dimKey] = {};
        const dst = st[dimKey]!;
        for (const [cat, val] of Object.entries(src)) {
          if (val) dst[cat] = (dst[cat] || 0) + val;
        }
      }
    }

    for (const st of Object.values(statesMap)) {
      if (!st.population || st.population <= 0) {
        delete st.population;
      }
    }

    if (Object.keys(statesMap).length > 0) {
      brasilByYear[yr] = statesMap;
    }
  }

  return brasilByYear;
}

/**
 * Ensures every municipality-year present in the population backbone exists in `mergedByYear`
 * (injecting `total: 0` when absent from SIM CSVs) and standardizes `population` with the
 * official IBGE reference value.
 */
export function applyPopulationBackbone(
  mergedByYear: Record<number, Record<string, LocalityRecord>>,
  popByYear: Record<number, Record<string, number>>,
): void {
  for (const yrStr of Object.keys(mergedByYear)) {
    const yr = Number(yrStr);
    const popMap = popByYear[yr];
    if (!popMap) continue;
    const dstYear = mergedByYear[yr];
    for (const [code6, pop] of Object.entries(popMap)) {
      const existing = dstYear[code6];
      if (existing) {
        existing.population = pop;
      } else {
        dstYear[code6] = {
          name: code6,
          total: 0,
          population: pop,
        };
      }
    }
  }
}

let cachedBuiltinPromise: Promise<BuiltinDataset | null> | null = null;

const builtinUfCache = new Map<
  string,
  Promise<Record<number, Record<string, LocalityRecord>>>
>();

export function loadBuiltinUfDataset(
  ufCode: string,
): Promise<Record<number, Record<string, LocalityRecord>>> {
  if (!/^[0-9]{2}$/.test(ufCode)) return Promise.resolve({});
  const cached = builtinUfCache.get(ufCode);
  if (cached) return cached;

  const req = fetch(`/data/uf/${ufCode}.json`)
    .then(async (res) => {
      if (!res.ok) return {};
      return (await res.json()) as Record<number, Record<string, LocalityRecord>>;
    })
    .catch((err) => {
      console.warn(`Falha ao carregar base estática da UF ${ufCode}:`, err);
      return {};
    });

  builtinUfCache.set(ufCode, req);
  return req;
}

export function loadBuiltinCsvDataset(): Promise<BuiltinDataset | null> {
  if (cachedBuiltinPromise) return cachedBuiltinPromise;
  cachedBuiltinPromise = (async () => {
    try {
      const res = await fetch('/data/brasil.json');
      if (!res.ok) {
        console.warn(`Base otimizada brasil.json não encontrada (${res.status})`);
        return null;
      }
      const data = (await res.json()) as Omit<BuiltinDataset, 'ufDataByCode'>;
      return {
        ...data,
        ufDataByCode: {},
      };
    } catch (err) {
      console.error('Falha ao carregar base otimizada do Brasil:', err);
      return null;
    }
  })();
  return cachedBuiltinPromise;
}