import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AdminUserEntry,
  AvailableDimensions,
  AvailableUfSummary,
  BrasilYearDoc,
  LocalityRecord,
  Manifest,
  UF_BY_CODE,
  UfChunkDoc,
  UploadLogEntry,
} from '../types/data';
import { rollupMunicipalToBrasil, splitMunicipalByUf } from './csvParser';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

const CHUNK_SIZE = 200;
const UF_CHUNK_BATCH_OPS = 3;
const COMMIT_TIMEOUT_MS = 25000;

function stripUndefined<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  const obj = value as Record<string, unknown>;
  // Preserve Firestore FieldValue sentinels (e.g. serverTimestamp())
  if (typeof obj.isEqual === 'function' || '_methodName' in obj) {
    return value;
  }
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      clean[k] = stripUndefined(v);
    }
  }
  return clean as T;
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(
        new Error(
          `Tempo esgotado (${Math.round(ms / 1000)}s) ao gravar "${label}" no Firestore. Isso geralmente acontece quando a cota diária gratuita foi atingida ou a conexão oscilou.`,
        ),
      );
    }, ms);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

const ufDataCache = new Map<string, Record<number, Record<string, LocalityRecord>>>();

export function clearUfCache(ufCode?: string): void {
  if (ufCode) ufDataCache.delete(ufCode);
  else ufDataCache.clear();
}

export const EMPTY_MANIFEST: Manifest = {
  years: [],
  defaultYear: 2025,
  availableUfs: {},
  availableDimensions: {},
  preliminaryYears: [2025],
  populationSourceNote:
    'A população de referência utiliza os Censos do IBGE (1996, 2000, 2007, 2010 e 2022). Para anos intercensitários, recomendam-se estimativas/projeções oficiais do IBGE ou o dado do último censo realizado, conforme indicado em cada base carregada.',
  totalRecordsCount: 0,
};

/**
 * Collects a sorted, deduplicated list of valid integer years (1990..2100)
 * from all available sources so the timeline slider never lags behind newly added years.
 */
export function collectAvailableYears(sources: {
  manifestYears?: number[];
  brasilData?: Record<number, Record<string, LocalityRecord>>;
  availableUfs?: Record<string, { years?: number[] }>;
  ufDataByCode?: Record<string, Record<number, Record<string, LocalityRecord>>>;
  extraYears?: number[];
}): number[] {
  const yearSet = new Set<number>();
  const addYear = (raw: unknown) => {
    const n = Number(raw);
    if (Number.isInteger(n) && n >= 1990 && n <= 2100) {
      yearSet.add(n);
    }
  };

  for (const y of sources.manifestYears || []) addYear(y);
  for (const y of sources.extraYears || []) addYear(y);
  if (sources.brasilData) {
    for (const [k, map] of Object.entries(sources.brasilData)) {
      if (map && Object.keys(map).length > 0) addYear(k);
    }
  }
  if (sources.availableUfs) {
    for (const uf of Object.values(sources.availableUfs)) {
      for (const y of uf?.years || []) addYear(y);
    }
  }
  if (sources.ufDataByCode) {
    for (const byYr of Object.values(sources.ufDataByCode)) {
      if (!byYr) continue;
      for (const [k, map] of Object.entries(byYr)) {
        if (map && Object.keys(map).length > 0) addYear(k);
      }
    }
  }

  return Array.from(yearSet).sort((a, b) => a - b);
}

