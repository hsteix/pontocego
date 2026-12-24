import { useMemo, useState } from 'react';
import { Info, Search, X } from 'lucide-react';
import {
  MunicipalityBairrosGeo,
  MunicipalitySubdivisions,
  SubdivisionKind,
} from '../lib/ibge';

interface MunicipalitySubdivisionsPanelProps {
  municipalityName: string;
  ufSigla: string;
  code6: string;
  bairrosGeo: MunicipalityBairrosGeo | null;
  selectedBairroCode: string | null;
  onSelectBairro?: (code: string, name: string) => void;
  subdivisions: MunicipalitySubdivisions | null;
  loading: boolean;
}

const KIND_LABELS: Record<SubdivisionKind, { plural: string; singular: string }> = {
  b: { plural: 'bairros oficiais', singular: 'bairro' },
  d: { plural: 'distritos oficiais', singular: 'distrito' },
  s: { plural: 'subdistritos / regiões', singular: 'subdistrito' },
};

export function MunicipalitySubdivisionsPanel({
  municipalityName,
  ufSigla,
  code6,
  bairrosGeo,
  selectedBairroCode,
  onSelectBairro,
  subdivisions,
  loading,
}: MunicipalitySubdivisionsPanelProps) {
  const [query, setQuery] = useState('');

  const norm = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();

  const q = norm(query);

  const bairroItems = useMemo(() => {
    if (!bairrosGeo) return [];
    return bairrosGeo.geojson.features
      .map((f) => ({
        code: String(f.properties?.codarea ?? ''),
        name: String(f.properties?.name ?? f.properties?.codarea ?? ''),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [bairrosGeo]);

  const filteredBairros = useMemo(
    () => bairroItems.filter((item) => !q || norm(item.name).includes(q)),
    [bairroItems, q],
  );

  const subdistritos = useMemo(
    () =>
      (subdivisions?.subdistritos || []).filter(
        (item) => !q || norm(item.name).includes(q),
      ),
    [subdivisions, q],
  );

  const distritos = useMemo(
    () =>
      (subdivisions?.distritos || []).filter(
        (item) => !q || norm(item.name).includes(q),
      ),
    [subdivisions, q],
  );

  const hasGeoPolygons = bairroItems.length > 0;
  const totalItems = hasGeoPolygons
    ? bairroItems.length
    : (subdivisions?.subdistritos.length || 0) + (subdivisions?.distritos.length || 0);

  const kindInfo = bairrosGeo ? KIND_LABELS[bairrosGeo.kind] : null;

  return (
    <div className="mt-3 bg-[#fafafa] border border-[#e5e5e5] rounded-md p-4">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
        <div>
          <h3 className="font-display text-sm font-semibold text-neutral-900">
            {hasGeoPolygons && bairrosGeo?.kind === 'b'
              ? `Bairros de ${municipalityName} (${ufSigla})`
              : hasGeoPolygons && bairrosGeo?.kind === 'd'
                ? `Distritos de ${municipalityName} (${ufSigla})`
                : hasGeoPolygons && bairrosGeo?.kind === 's'
                  ? `Subdistritos / Regiões de ${municipalityName} (${ufSigla})`
                  : `Subdivisões oficiais (IBGE) — ${municipalityName} (${ufSigla})`}
          </h3>
          <p className="text-[11px] text-neutral-500 mt-0.5">
            IBGE <span className="font-mono-num">{code6}</span>
            {hasGeoPolygons && kindInfo ? (
              <>
                {' · '}
                {bairroItems.length} {kindInfo.plural} no mapa (Censo 2022)
              </>
            ) : (
              subdivisions && (
                <>
                  {' · '}
                  {subdivisions.subdistritos.length > 0 &&
                    `${subdivisions.subdistritos.length} subdistritos / regiões`}
                  {subdivisions.subdistritos.length > 0 &&
                    subdivisions.distritos.length > 0 &&
                    ' · '}
                  {subdivisions.distritos.length > 0 &&
                    `${subdivisions.distritos.length} distritos`}
                </>
              )
            )}
          </p>
        </div>

        {totalItems > 8 && (
          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                hasGeoPolygons && bairrosGeo?.kind === 'b'
                  ? 'Buscar bairro...'
                  : 'Filtrar bairro/distrito...'
              }
              className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-[#dcdcdc] rounded text-neutral-800 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-[#6b1024]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 cursor-pointer"
                aria-label="Limpar filtro"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        )}
      </div>

      <div className="flex items-start gap-2 mb-3.5 px-3 py-2 bg-white border border-[#e5e5e5] rounded text-[11px] text-neutral-600 leading-relaxed">
        <Info className="w-3.5 h-3.5 text-[#6b1024] shrink-0 mt-0.5" />
        <span>
          {hasGeoPolygons ? (
            <>
              Os limites de <strong>{kindInfo?.plural}</strong> são oficiais do{' '}
              <strong>IBGE Censo 2022</strong>. Clique em qualquer região no mapa ou na lista
              abaixo para dar zoom. Os dados de mortalidade do <strong>SIM/DATASUS</strong> são
              publicados apenas até o nível municipal (por isso o total exibido no painel lateral é
              do município inteiro, sem inventar números por bairro).
            </>
          ) : (
            <>
              Este município não possui malha oficial de bairros delimitada na base do{' '}
              <strong>IBGE Censo 2022</strong>. Exibimos o contorno municipal oficial e as
              subdivisões retornadas pela API de Localidades do IBGE.
            </>
          )}
        </span>
      </div>

      {loading ? (
        <div className="py-6 text-center text-xs text-neutral-500">
          Carregando subdivisões oficiais do IBGE...
        </div>
      ) : hasGeoPolygons ? (
        filteredBairros.length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5 max-h-[240px] overflow-y-auto pr-0.5">
            {filteredBairros.map((item) => {
              const isSelected = selectedBairroCode === item.code;
              return (
                <button
                  key={item.code}
                  type="button"
                  onClick={() => onSelectBairro?.(item.code, item.name)}
                  className={`px-2.5 py-1.5 text-[11.5px] rounded truncate text-left border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#6b1024] text-white border-[#6b1024] font-medium'
                      : 'bg-white text-neutral-800 border-[#e8e8e8] hover:border-[#b84a62] hover:bg-[#faf4f5]'
                  }`}
                  title={item.name}
                >
                  {item.name}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="py-4 text-center text-xs text-neutral-500">
            Nenhuma região encontrada para &ldquo;{query}&rdquo;.
          </p>
        )
      ) : totalItems === 0 ? (
        <div className="py-5 text-center text-xs text-neutral-500 bg-white border border-dashed border-[#dedede] rounded">
          Nenhuma subdivisão interna (bairro, subdistrito ou distrito) retornada pelo IBGE para este
          município.
        </div>
      ) : (
        <div className="space-y-3">
          {subdistritos.length > 0 && (
            <div>
              <div className="text-[11px] font-semibold text-neutral-700 mb-1.5">
                Subdistritos / Regiões Administrativas ({subdistritos.length})
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5 max-h-[210px] overflow-y-auto pr-0.5">
                {subdistritos.map((s) => (
                  <div
                    key={s.id}
                    className="px-2.5 py-1.5 text-[11.5px] text-neutral-800 bg-white border border-[#e8e8e8] rounded truncate"
                    title={s.name}
                  >
                    {s.name}
                  </div>
                ))}
              </div>
            </div>
          )}

          {distritos.length > 0 && (
            <div>
              <div className="text-[11px] font-semibold text-neutral-700 mb-1.5">
                Distritos Oficiais ({distritos.length})
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5 max-h-[210px] overflow-y-auto pr-0.5">
                {distritos.map((d) => (
                  <div
                    key={d.id}
                    className="px-2.5 py-1.5 text-[11.5px] text-neutral-800 bg-white border border-[#e8e8e8] rounded truncate"
                    title={d.name}
                  >
                    {d.name}
                  </div>
                ))}
              </div>
            </div>
          )}

          {q && subdistritos.length === 0 && distritos.length === 0 && (
            <p className="py-4 text-center text-xs text-neutral-500">
              Nenhuma subdivisão encontrada para &ldquo;{query}&rdquo;.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
