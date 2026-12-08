import fs from "node:fs";
import path from "node:path";
import Papa from "papaparse";
import { PERFIL_ORING } from "../../src/config/taxonomia.js";
import { secao as calcSecao } from "../../src/utils/units.js";

const slugify = (texto) =>
  String(texto)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const TIPOS_CONFIG = [
  { nome: "Gaxeta", badge: { bg: "#e4c7aa", text: "#050505", border: "#d4af37" }, desenhoChave: "Gaxeta" },
  { nome: "Raspador", badge: { bg: "#64748b", text: "#ffffff", border: "#475569" }, desenhoChave: "Raspador" },
  { nome: "Raspador metálico", badge: { bg: "#a1a1aa", text: "#050505", border: "#71717a" }, desenhoChave: "Raspador metálico" },
  {
    nome: "Retentor",
    badge: { bg: "#f472b6", text: "#050505", border: "#ec4899" },
    desenhoChave: "Retentor",
    dicasMedida: { interno: "Diâmetro do eixo", externo: "Diâmetro do alojamento" },
  },
  { nome: "Conjunto", badge: { bg: "#a3e635", text: "#050505", border: "#84cc16" }, desenhoChave: "Conjunto" },
  { nome: "Buffer seal", badge: { bg: "#fb923c", text: "#050505", border: "#f97316" }, desenhoChave: "Buffer seal" },
  {
    nome: "Anel",
    badge: { bg: "#fbbf24", text: "#050505", border: "#f59e0b" },
    desenhoChave: "Anel",
    dicasMedida: { secao: "Espessura do cordão", altura: "Igual à espessura do cordão" },
  },
  {
    nome: "Arruela",
    badge: { bg: "#2dd4bf", text: "#050505", border: "#14b8a6" },
    desenhoChave: "Arruela",
    dicasMedida: { altura: "Espessura da arruela" },
  },
  { nome: "V-Ring", badge: { bg: "#22d3ee", text: "#050505", border: "#06b6d4" }, desenhoChave: "V-Ring" },
  { nome: "Fita guia", badge: { bg: "#ffffff", text: "#050505", border: "#e5e5e5" }, desenhoChave: "Gaxeta" },
  { nome: "Reparo pneumático", badge: { bg: "#3b82f6", text: "#ffffff", border: "#2563eb" }, desenhoChave: "Gaxeta" },
  { nome: "Ferramenta", badge: { bg: "#404040", text: "#ffffff", border: "#525252" }, desenhoChave: "Gaxeta" },
  { nome: "Outros", badge: { bg: "#555555", text: "#ffffff", border: "#555555" }, desenhoChave: "Gaxeta" },
];

export const CATEGORIAS_SEED = TIPOS_CONFIG.map((t, index) => ({
  slug: slugify(t.nome),
  nome: t.nome,
  ordem: index + 1,
  badge_bg: t.badge.bg,
  badge_text: t.badge.text,
  badge_border: t.badge.border,
  desenho_chave: t.desenhoChave,
  dicas_medida: t.dicasMedida || {},
}));

const DIM_PADRAO = { Interno: "interno", Externo: "externo", Altura: "altura", AlturaBase: "alturaBase" };

