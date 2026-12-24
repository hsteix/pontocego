import * as d3 from 'd3';

export interface GeoFeature {
  type: 'Feature';
  properties: {
    codarea: string;
    [key: string]: unknown;
  };
  geometry: unknown;
}

export interface GeoFeatureCollection {
  type: 'FeatureCollection';
  features: GeoFeature[];
}

type Position = [number, number] | number[];

/**
 * IBGE API v3 returns GeoJSON following RFC 7946 (CCW outer rings), whereas D3's
 * spherical geo projections expect clockwise outer rings (and CCW holes).
 * Without rewinding, every polygon has area ~4*PI and fills the entire viewport.
 */
function rewindRing(ring: Position[], shouldBeHole: boolean): Position[] {
  if (ring.length < 3) return ring;
  const area = d3.geoArea({
    type: 'Polygon',
    coordinates: [ring],
  } as unknown as d3.GeoPermissibleObjects);
  const isClockwise = area <= 2 * Math.PI;
  const needsReverse = shouldBeHole ? isClockwise : !isClockwise;
  return needsReverse ? [...ring].reverse() : ring;
}

function rewindGeometry(geometry: unknown): unknown {
  if (!geometry || typeof geometry !== 'object') return geometry;
  const geom = geometry as { type?: string; coordinates?: unknown };
  if (geom.type === 'Polygon' && Array.isArray(geom.coordinates)) {
    const rings = geom.coordinates as Position[][];
    return {
      ...geom,
      coordinates: rings.map((ring, idx) => rewindRing(ring, idx > 0)),
    };
  }
  if (geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
    const polys = geom.coordinates as Position[][][];
    return {
      ...geom,
      coordinates: polys.map((rings) => rings.map((ring, idx) => rewindRing(ring, idx > 0))),
    };
  }
  return geometry;
}

function normalizeGeoJsonWinding(fc: GeoFeatureCollection): GeoFeatureCollection {
  return {
    type: 'FeatureCollection',
    features: (fc.features || []).map((f) => ({
      ...f,
      geometry: rewindGeometry(f.geometry),
    })),
  };
}

export type SubdivisionKind = 'b' | 'd' | 's'; // bairro | distrito | subdistrito

export interface MunicipalityBairrosGeo {
  kind: SubdivisionKind;
  geojson: GeoFeatureCollection;
}

const malhaCache = new Map<string, GeoFeatureCollection>();
const bairrosGeoCache = new Map<string, MunicipalityBairrosGeo | null>();
let bairrosIndexPromise: Promise<Record<string, [SubdivisionKind, number]>> | null = null;
const municipalityNamesCache = new Map<string, Record<string, string>>();
const municipalityCode7Cache = new Map<string, Record<string, string>>();
const subdivisionsCache = new Map<string, MunicipalitySubdivisions>();
const allMunicipalitiesCache: { loaded: boolean; items: Array<{ code6: string; ufCode: string; name: string }> } = {
  loaded: false,
  items: [],
};

export interface MunicipalitySubdivisions {
  subdistritos: Array<{ id: string; name: string }>;
  distritos: Array<{ id: string; name: string }>;
}

async function loadBairrosIndex(): Promise<Record<string, [SubdivisionKind, number]>> {
  if (!bairrosIndexPromise) {
    bairrosIndexPromise = fetch('/assets/bairros/index.json')
      .then((res) => (res.ok ? res.json() : {}))
      .catch(() => ({})) as Promise<Record<string, [SubdivisionKind, number]>>;
  }
  return bairrosIndexPromise;
}

/**
 * Fetches official IBGE Censo 2022 intraurban polygon subdivisions (bairros, or
 * distritos/subdistritos for capitals like São Paulo, Brasília, Goiânia and São Luís)
 * bundled in /public/assets/bairros/. Returns null if the municipality has no
 * official intraurban polygon mesh in the bundle.
 */
export async function fetchMunicipalityBairros(
  code6: string,
): Promise<MunicipalityBairrosGeo | null> {
  if (bairrosGeoCache.has(code6)) {
    return bairrosGeoCache.get(code6) ?? null;
  }
  const index = await loadBairrosIndex();
  const entry = index[code6];
  if (!entry) {
    bairrosGeoCache.set(code6, null);
    return null;
  }
  try {
    const res = await fetch(`/assets/bairros/${code6}.json`);
    if (!res.ok) {
      bairrosGeoCache.set(code6, null);
      return null;
    }
    const raw = (await res.json()) as GeoFeatureCollection;
    const result: MunicipalityBairrosGeo = {
      kind: entry[0],
      geojson: normalizeGeoJsonWinding(raw),
    };
    bairrosGeoCache.set(code6, result);
    return result;
  } catch {
    bairrosGeoCache.set(code6, null);
    return null;
  }
}

