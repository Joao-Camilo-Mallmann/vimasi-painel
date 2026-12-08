// Seed de categorias e produtos no Supabase a partir dos CSVs em scripts/data/.
// Uso:
//   node scripts/seed_supabase.mjs                  # Faz upsert via Supabase API (requer SUPABASE_SERVICE_ROLE_KEY)
//   node scripts/seed_supabase.mjs --emit-sql <dir> # Gera arquivos .sql em lotes para execução manual
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { carregarCatalogoLocal, gerarSqlBatches } from "./lib/catalogo_seed.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const dataDir = path.join(root, "scripts", "data");

function loadDotEnv(envPath) {
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf-8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, "");
    if (!process.env[key]) process.env[key] = val;
  }
}

const args = process.argv.slice(2);
const emitIdx = args.indexOf("--emit-sql");
const emitDir = emitIdx !== -1 ? args[emitIdx + 1] : null;

const catalogo = carregarCatalogoLocal(dataDir);
console.log(
  `Catálogo local: ${catalogo.categorias.length} categorias, ${catalogo.produtos.length} produtos ` +
    `(sobrepostos: ${catalogo.stats.sobrepostos}, ocultos: ${catalogo.stats.ocultos}, repetidos: ${catalogo.stats.repetidos})`
);

if (emitDir) {
  fs.mkdirSync(emitDir, { recursive: true });
  const { sqlCategorias, sqlProdutosBatches } = gerarSqlBatches(catalogo, 1900);
  const catFile = path.join(emitDir, "01_categorias.sql");
  fs.writeFileSync(catFile, sqlCategorias);
  console.log(`Gravado: ${catFile} (${Buffer.byteLength(sqlCategorias)} bytes)`);

  sqlProdutosBatches.forEach((sql, idx) => {
    const file = path.join(emitDir, `02_produtos_batch_${idx + 1}.sql`);
    fs.writeFileSync(file, sql);
    console.log(`Gravado: ${file} (${Buffer.byteLength(sql)} bytes)`);
  });
  process.exit(0);
}

loadDotEnv(path.join(root, ".env"));
const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceKey) {
  console.error(
    "Erro: defina VITE_SUPABASE_URL (ou SUPABASE_URL) e SUPABASE_SERVICE_ROLE_KEY no ambiente ou no .env.\n" +
      "Dica: use `node scripts/seed_supabase.mjs --emit-sql ./tmp-sql` para gerar apenas os arquivos SQL."
  );
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { data: catRows, error: catErr } = await supabase
  .from("categorias")
  .upsert(catalogo.categorias, { onConflict: "slug" })
  .select("id, nome");

if (catErr) {
  console.error("Erro ao upsert categorias:", catErr);
  process.exit(1);
}

const catIdByNome = new Map(catRows.map((c) => [c.nome, c.id]));
const rows = catalogo.produtos.map((p) => {
  const categoria_id = catIdByNome.get(p.tipo);
  if (!categoria_id) {
    throw new Error(`Categoria não encontrada para Tipo "${p.tipo}" (código ${p.codigo})`);
  }
  return {
    categoria_id,
    codigo: p.codigo,
    busca: p.busca,
    referencia: p.referencia,
    perfil: p.perfil,
    modelo: p.modelo,
    material: p.material,
    linha: p.linha,
    aplicacoes: p.aplicacoes,
    interno: p.interno,
    externo: p.externo,
    altura: p.altura,
    altura_base: p.alturaBase,
    secao: p.secao,
    ficha: p.ficha,
    extras: p.extras,
    descricao: p.descricao,
    unidade_nominal: p.unidadeNominal,
    origem: p.origem,
    fonte: p.fonte,
    catalogo: p.catalogo,
    pagina: p.pagina,
  };
});

const CHUNK_SIZE = 500;
for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
  const chunk = rows.slice(i, i + CHUNK_SIZE);
  const { error } = await supabase
    .from("produtos")
    .upsert(chunk, { onConflict: "busca,categoria_id,modelo,material" });
  if (error) {
    console.error(`Erro no lote ${i}..${i + chunk.length}:`, error);
    process.exit(1);
  }
  console.log(`Upsert produtos: ${Math.min(i + CHUNK_SIZE, rows.length)} / ${rows.length}`);
}

console.log("Seed concluído com sucesso!");