export const LEGACY_MAP = {
  "arruela-ov.csv": { tipo: "Arruela", modelo: "OV", material: "PU", aplicacoes: [] },
  "arruela-std.csv": { tipo: "Arruela", modelo: "STD", material: "PU", aplicacoes: [] },
  "buffer-seal-od.csv": { tipo: "Buffer seal", modelo: "OD", material: "", aplicacoes: ["haste"] },
  "buffer-seal-oe.csv": { tipo: "Buffer seal", modelo: "OE", material: "", aplicacoes: ["haste"] },
  "conjunto-capped-t.csv": { tipo: "Conjunto", modelo: "Capped T", material: "", aplicacoes: ["embolo"] },
  "conjunto-753.csv": { tipo: "Conjunto", modelo: "753", material: "", aplicacoes: ["embolo"] },
  "conjunto-bp.csv": { tipo: "Conjunto", modelo: "BP", material: "", aplicacoes: ["embolo"] },
  "conjunto-uhmw.csv": { tipo: "Conjunto", modelo: "UHMW", material: "UHMW", aplicacoes: ["embolo"] },
  "conjunto-zo.csv": { tipo: "Conjunto", modelo: "ZO", material: "", aplicacoes: ["embolo"] },
  "conjunto-zw.csv": { tipo: "Conjunto", modelo: "ZW", material: "", aplicacoes: ["embolo"] },
  "conjunto-dual-ring.csv": { tipo: "Conjunto", modelo: "Dual Ring", material: "", aplicacoes: ["embolo"] },
  "fita-guia-ptfe.csv": {
    tipo: "Fita guia",
    modelo: "PTFE",
    material: "PTFE",
    aplicacoes: [],
    colunas: { Largura: "Largura", Espessura: "Espessura", Comprimento: "Comprimento" },
  },
  "gaxeta-diversas.csv": { tipo: "Gaxeta", modelo: "Diversas", material: "", aplicacoes: [] },
  "gaxeta-chevron.csv": {
    tipo: "Gaxeta",
    modelo: "Chevron",
    material: "",
    aplicacoes: [],
    colunas: { ...DIM_PADRAO, V: "Lábios (V)" },
  },
  "gaxeta-gsk.csv": { tipo: "Gaxeta", modelo: "GSK", material: "GSK", aplicacoes: [] },
  "o-ring-pu.csv": {
    tipo: "Anel",
    modelo: PERFIL_ORING,
    material: "PU",
    aplicacoes: [],
    colunas: { Diametro: "interno", Espessura: "secao" },
  },
  "raspador-azul.csv": { tipo: "Raspador", modelo: "Azul", material: "", aplicacoes: ["haste"] },
  "raspador-metalico.csv": { tipo: "Raspador metálico", modelo: "Metálico", material: "", aplicacoes: ["haste"] },
  "v-ring-guarda-po.csv": { tipo: "V-Ring", modelo: "Guarda-pó", material: "", aplicacoes: ["haste"] },
};

export const getColunasLegado = (cfg) => cfg.colunas || DIM_PADRAO;

const CAMPOS_DIM = ["interno", "externo", "altura", "alturaBase", "secao"];
const collator = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });

const parseCsv = (raw) =>
  Papa.parse(raw, {
    header: true,
    dynamicTyping: false,
    delimiter: ";",
    comments: "#",
    skipEmptyLines: true,
  }).data;

const round6 = (v) => (v === null || v === undefined ? null : Math.round(v * 1e6) / 1e6);

const num = (v) => {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? round6(n) : null;
};

const chaveCodigo = (c) => String(c ?? "").trim().toUpperCase();

const rotuloModelo = (modelo, linha) =>
  modelo && linha === "Pneumática" ? `${modelo} · Pneumática` : modelo || "—";

function desambiguarPerfis(produtos) {
  const tipos = new Map();
  for (const p of produtos) {
    if (!tipos.has(p.modelo)) tipos.set(p.modelo, new Set());
    tipos.get(p.modelo).add(p.tipo);
  }
  for (const p of produtos) {
    if (p.tipo === "Retentor" && p.modelo !== "—" && tipos.get(p.modelo).size > 1) {
      p.modelo = `${p.modelo} · Retentor`;
    }
  }
}

function semRepetidos(produtos) {
  const vistos = new Set();
  return produtos.filter((p) => {
    const chave = [
      p.origem,
      p.busca,
      p.tipo,
      p.perfil,
      p.material,
      p.aplicacoes.join(","),
      p.interno,
      p.externo,
      p.altura,
      p.alturaBase,
    ].join("|");
    if (vistos.has(chave)) return false;
    vistos.add(chave);
    return true;
  });
}

function finalizar(p) {
  if (p.secao === null || p.secao === undefined) {
    p.secao = round6(calcSecao(p.interno, p.externo));
  } else {
    p.secao = round6(p.secao);
  }
  if (p.externo === null && p.interno !== null && p.secao !== null && p.perfil === PERFIL_ORING) {
    p.externo = Math.round((p.interno + 2 * p.secao) * 1e4) / 1e4;
    p.altura = p.secao;
  }
  p.interno = round6(p.interno);
  p.externo = round6(p.externo);
  p.altura = round6(p.altura);
  p.alturaBase = round6(p.alturaBase);
  p.busca = chaveCodigo(p.codigo);
  return p;
}