export async function fetchIbgeMalha(
  level: 'BR' | 'UF',
  codigoUf?: string,
): Promise<GeoFeatureCollection> {
  const key = level === 'BR' ? 'BR' : `UF_${codigoUf}`;
  const cached = malhaCache.get(key);
  if (cached) return cached;

  const url =
    level === 'BR'
      ? 'https://servicodados.ibge.gov.br/api/v3/malhas/paises/BR?formato=application/vnd.geo+json&intrarregiao=UF&qualidade=minima'
      : `https://servicodados.ibge.gov.br/api/v3/malhas/estados/${codigoUf}?formato=application/vnd.geo+json&intrarregiao=municipio&qualidade=minima`;

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Não foi possível carregar a malha oficial do IBGE (${response.status}).`);
  }
  const raw = (await response.json()) as GeoFeatureCollection;
  const geojson = normalizeGeoJsonWinding(raw);
  malhaCache.set(key, geojson);
  return geojson;
}

/**
 * Fetches high-resolution official IBGE polygon for a single municipality (7-digit code).
 */
export async function fetchMunicipalityOutline(
  code7: string,
): Promise<GeoFeatureCollection> {
  const key = `MUN_${code7}`;
  const cached = malhaCache.get(key);
  if (cached) return cached;

  const url = `https://servicodados.ibge.gov.br/api/v3/malhas/municipios/${code7}?formato=application/vnd.geo+json&qualidade=maxima`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Não foi possível carregar o limite do município no IBGE (${response.status}).`);
  }
  const raw = (await response.json()) as GeoFeatureCollection;
  const geojson = normalizeGeoJsonWinding(raw);
  malhaCache.set(key, geojson);
  return geojson;
}

/**
 * Fetches official IBGE subdistritos (e.g. bairros/regiões administrativas) and distritos
 * for a municipality using its 7-digit IBGE code.
 */
export async function fetchMunicipalitySubdivisions(
  code7: string,
): Promise<MunicipalitySubdivisions> {
  const cached = subdivisionsCache.get(code7);
  if (cached) return cached;

  const fetchList = async (kind: 'subdistritos' | 'distritos') => {
    try {
      const res = await fetch(
        `https://servicodados.ibge.gov.br/api/v1/localidades/municipios/${code7}/${kind}`,
      );
      if (!res.ok) return [];
      const arr = (await res.json()) as Array<{ id: number | string; nome: string }>;
      const seen = new Set<string>();
      return arr
        .filter((item) => {
          const key = item.nome.trim().toLowerCase();
          if (!key || seen.has(key)) return false;
          seen.add(key);
          return true;
        })
        .map((item) => ({ id: String(item.id), name: item.nome.trim() }))
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    } catch {
      return [];
    }
  };

  const [subdistritos, distritos] = await Promise.all([
    fetchList('subdistritos'),
    fetchList('distritos'),
  ]);

  const result: MunicipalitySubdivisions = { subdistritos, distritos };
  subdivisionsCache.set(code7, result);
  return result;
}

/**
 * Fetches official municipality names from IBGE Localidades API, keyed by 6-digit DATASUS code.
 * Also populates the 6-digit -> 7-digit lookup cache for the state.
 */
export async function fetchMunicipalityNames(
  codigoUf: string,
): Promise<Record<string, string>> {
  const cached = municipalityNamesCache.get(codigoUf);
  if (cached) return cached;

  try {
    const response = await fetch(
      `https://servicodados.ibge.gov.br/api/v1/localidades/estados/${codigoUf}/municipios`,
    );
    if (!response.ok) return {};
    const list = (await response.json()) as Array<{ id: number; nome: string }>;
    const map: Record<string, string> = {};
    const code7Map: Record<string, string> = {};
    for (const item of list) {
      const full = String(item.id);
      const code6 = full.slice(0, 6);
      map[code6] = item.nome;
      code7Map[code6] = full;
    }
    municipalityNamesCache.set(codigoUf, map);
    municipalityCode7Cache.set(codigoUf, code7Map);
    return map;
  } catch {
    return {};
  }
}

export async function resolveMunicipalityCode7(
  ufCode: string,
  code6: string,
): Promise<string | null> {
  if (!municipalityCode7Cache.has(ufCode)) {
    await fetchMunicipalityNames(ufCode);
  }
  return municipalityCode7Cache.get(ufCode)?.[code6] || null;
}

export async function fetchAllMunicipalityDirectory(): Promise<
  Array<{ code6: string; ufCode: string; name: string }>
> {
  if (allMunicipalitiesCache.loaded) return allMunicipalitiesCache.items;
  try {
    const response = await fetch(
      'https://servicodados.ibge.gov.br/api/v1/localidades/municipios',
    );
    if (!response.ok) return [];
    const list = (await response.json()) as Array<{ id: number; nome: string }>;
    const items = list.map((item) => {
      const full = String(item.id);
      const ufCode = full.slice(0, 2);
      if (!municipalityCode7Cache.has(ufCode)) municipalityCode7Cache.set(ufCode, {});
      municipalityCode7Cache.get(ufCode)![full.slice(0, 6)] = full;
      return {
        code6: full.slice(0, 6),
        ufCode,
        name: item.nome,
      };
    });
    allMunicipalitiesCache.loaded = true;
    allMunicipalitiesCache.items = items;
    return items;
  } catch {
    return [];
  }
}
