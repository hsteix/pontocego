import fs from 'node:fs/promises';
import path from 'node:path';

const RAW_DIR = path.resolve('data-raw/determinantes');
const BRASIL_JSON = path.resolve('public/data/brasil.json');
const OUT_FILE = path.resolve('public/data/determinantes_uf.json');

async function readCsvIfExists(filename) {
  const fullPath = path.join(RAW_DIR, filename);
  try {
    const raw = await fs.readFile(fullPath, 'utf8');
    const lines = raw.trim().split(/\r?\n/);
    if (lines.length < 2) return [];
    const sep = lines[0].includes(';') ? ';' : ',';
    const headers = lines[0].split(sep).map((h) => h.trim().replace(/^"|"$/g, ''));
    return lines.slice(1).map((line) => {
      const cols = line.split(sep).map((c) => c.trim().replace(/^"|"$/g, ''));
      const row = {};
      headers.forEach((h, i) => {
        row[h] = cols[i] ?? '';
      });
      return row;
    });
  } catch {
    return null;
  }
}

function toNum(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function ensureUfSlot(ufMap, ano, ufCode) {
  if (!ufMap[ano]) ufMap[ano] = {};
  if (!ufMap[ano][ufCode]) ufMap[ano][ufCode] = {};
  return ufMap[ano][ufCode];
}

async function main() {
  const brasilRaw = JSON.parse(await fs.readFile(BRASIL_JSON, 'utf8'));
  const brasilData = brasilRaw.brasilData || {};

  const uf = {};
  const nacional = {};

  // 1. PIB por UF (2002–2023)
  const pibRows = await readCsvIfExists('pib_uf.csv');
  if (pibRows) {
    for (const r of pibRows) {
      const ano = String(r.ano).trim();
      const ufCode = String(r.uf_code).padStart(2, '0');
      const pibTotal = toNum(r.pib_total);
      if (!ano || pibTotal === null) continue;

      const slot = ensureUfSlot(uf, ano, ufCode);
      slot.pibTotal = pibTotal;

      const pop = brasilData[ano]?.[ufCode]?.population;
      if (pop && pop > 0) {
        slot.pibPerCapita = Number((pibTotal / pop).toFixed(2));
      }
    }
    console.log(`PIB carregado: ${pibRows.length} registos.`);
  }

  // 2. Proxy de Álcool SIM/DATASUS F10 + K70 (1996–2025)
  const alcRows = await readCsvIfExists('alcool_sim_uf.csv');
  if (alcRows) {
    for (const r of alcRows) {
      const ano = String(r.ano).trim();
      const ufCode = String(r.uf_code).padStart(2, '0');
      const obitos = toNum(r.alcool_sim_obitos);
      if (!ano || obitos === null) continue;

      const slot = ensureUfSlot(uf, ano, ufCode);
      slot.alcoolSimObitos = obitos;

      const pop = brasilData[ano]?.[ufCode]?.population;
      if (pop && pop > 0) {
        slot.alcoolSimTaxa = Number(((obitos / pop) * 100000).toFixed(2));
      }
    }
    console.log(`Álcool SIM (F10+K70) carregado: ${alcRows.length} registos.`);
  }

  // 3. Bases complementares opcionais (entram automaticamente quando existirem na pasta)
  const optionalUfFiles = [
    { file: 'gini_uf.csv', col: 'gini', key: 'gini', decimals: 3 },
    { file: 'vigitel_alcool_uf.csv', col: 'alcool_vigitel_pct', key: 'alcoolVigitelPct', decimals: 1 },
    { file: 'pns_alcool_uf.csv', col: 'alcool_pns_pct', key: 'alcoolPnsPct', decimals: 1 },
    { file: 'religiao_uf.csv', col: 'sem_religiao_pct', key: 'semReligiaoPct', decimals: 1 },
  ];

  for (const cfg of optionalUfFiles) {
    const rows = await readCsvIfExists(cfg.file);
    if (!rows) continue;
    for (const r of rows) {
      const ano = String(r.ano).trim();
      const ufCode = String(r.uf_code).padStart(2, '0');
      const val = toNum(r[cfg.col]);
      if (!ano || val === null) continue;
      const slot = ensureUfSlot(uf, ano, ufCode);
      slot[cfg.key] = Number(val.toFixed(cfg.decimals));
    }
    console.log(`${cfg.file} carregado: ${rows.length} registos.`);
  }

  const omsRows = await readCsvIfExists('oms_alcool_br.csv');
  if (omsRows) {
    for (const r of omsRows) {
      const ano = String(r.ano).trim();
      const litros = toNum(r.alcool_oms_litros);
      if (!ano || litros === null) continue;
      if (!nacional[ano]) nacional[ano] = {};
      nacional[ano].alcoolOmsLitros = Number(litros.toFixed(2));
    }
    console.log(`OMS (álcool per capita Brasil) carregado: ${omsRows.length} registos.`);
  }

  const payload = {
    meta: {
      updatedAt: new Date().toISOString().slice(0, 10),
      sources: {
        pibPerCapita: 'IBGE / Base dos Dados (PIB a preços correntes / população IBGE)',
        alcoolSimTaxa: 'SIM/DATASUS (CID-10 F10 + K70, taxa por 100 mil hab.)',
        gini: 'IBGE / PNAD Contínua (Índice de Gini por UF)',
        alcoolVigitelPct: 'Vigitel / MS (capitais como proxy da UF, % consumo abusivo)',
        alcoolPnsPct: 'PNS / IBGE (2013 e 2019, representativo da UF inteira)',
        alcoolOmsLitros: 'OMS / GHO (Brasil, litros de álcool puro per capita 15+)',
        semReligiaoPct: 'Censo IBGE (% sem religião por UF)',
      },
    },
    nacional,
    uf,
  };

  await fs.writeFile(OUT_FILE, JSON.stringify(payload), 'utf8');
  console.log(`Gerado com sucesso: ${OUT_FILE}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});