export async function fetchManifest(): Promise<Manifest | null> {
  const path = 'meta/manifest';
  try {
    const snap = await getDoc(doc(db, 'meta', 'manifest'));
    if (!snap.exists()) return null;
    return snap.data() as Manifest;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchBrasilAllYears(): Promise<
  Record<number, Record<string, LocalityRecord>>
> {
  const path = 'brasil_years';
  try {
    const q = query(
      collection(db, path),
      where('year', '>=', 1990),
      where('year', '<=', 2100),
      orderBy('year', 'asc'),
      limit(60),
    );
    const snap = await getDocs(q);
    const result: Record<number, Record<string, LocalityRecord>> = {};
    snap.forEach((docSnap) => {
      const data = docSnap.data() as BrasilYearDoc;
      if (data && typeof data.year === 'number' && data.states) {
        result[data.year] = data.states;
      }
    });
    return result;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchUfMunicipalData(
  ufCode: string,
  forceRefresh = false,
): Promise<Record<number, Record<string, LocalityRecord>>> {
  if (!/^[0-9]{2}$/.test(ufCode)) {
    return {};
  }
  if (!forceRefresh && ufDataCache.has(ufCode)) {
    return ufDataCache.get(ufCode)!;
  }
  const path = 'uf_chunks';
  try {
    const q = query(
      collection(db, path),
      where('uf', '==', ufCode),
      limit(250),
    );
    const snap = await getDocs(q);
    const result: Record<number, Record<string, LocalityRecord>> = {};
    snap.forEach((docSnap) => {
      const chunk = docSnap.data() as UfChunkDoc;
      if (!result[chunk.year]) result[chunk.year] = {};
      Object.assign(result[chunk.year], chunk.municipalities || {});
    });
    ufDataCache.set(ufCode, result);
    return result;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function mergeLocalityRecord(
  base: LocalityRecord | undefined,
  incoming: LocalityRecord,
): LocalityRecord {
  if (!base) return stripUndefined({ ...incoming });
  const merged: LocalityRecord = {
    name: incoming.name && incoming.name !== base.name ? incoming.name : base.name,
    total: incoming.total > 0 ? incoming.total : base.total,
  };
  const pop = incoming.population ?? base.population;
  if (pop !== undefined) {
    merged.population = pop;
  }
  const lacuna =
    incoming.obitosComLacuna !== undefined ? incoming.obitosComLacuna : base.obitosComLacuna;
  if (lacuna !== undefined) {
    merged.obitosComLacuna = lacuna;
  }
  const lacunaDenom =
    incoming.lacunaDenom !== undefined ? incoming.lacunaDenom : base.lacunaDenom;
  if (lacunaDenom !== undefined) {
    merged.lacunaDenom = lacunaDenom;
  }
  const indet =
    incoming.intencaoIndeterminada !== undefined
      ? incoming.intencaoIndeterminada
      : base.intencaoIndeterminada;
  if (indet !== undefined) {
    merged.intencaoIndeterminada = indet;
  }
  const intencaoDenom =
    incoming.intencaoDenom !== undefined ? incoming.intencaoDenom : base.intencaoDenom;
  if (intencaoDenom !== undefined) {
    merged.intencaoDenom = intencaoDenom;
  }
  const dimKeys: Array<keyof AvailableDimensions> = [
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
  for (const key of dimKeys) {
    if (base[key] || incoming[key]) {
      merged[key] = { ...(base[key] || {}), ...(incoming[key] || {}) };
    }
  }
  return merged;
}

/**
 * Non-destructive per-year, per-locality, per-field merge between a base dataset
 * (e.g. bundled CSVs with IBGE population backbone and quality indicators) and
 * an override map (e.g. Firestore documents).
 */
export function mergeYearlyRecordMaps(
  base: Record<number, Record<string, LocalityRecord>> | undefined,
  override: Record<number, Record<string, LocalityRecord>> | undefined,
): Record<number, Record<string, LocalityRecord>> {
  const result: Record<number, Record<string, LocalityRecord>> = {};
  if (base) {
    for (const [yrStr, recMap] of Object.entries(base)) {
      const yr = Number(yrStr);
      result[yr] = { ...recMap };
    }
  }
  if (override) {
    for (const [yrStr, recMap] of Object.entries(override)) {
      const yr = Number(yrStr);
      const dst = result[yr] ? { ...result[yr] } : {};
      for (const [code, incoming] of Object.entries(recMap)) {
        dst[code] = mergeLocalityRecord(dst[code], incoming);
      }
      result[yr] = dst;
    }
  }
  return result;
}

function detectDimensionsInRecordMap(
  records: Record<string, LocalityRecord>,
): AvailableDimensions {
  const dims: AvailableDimensions = {};
  const keys: Array<keyof AvailableDimensions> = [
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
  for (const rec of Object.values(records)) {
    for (const k of keys) {
      const val = rec[k];
      if (val && Object.keys(val).length > 0) {
        dims[k] = true;
      }
    }
  }
  return dims;
}

function requireAdminUid(): { uid: string; email: string } {
  const user = auth.currentUser;
  if (!user || !user.uid) {
    throw new Error('Faça login com uma conta administradora antes de publicar.');
  }
  return { uid: user.uid, email: user.email || '' };
}

export async function publishBrasilData(params: {
  byYear: Record<number, Record<string, LocalityRecord>>;
  mode: 'merge' | 'replace';
  fileName: string;
  rowsProcessed: number;
  currentManifest: Manifest | null;
  existingBrasilData: Record<number, Record<string, LocalityRecord>>;
}): Promise<{ manifest: Manifest; updatedData: Record<number, Record<string, LocalityRecord>> }> {
  const { uid, email } = requireAdminUid();
  const yearsAffected = Object.keys(params.byYear)
    .map(Number)
    .filter((y) => !Number.isNaN(y))
    .sort((a, b) => a - b);

  const updatedData: Record<number, Record<string, LocalityRecord>> = {
    ...params.existingBrasilData,
  };
  const dims: AvailableDimensions = { ...(params.currentManifest?.availableDimensions || {}) };

  const batch = writeBatch(db);

  for (const yr of yearsAffected) {
    const incomingStates = params.byYear[yr] || {};
    const targetStates: Record<string, LocalityRecord> =
      params.mode === 'merge' ? { ...(params.existingBrasilData[yr] || {}) } : {};

    for (const [ufCode, rec] of Object.entries(incomingStates)) {
      targetStates[ufCode] =
        params.mode === 'merge' ? mergeLocalityRecord(targetStates[ufCode], rec) : rec;
    }

    updatedData[yr] = targetStates;
    Object.assign(dims, detectDimensionsInRecordMap(targetStates));

    batch.set(doc(db, 'brasil_years', String(yr)), {
      year: yr,
      states: targetStates,
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
  }

  const allYears = collectAvailableYears({
    manifestYears: params.currentManifest?.years,
    brasilData: updatedData,
    availableUfs: params.currentManifest?.availableUfs,
    extraYears: yearsAffected,
  });

  const nextManifest: Manifest = {
    years: allYears.slice(0, 60),
    defaultYear:
      allYears.length > 0
        ? allYears.includes(params.currentManifest?.defaultYear ?? -1)
          ? params.currentManifest!.defaultYear
          : allYears[allYears.length - 1]
        : 2025,
    availableUfs: { ...(params.currentManifest?.availableUfs || {}) },
    availableDimensions: dims,
    preliminaryYears: params.currentManifest?.preliminaryYears || [2025],
    populationSourceNote:
      params.currentManifest?.populationSourceNote || EMPTY_MANIFEST.populationSourceNote,
    totalRecordsCount: Object.values(updatedData).reduce(
      (acc, yrObj) => acc + Object.keys(yrObj).length,
      0,
    ) +
      Object.values(params.currentManifest?.availableUfs || {}).reduce(
        (acc, uf) => acc + uf.municipalCount * Math.max(1, uf.years.length),
        0,
      ),
    updatedAt: serverTimestamp(),
    updatedBy: uid,
  };

  batch.set(doc(db, 'meta', 'manifest'), nextManifest);

  const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  batch.set(doc(db, 'upload_logs', logId), {
    fileName: params.fileName.slice(0, 200),
    scope: 'brasil',
    uf: 'BR',
    years: yearsAffected.slice(0, 60),
    rowsProcessed: params.rowsProcessed,
    uploadedBy: uid,
    uploadedByEmail: email.slice(0, 200),
    uploadedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return { manifest: nextManifest, updatedData };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'brasil_years');
  }
}

export async function publishUfData(params: {
  ufCode: string;
  byYear: Record<number, Record<string, LocalityRecord>>;
  mode: 'merge' | 'replace';
  fileName: string;
  rowsProcessed: number;
  currentManifest: Manifest | null;
}): Promise<Manifest> {
  const { uid, email } = requireAdminUid();
  const ufInfo = UF_BY_CODE[params.ufCode];
  if (!ufInfo) throw new Error(`Código de UF inválido: ${params.ufCode}`);

  const existingUfData =
    params.mode === 'merge' ? await fetchUfMunicipalData(params.ufCode, true) : {};

  const yearsAffected = Object.keys(params.byYear)
    .map(Number)
    .filter((y) => !Number.isNaN(y))
    .sort((a, b) => a - b);

  const dims: AvailableDimensions = { ...(params.currentManifest?.availableDimensions || {}) };

  const allMunicipalitiesSeen = new Set<string>();
  const batchWrites: Array<{ path: string; id: string; payload: Record<string, unknown> }> = [];

  for (const yr of yearsAffected) {
    const incomingMuns = params.byYear[yr] || {};
    const targetMuns: Record<string, LocalityRecord> =
      params.mode === 'merge' ? { ...(existingUfData[yr] || {}) } : {};

    for (const [code6, rec] of Object.entries(incomingMuns)) {
      targetMuns[code6] =
        params.mode === 'merge' ? mergeLocalityRecord(targetMuns[code6], rec) : rec;
      allMunicipalitiesSeen.add(code6);
    }

    Object.assign(dims, detectDimensionsInRecordMap(targetMuns));

    const entries = Object.entries(targetMuns).sort(([a], [b]) => a.localeCompare(b));
    const chunkCount = Math.max(1, Math.ceil(entries.length / CHUNK_SIZE));
    for (let i = 0; i < chunkCount; i += 1) {
      const slice = entries.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
      const chunkMap: Record<string, LocalityRecord> = Object.fromEntries(slice);
      const chunkId = `${params.ufCode}_${yr}_${i}`;
      batchWrites.push({
        path: 'uf_chunks',
        id: chunkId,
        payload: {
          uf: params.ufCode,
          year: yr,
          chunkIndex: i,
          municipalities: chunkMap,
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        },
      });
    }
  }

  // Commit in small index-safe batches (max 3 chunk docs per commit, ~15k leaf fields)
  try {
    for (let i = 0; i < batchWrites.length; i += UF_CHUNK_BATCH_OPS) {
      const slice = batchWrites.slice(i, i + UF_CHUNK_BATCH_OPS);
      const batch = writeBatch(db);
      for (const item of slice) {
        batch.set(doc(db, item.path, item.id), stripUndefined(item.payload));
      }
      await withTimeout(
        batch.commit(),
        COMMIT_TIMEOUT_MS,
        `uf_chunks ${ufInfo.sigla} (${i + 1}–${i + slice.length})`,
      );
    }

    // Also update manifest + audit log
    const prevUfSummary = params.currentManifest?.availableUfs?.[params.ufCode];
    const combinedUfYears = Array.from(
      new Set([...(prevUfSummary?.years || []), ...yearsAffected]),
    ).sort((a, b) => a - b);

    const ufSummary: AvailableUfSummary = {
      sigla: ufInfo.sigla,
      name: ufInfo.name,
      years: combinedUfYears.slice(0, 60),
      municipalCount: Math.max(prevUfSummary?.municipalCount || 0, allMunicipalitiesSeen.size),
      updatedAt: new Date().toISOString(),
    };

    const nextAvailableUfs = {
      ...(params.currentManifest?.availableUfs || {}),
      [params.ufCode]: ufSummary,
    };

    const allYears = collectAvailableYears({
      manifestYears: params.currentManifest?.years,
      availableUfs: nextAvailableUfs,
      extraYears: yearsAffected,
    });

    const nextManifest: Manifest = {
      years: allYears.slice(0, 60),
      defaultYear:
        allYears.length > 0
          ? allYears.includes(params.currentManifest?.defaultYear ?? -1)
            ? params.currentManifest!.defaultYear
            : allYears[allYears.length - 1]
          : 2025,
      availableUfs: nextAvailableUfs,
      availableDimensions: dims,
      preliminaryYears: params.currentManifest?.preliminaryYears || [2025],
      populationSourceNote:
        params.currentManifest?.populationSourceNote || EMPTY_MANIFEST.populationSourceNote,
      totalRecordsCount: Object.values(nextAvailableUfs).reduce(
        (acc, uf) => acc + uf.municipalCount * Math.max(1, uf.years.length),
        0,
      ),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    };

    const finalBatch = writeBatch(db);
    finalBatch.set(doc(db, 'meta', 'manifest'), nextManifest);

    const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    finalBatch.set(doc(db, 'upload_logs', logId), {
      fileName: params.fileName.slice(0, 200),
      scope: 'municipios',
      uf: params.ufCode,
      years: yearsAffected.slice(0, 60),
      rowsProcessed: params.rowsProcessed,
      uploadedBy: uid,
      uploadedByEmail: email.slice(0, 200),
      uploadedAt: serverTimestamp(),
    });
    await finalBatch.commit();

    clearUfCache(params.ufCode);
    return nextManifest;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'uf_chunks');
  }
}

export async function publishBrasilCompletoData(params: {
  byYearMunicipal: Record<number, Record<string, LocalityRecord>>;
  mode: 'merge' | 'replace';
  fileName: string;
  rowsProcessed: number;
  currentManifest: Manifest | null;
  existingBrasilData: Record<number, Record<string, LocalityRecord>>;
  onProgress?: (pct: number, status: string) => void;
  shouldCancel?: () => boolean;
}): Promise<{
  manifest: Manifest;
  updatedBrasilData: Record<number, Record<string, LocalityRecord>>;
  ufCodesUpdated: string[];
}> {
  const { uid, email } = requireAdminUid();
  const yearsAffected = Object.keys(params.byYearMunicipal)
    .map(Number)
    .filter((y) => !Number.isNaN(y))
    .sort((a, b) => a - b);

  const byUf = splitMunicipalByUf(params.byYearMunicipal);
  const ufCodesUpdated = Object.keys(byUf).sort();
  if (ufCodesUpdated.length === 0) {
    throw new Error('Nenhum código de município válido (6 dígitos IBGE) encontrado no arquivo.');
  }

  params.onProgress?.(5, 'Agrupando totais estaduais do Brasil...');

  const rolledUpBrasil = rollupMunicipalToBrasil(params.byYearMunicipal);
  const updatedBrasilData: Record<number, Record<string, LocalityRecord>> = {
    ...params.existingBrasilData,
  };
  const dims: AvailableDimensions = { ...(params.currentManifest?.availableDimensions || {}) };

  const brasilBatchItems: Array<{ id: string; year: number; payload: Record<string, unknown> }> = [];
  for (const yr of yearsAffected) {
    const incomingStates = rolledUpBrasil[yr] || {};
    const targetStates: Record<string, LocalityRecord> =
      params.mode === 'merge' ? { ...(params.existingBrasilData[yr] || {}) } : {};

    for (const [ufCode, rec] of Object.entries(incomingStates)) {
      targetStates[ufCode] =
        params.mode === 'merge' ? mergeLocalityRecord(targetStates[ufCode], rec) : stripUndefined(rec);
    }

    updatedBrasilData[yr] = targetStates;
    Object.assign(dims, detectDimensionsInRecordMap(targetStates));

    brasilBatchItems.push({
      id: String(yr),
      year: yr,
      payload: stripUndefined({
        year: yr,
        states: targetStates,
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      }),
    });
  }

  // Build uf_chunks across all UFs in a single pass
  const ufBatchWrites: Array<{ id: string; label: string; payload: Record<string, unknown> }> = [];
  const nextAvailableUfs: Record<string, AvailableUfSummary> = {
    ...(params.currentManifest?.availableUfs || {}),
  };

  for (let uIdx = 0; uIdx < ufCodesUpdated.length; uIdx += 1) {
    if (params.shouldCancel?.()) {
      throw new Error('Envio cancelado pelo usuário antes de gravar no banco.');
    }

    const ufCode = ufCodesUpdated[uIdx];
    const ufInfo = UF_BY_CODE[ufCode];
    if (!ufInfo) continue;

    const incomingUfByYear = byUf[ufCode];
    const ufYears = Object.keys(incomingUfByYear)
      .map(Number)
      .filter((y) => !Number.isNaN(y))
      .sort((a, b) => a - b);

    const existingUfData =
      params.mode === 'merge' && params.currentManifest?.availableUfs?.[ufCode]
        ? await fetchUfMunicipalData(ufCode, true)
        : {};

    const munsSeen = new Set<string>();
    for (const yr of ufYears) {
      const incomingMuns = incomingUfByYear[yr] || {};
      const targetMuns: Record<string, LocalityRecord> =
        params.mode === 'merge' ? { ...(existingUfData[yr] || {}) } : {};

      for (const [code6, rec] of Object.entries(incomingMuns)) {
        targetMuns[code6] =
          params.mode === 'merge' ? mergeLocalityRecord(targetMuns[code6], rec) : stripUndefined(rec);
        munsSeen.add(code6);
      }

      Object.assign(dims, detectDimensionsInRecordMap(targetMuns));

      const entries = Object.entries(targetMuns).sort(([a], [b]) => a.localeCompare(b));
      const chunkCount = Math.max(1, Math.ceil(entries.length / CHUNK_SIZE));
      for (let i = 0; i < chunkCount; i += 1) {
        const slice = entries.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
        const chunkMap: Record<string, LocalityRecord> = Object.fromEntries(slice);
        ufBatchWrites.push({
          id: `${ufCode}_${yr}_${i}`,
          label: `${ufInfo.sigla} ${yr}`,
          payload: stripUndefined({
            uf: ufCode,
            year: yr,
            chunkIndex: i,
            municipalities: chunkMap,
            updatedAt: serverTimestamp(),
            updatedBy: uid,
          }),
        });
      }
    }

    const prevSummary = nextAvailableUfs[ufCode];
    const combinedUfYears = Array.from(new Set([...(prevSummary?.years || []), ...ufYears])).sort(
      (a, b) => a - b,
    );
    nextAvailableUfs[ufCode] = {
      sigla: ufInfo.sigla,
      name: ufInfo.name,
      years: combinedUfYears.slice(0, 60),
      municipalCount: Math.max(prevSummary?.municipalCount || 0, munsSeen.size),
      updatedAt: new Date().toISOString(),
    };

    const prepPct = 6 + Math.round(((uIdx + 1) / ufCodesUpdated.length) * 14);
    params.onProgress?.(
      prepPct,
      `Preparando ${ufInfo.sigla} (${uIdx + 1}/${ufCodesUpdated.length} estados)...`,
    );
    if ((uIdx + 1) % 6 === 0) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  try {
    // Write brasil_years 1 doc at a time so each commit stays tiny (~12KB, ~860 leaf fields)
    // and never stalls behind Firestore transaction/index fan-out limits.
    const totalBr = brasilBatchItems.length;
    for (let i = 0; i < totalBr; i += 1) {
      if (params.shouldCancel?.()) {
        throw new Error('Envio cancelado pelo usuário.');
      }
      const item = brasilBatchItems[i];
      const pct = 20 + Math.round((i / Math.max(1, totalBr)) * 15);
      params.onProgress?.(
        pct,
        `Salvando totais do Brasil: ${item.year} (${i + 1}/${totalBr})...`,
      );
      await withTimeout(
        setDoc(doc(db, 'brasil_years', item.id), item.payload),
        COMMIT_TIMEOUT_MS,
        `brasil_years/${item.id}`,
      );
    }

    params.onProgress?.(
      35,
      `Totais estaduais salvos (${totalBr} ano(s)). Enviando ${ufBatchWrites.length} blocos municipais...`,
    );

    // Write uf_chunks in small index-safe batches of 3 docs (~220KB, ~15k leaf fields max)
    const totalChunks = ufBatchWrites.length;
    for (let i = 0; i < totalChunks; i += UF_CHUNK_BATCH_OPS) {
      if (params.shouldCancel?.()) {
        throw new Error('Envio cancelado pelo usuário.');
      }
      const slice = ufBatchWrites.slice(i, i + UF_CHUNK_BATCH_OPS);
      const batch = writeBatch(db);
      for (const item of slice) {
        batch.set(doc(db, 'uf_chunks', item.id), item.payload);
      }
      const doneBefore = i;
      const pct = 35 + Math.round((doneBefore / Math.max(1, totalChunks)) * 60);
      const label = slice[0]?.label || '';
      params.onProgress?.(
        pct,
        `Enviando municípios: ${Math.min(i + slice.length, totalChunks)}/${totalChunks} blocos (${label})...`,
      );
      await withTimeout(
        batch.commit(),
        COMMIT_TIMEOUT_MS,
        `uf_chunks (${label})`,
      );
    }

    params.onProgress?.(96, 'Atualizando índice de anos (manifest)...');

    const allYears = collectAvailableYears({
      manifestYears: params.currentManifest?.years,
      brasilData: updatedBrasilData,
      availableUfs: nextAvailableUfs,
      extraYears: yearsAffected,
    });

    const nextManifest: Manifest = {
      years: allYears.slice(0, 60),
      defaultYear:
        allYears.length > 0
          ? allYears.includes(params.currentManifest?.defaultYear ?? -1)
            ? params.currentManifest!.defaultYear
            : allYears[allYears.length - 1]
          : 2025,
      availableUfs: nextAvailableUfs,
      availableDimensions: dims,
      preliminaryYears: params.currentManifest?.preliminaryYears || [2025],
      populationSourceNote:
        params.currentManifest?.populationSourceNote || EMPTY_MANIFEST.populationSourceNote,
      totalRecordsCount: Object.values(nextAvailableUfs).reduce(
        (acc, uf) => acc + uf.municipalCount * Math.max(1, uf.years.length),
        0,
      ),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    };

    const finalBatch = writeBatch(db);
    finalBatch.set(doc(db, 'meta', 'manifest'), stripUndefined(nextManifest));

    const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    finalBatch.set(doc(db, 'upload_logs', logId), {
      fileName: params.fileName.slice(0, 200),
      scope: 'municipios',
      uf: 'ALL',
      years: yearsAffected.slice(0, 60),
      rowsProcessed: params.rowsProcessed,
      uploadedBy: uid,
      uploadedByEmail: email.slice(0, 200),
      uploadedAt: serverTimestamp(),
    });
    await withTimeout(finalBatch.commit(), COMMIT_TIMEOUT_MS, 'meta/manifest');

    for (const ufCode of ufCodesUpdated) {
      clearUfCache(ufCode);
    }

    params.onProgress?.(100, 'Publicação concluída!');
    return { manifest: nextManifest, updatedBrasilData, ufCodesUpdated };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'uf_chunks');
  }
}

export async function updateManifestSettings(params: {
  currentManifest: Manifest;
  populationSourceNote: string;
  preliminaryYears: number[];
  defaultYear: number;
  brasilData?: Record<number, Record<string, LocalityRecord>>;
}): Promise<Manifest> {
  const { uid } = requireAdminUid();
  const syncedYears = collectAvailableYears({
    manifestYears: params.currentManifest.years,
    brasilData: params.brasilData,
    availableUfs: params.currentManifest.availableUfs,
  });
  const effectiveYears = syncedYears.length > 0 ? syncedYears.slice(0, 60) : params.currentManifest.years;
  const next: Manifest = {
    ...params.currentManifest,
    years: effectiveYears,
    populationSourceNote: params.populationSourceNote.slice(0, 600),
    preliminaryYears: params.preliminaryYears.slice(0, 60),
    defaultYear: params.defaultYear,
    updatedAt: serverTimestamp(),
    updatedBy: uid,
  };
  try {
    await setDoc(doc(db, 'meta', 'manifest'), next);
    return next;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'meta/manifest');
  }
}

export async function syncManifestYearsFromFirestore(params: {
  currentManifest: Manifest | null;
  extraYears?: number[];
}): Promise<{ manifest: Manifest; brasilData: Record<number, Record<string, LocalityRecord>> }> {
  const { uid } = requireAdminUid();
  const base = params.currentManifest || EMPTY_MANIFEST;
  const brasilData = await fetchBrasilAllYears();
  const syncedYears = collectAvailableYears({
    manifestYears: [],
    brasilData,
    availableUfs: base.availableUfs,
    extraYears: params.extraYears,
  }).slice(0, 60);

  const nextDefault =
    syncedYears.length > 0
      ? syncedYears.includes(base.defaultYear)
        ? base.defaultYear
        : syncedYears[syncedYears.length - 1]
      : base.defaultYear;

  const nextManifest: Manifest = {
    ...base,
    years: syncedYears,
    defaultYear: nextDefault,
    updatedAt: serverTimestamp(),
    updatedBy: uid,
  };
  try {
    await setDoc(doc(db, 'meta', 'manifest'), nextManifest);
    return { manifest: nextManifest, brasilData };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'meta/manifest');
  }
}

export async function deleteUfAllData(
  ufCode: string,
  currentManifest: Manifest,
): Promise<Manifest> {
  const { uid, email } = requireAdminUid();
  try {
    const q = query(collection(db, 'uf_chunks'), where('uf', '==', ufCode), limit(250));
    const snap = await getDocs(q);
    const batch = writeBatch(db);
    snap.forEach((docSnap) => {
      batch.delete(docSnap.ref);
    });

    const nextAvailableUfs = { ...currentManifest.availableUfs };
    delete nextAvailableUfs[ufCode];

    const nextManifest: Manifest = {
      ...currentManifest,
      availableUfs: nextAvailableUfs,
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    };
    batch.set(doc(db, 'meta', 'manifest'), nextManifest);

    const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    batch.set(doc(db, 'upload_logs', logId), {
      fileName: `Remoção UF ${UF_BY_CODE[ufCode]?.sigla || ufCode}`,
      scope: 'delete',
      uf: ufCode,
      years: currentManifest.availableUfs[ufCode]?.years || [],
      rowsProcessed: snap.size,
      uploadedBy: uid,
      uploadedByEmail: email.slice(0, 200),
      uploadedAt: serverTimestamp(),
    });

    await batch.commit();
    clearUfCache(ufCode);
    return nextManifest;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'uf_chunks');
  }
}

export async function deleteBrasilYear(
  year: number,
  currentManifest: Manifest,
  existingBrasilData?: Record<number, Record<string, LocalityRecord>>,
): Promise<Manifest> {
  const { uid, email } = requireAdminUid();
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'brasil_years', String(year)));

    const remainingBrasil: Record<number, Record<string, LocalityRecord>> = {
      ...(existingBrasilData || {}),
    };
    delete remainingBrasil[year];

    const remainingYears = collectAvailableYears({
      manifestYears: currentManifest.years.filter((y) => y !== year),
      brasilData: remainingBrasil,
      availableUfs: currentManifest.availableUfs,
    }).slice(0, 60);

    const nextManifest: Manifest = {
      ...currentManifest,
      years: remainingYears,
      defaultYear:
        remainingYears.length > 0
          ? remainingYears.includes(currentManifest.defaultYear)
            ? currentManifest.defaultYear
            : remainingYears[remainingYears.length - 1]
          : currentManifest.defaultYear,
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    };
    batch.set(doc(db, 'meta', 'manifest'), nextManifest);

    const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    batch.set(doc(db, 'upload_logs', logId), {
      fileName: `Remoção Brasil ${year}`,
      scope: 'delete',
      uf: 'BR',
      years: [year],
      rowsProcessed: 1,
      uploadedBy: uid,
      uploadedByEmail: email.slice(0, 200),
      uploadedAt: serverTimestamp(),
    });
    await batch.commit();
    return nextManifest;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `brasil_years/${year}`);
  }
}

export async function fetchUploadLogs(): Promise<UploadLogEntry[]> {
  const path = 'upload_logs';
  try {
    const q = query(collection(db, path), orderBy('uploadedAt', 'desc'), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<UploadLogEntry, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function checkIsAdminUser(uid: string): Promise<boolean> {
  const path = `admins/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function fetchAdmins(): Promise<AdminUserEntry[]> {
  const path = 'admins';
  try {
    const q = query(collection(db, path), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      uid: d.id,
      ...(d.data() as Omit<AdminUserEntry, 'uid'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addAdminUser(
  targetUid: string,
  email: string,
  displayName?: string,
): Promise<void> {
  const { uid } = requireAdminUid();
  const cleanId = targetUid.trim();
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(cleanId)) {
    throw new Error('UID inválido. Use apenas letras, números, "_" ou "-".');
  }
  try {
    await setDoc(doc(db, 'admins', cleanId), {
      email: email.trim().slice(0, 200),
      displayName: (displayName || '').trim().slice(0, 120),
      grantedBy: uid,
      grantedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `admins/${cleanId}`);
  }
}

export async function removeAdminUser(targetUid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'admins', targetUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `admins/${targetUid}`);
  }
}