function produtoApc(row) {
  const ficha =
    row.TempMin !== "" || row.PressaoPsi !== ""
      ? {
          pressao: num(row.PressaoPsi),
          tempMin: num(row.TempMin),
          tempMax: num(row.TempMax),
          velocidade: num(row.VelocidadeMs),
        }
      : null;
  const extras = (row.Extras || "")
    .split("|")
    .filter(Boolean)
    .map((kv) => {
      const [label, value] = kv.split("=");
      return { label, value };
    });
  return finalizar({
    origem: "apc",
    codigo: String(row.Codigo).trim(),
    referencia: row.Referencia || "",
    tipo: row.Tipo || "Outros",
    modelo: rotuloModelo(row.Modelo, row.Linha),
    perfil: row.Modelo || "",
    material: row.Material || "—",
    aplicacoes: row.Aplicacao ? row.Aplicacao.split(",") : [],
    linha: row.Linha || "",
    interno: num(row.Interno),
    externo: num(row.Externo),
    altura: num(row.Altura),
    alturaBase: null,
    secao: null,
    extras,
    ficha,
    descricao: row.Descricao || "",
    unidadeNominal: row.UnidadeNominal || "mm",
    fonte: row.Fonte || "apc",
    catalogo: row.Catalogo || "",
    pagina: row.Pagina || "",
    naLista: row.NaLista === "S",
  });
}

function produtoLegado(row, arquivo, cfg) {
  const colunas = getColunasLegado(cfg);
  const p = {
    origem: arquivo,
    codigo: String(row.Codigo).trim(),
    referencia: "",
    tipo: cfg.tipo,
    modelo: cfg.modelo,
    perfil: cfg.modelo,
    material: /PM$/i.test(String(row.Codigo).trim()) ? "Polymax" : cfg.material || "—",
    aplicacoes: cfg.aplicacoes,
    linha: "",
    interno: null,
    externo: null,
    altura: null,
    alturaBase: null,
    secao: null,
    extras: [],
    ficha: null,
    descricao: "",
    unidadeNominal: "mm",
    fonte: "legado",
    catalogo: "",
    pagina: "",
  };
  for (const [col, destino] of Object.entries(colunas)) {
    const v = row[col];
    if (v === undefined || v === null || v === "") continue;
    if (CAMPOS_DIM.includes(destino)) p[destino] = num(v);
    else p.extras.push({ label: destino, value: String(v).replace(".", ",") });
  }
  return finalizar(p);
}

/**
 * Carrega e normaliza todas as categorias e produtos a partir dos CSVs em `dataDir`.
 */
export function carregarCatalogoLocal(dataDir) {
  const apcPath = path.join(dataDir, "catalogo_apc.csv");
  const apcRaw = fs.existsSync(apcPath) ? fs.readFileSync(apcPath, "utf-8") : "";
  const apcTodos = apcRaw ? parseCsv(apcRaw).filter((r) => r.Codigo).map(produtoApc) : [];
  const codigosApc = new Set(apcTodos.map((p) => chaveCodigo(p.codigo)));
  const codigosNaLista = new Set(apcTodos.filter((p) => p.naLista).map((p) => chaveCodigo(p.codigo)));
  const apc = apcTodos.filter((p) => codigosNaLista.has(chaveCodigo(p.codigo)));
  const ocultos = apcTodos.length - apc.length;

  let sobrepostos = 0;
  const legado = [];
  const arquivos = fs
    .readdirSync(dataDir)
    .filter((n) => n.endsWith(".csv") && n !== "catalogo_apc.csv")
    .sort();

  for (const arquivo of arquivos) {
    const cfg = LEGACY_MAP[arquivo];
    if (!cfg) {
      console.warn(`CSV sem mapeamento em LEGACY_MAP: ${arquivo}`);
      continue;
    }
    const raw = fs.readFileSync(path.join(dataDir, arquivo), "utf-8");
    for (const row of parseCsv(raw)) {
      if (!row.Codigo) continue;
      if (codigosApc.has(chaveCodigo(row.Codigo))) {
        sobrepostos += 1;
        continue;
      }
      legado.push(produtoLegado(row, arquivo, cfg));
    }
  }

  const unicos = semRepetidos([...apc, ...legado]);
  const repetidos = apc.length + legado.length - unicos.length;
  desambiguarPerfis(unicos);

  const produtos = unicos
    .sort((a, b) => collator.compare(a.codigo, b.codigo))
    .map((p, i) => ({ ...p, id: i }));

  return {
    categorias: CATEGORIAS_SEED,
    produtos,
    stats: { sobrepostos, ocultos, repetidos },
  };
}

