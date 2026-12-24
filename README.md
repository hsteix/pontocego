# Observatório Ponto Cego

Plataforma interativa de visualização e auditoria de dados públicos sobre mortalidade por lesões autoprovocadas no Brasil (**CID-10 X60–X84**, 1996–2025), com foco em transparência estatística e monitoramento de lacunas de preenchimento (**Índice de Ponto Cego**).

## Principais funcionalidades

- **Mapa Coroplético Interativo:** navegação Brasil → Estados (UFs) → Municípios (chave oficial IBGE de 6 dígitos), com taxas por 100 mil habitantes, valores absolutos, janelas móveis de 1, 3 e 5 anos e escalas linear ou por quantis.
- **Perfil Demográfico:** distribuição marginal por Sexo, Faixa Etária, Raça/Cor, Local de Ocorrência, Estado Civil e Escolaridade, com alternância entre registros totais e apenas preenchidos.
- **Sazonalidade e Padrão Diário:** barras mensais, heatmap ano × mês, distribuição por dia da semana e ranking de datas recorrentes (normalizado para anos bissextos).
- **Índice de Ponto Cego (IPC) e Comparador:** auditoria de campos nulos/ignorados e comparação lado a lado de até 3 localidades.
- **Exportação e Citação:** download de mapas/gráficos em PNG, exportação de CSV filtrado, link compartilhável com estado na URL e gerador de citação.

## Arquitetura e Stack

Aplicação **100% estática** (sem backend ou banco em tempo real), hospedada na Vercel:

- **Frontend:** React, TypeScript, Vite, Tailwind CSS, Recharts, Lucide Icons
- **Malhas geográficas:** API de Malhas do IBGE
- **Dados:** arquivos JSON pré-compilados em `public/data/` a partir do BigQuery (`basedosdados.br_ms_sim.microdados` + projeções/censos do IBGE)

### Estrutura de dados (`public/data/`)

- `public/data/brasil.json` — série histórica nacional e estadual (carregada na abertura).
- `public/data/uf/{codigo_uf}.json` — dados municipais por UF (carregados sob demanda).
- `public/data/sazonalidade_diaria.json` — padrão por dia da semana e datas recorrentes (`1996–2025` e `2016–2025`), carregado sob demanda na aba Sazonalidade.

## Como rodar localmente

```bash
npm install --legacy-peer-deps
npm run dev