const sqlText = (v) => `'${String(v ?? "").replace(/'/g, "''")}'`;
const sqlNum = (v) => (v === null || v === undefined || !Number.isFinite(v) ? "null::numeric" : `${v}::numeric`);
const sqlTextArray = (arr) =>
  !arr || arr.length === 0 ? "ARRAY[]::text[]" : `ARRAY[${arr.map(sqlText).join(",")}]::text[]`;
const sqlJsonb = (obj) => (obj === null || obj === undefined ? "null::jsonb" : `${sqlText(JSON.stringify(obj))}::jsonb`);

/**
 * Gera lotes SQL idempotentes (upsert) para categorias e produtos.
 */
export function gerarSqlBatches({ categorias, produtos }, batchSize = 1900) {
  const catValues = categorias
    .map(
      (c) =>
        `(${sqlText(c.slug)}, ${sqlText(c.nome)}, ${c.ordem}, ${sqlText(c.badge_bg)}, ${sqlText(c.badge_text)}, ${sqlText(c.badge_border)}, ${sqlText(c.desenho_chave)}, ${sqlJsonb(c.dicas_medida)})`
    )
    .join(",\n");

  const sqlCategorias = `insert into public.categorias (slug, nome, ordem, badge_bg, badge_text, badge_border, desenho_chave, dicas_medida)
values
${catValues}
on conflict (slug) do update set
  nome = excluded.nome,
  ordem = excluded.ordem,
  badge_bg = excluded.badge_bg,
  badge_text = excluded.badge_text,
  badge_border = excluded.badge_border,
  desenho_chave = excluded.desenho_chave,
  dicas_medida = excluded.dicas_medida;`;

  const sqlProdutosBatches = [];
  for (let i = 0; i < produtos.length; i += batchSize) {
    const chunk = produtos.slice(i, i + batchSize);
    const values = chunk
      .map(
        (p) =>
          `(${sqlText(p.tipo)}, ${sqlText(p.codigo)}, ${sqlText(p.busca)}, ${sqlText(p.referencia)}, ${sqlText(p.perfil)}, ${sqlText(p.modelo)}, ${sqlText(p.material)}, ${sqlText(p.linha)}, ${sqlTextArray(p.aplicacoes)}, ${sqlNum(p.interno)}, ${sqlNum(p.externo)}, ${sqlNum(p.altura)}, ${sqlNum(p.alturaBase)}, ${sqlNum(p.secao)}, ${sqlJsonb(p.ficha)}, ${sqlJsonb(p.extras)}, ${sqlText(p.descricao)}, ${sqlText(p.unidadeNominal)}, ${sqlText(p.origem)}, ${sqlText(p.fonte)}, ${sqlText(p.catalogo)}, ${sqlText(p.pagina)})`
      )
      .join(",\n");

    const sql = `insert into public.produtos (
  categoria_id, codigo, busca, referencia, perfil, modelo, material, linha, aplicacoes,
  interno, externo, altura, altura_base, secao, ficha, extras, descricao,
  unidade_nominal, origem, fonte, catalogo, pagina
)
select
  c.id, v.codigo, v.busca, v.referencia, v.perfil, v.modelo, v.material, v.linha, v.aplicacoes,
  v.interno, v.externo, v.altura, v.altura_base, v.secao, v.ficha, v.extras, v.descricao,
  v.unidade_nominal, v.origem, v.fonte, v.catalogo, v.pagina
from (
  values
${values}
) as v(
  tipo, codigo, busca, referencia, perfil, modelo, material, linha, aplicacoes,
  interno, externo, altura, altura_base, secao, ficha, extras, descricao,
  unidade_nominal, origem, fonte, catalogo, pagina
)
join public.categorias c on c.nome = v.tipo
on conflict (busca, categoria_id, modelo, material) do update set
  codigo = excluded.codigo,
  referencia = excluded.referencia,
  perfil = excluded.perfil,
  linha = excluded.linha,
  aplicacoes = excluded.aplicacoes,
  interno = excluded.interno,
  externo = excluded.externo,
  altura = excluded.altura,
  altura_base = excluded.altura_base,
  secao = excluded.secao,
  ficha = excluded.ficha,
  extras = excluded.extras,
  descricao = excluded.descricao,
  unidade_nominal = excluded.unidade_nominal,
  origem = excluded.origem,
  fonte = excluded.fonte,
  catalogo = excluded.catalogo,
  pagina = excluded.pagina;`;

    sqlProdutosBatches.push(sql);
  }

  return { sqlCategorias, sqlProdutosBatches };
}
