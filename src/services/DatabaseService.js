import { APLICACOES, APLICACOES_GENERICAS, BADGE_FALLBACK } from "../config/taxonomia";
import { supabase } from "../utils/supabase";

const PAGE_SIZE = 1000;
const EPSILON_MM = 1e-6;
const IDB_NAME = "vimasi-painel-cache";
const IDB_STORE = "catalogo";
const IDB_KEY = "catalogo-v2";

// Ordem natural: "GT 25" antes de "GT 124"
const collator = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });

const toNum = (v) => (v === null || v === undefined ? null : Number(v));

const slugify = (texto) =>
  String(texto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const FALLBACK_APLICACOES = Object.entries(APLICACOES).map(([slug, nome], index) => ({
  id: index + 1,
  slug,
  nome,
  generica: APLICACOES_GENERICAS.includes(slug),
  ordem: index + 1,
}));

export function escapeLike(termo) {
  return String(termo ?? "").replace(/[\\%_]/g, "\\$&");
}

export function normalizarCategoriaRow(row) {
  return {
    id: row.id,
    slug: row.slug,
    nome: row.nome,
    ordem: row.ordem ?? 0,
    badge: {
      bg: row.badge_bg || BADGE_FALLBACK.bg,
      text: row.badge_text || BADGE_FALLBACK.text,
      border: row.badge_border || BADGE_FALLBACK.border,
    },
    desenhoChave: row.desenho_chave || "Gaxeta",
    dicasMedida: row.dicas_medida && typeof row.dicas_medida === "object" ? row.dicas_medida : {},
  };
}

export function mapearProdutoRow(row, categoriasById) {
  const categoria = categoriasById?.get(row.categoria_id);
  return {
    id: row.id,
    categoriaId: row.categoria_id,
    origem: row.origem || "manual",
    codigo: row.codigo,
    busca: row.busca || String(row.codigo ?? "").trim().toUpperCase(),
    referencia: row.referencia || "",
    tipo: categoria?.nome || "Outros",
    modelo: row.modelo || "—",
    perfil: row.perfil || "",
    material: row.material || "—",
    aplicacoes: Array.isArray(row.aplicacoes) ? row.aplicacoes : [],
    linha: row.linha || "",
    interno: toNum(row.interno),
    externo: toNum(row.externo),
    altura: toNum(row.altura),
    alturaBase: toNum(row.altura_base),
    secao: toNum(row.secao),
    extras: Array.isArray(row.extras) ? row.extras : [],
    ficha: row.ficha && typeof row.ficha === "object" ? row.ficha : null,
    descricao: row.descricao || "",
    unidadeNominal: row.unidade_nominal || "mm",
    fonte: row.fonte || "manual",
    catalogo: row.catalogo || "",
    pagina: row.pagina || "",
  };
}

export function descompactarProdutoTuple(t, categoriasById) {
  const categoria = categoriasById?.get(t[1]);
  const codigo = t[2];
  return {
    id: t[0],
    categoriaId: t[1],
    codigo,
    busca: String(codigo ?? "").trim().toUpperCase(),
    referencia: t[3] || "",
    tipo: categoria?.nome || "Outros",
    perfil: t[4] || "",
    modelo: t[5] || "—",
    material: t[6] || "—",
    linha: t[7] || "",
    aplicacoes: Array.isArray(t[8]) ? t[8] : [],
    interno: toNum(t[9]),
    externo: toNum(t[10]),
    altura: toNum(t[11]),
    alturaBase: toNum(t[12]),
    secao: toNum(t[13]),
    ficha: t[14] && typeof t[14] === "object" ? t[14] : null,
    extras: Array.isArray(t[15]) ? t[15] : [],
  };
}

export function ordenarProdutosNatural(lista) {
  return [...lista].sort((a, b) => collator.compare(a.codigo, b.codigo) || a.id - b.id);
}

export function filtrarProdutosEmMemoria(produtos, { codigo = "", tolerancia = 0, medidas = {} } = {}) {
  const tol = Number(tolerancia) || 0;
  const termo = String(codigo ?? "").trim().toUpperCase();
  const filtros = Object.entries(medidas).filter(
    ([, v]) => v !== null && v !== undefined && Number.isFinite(v)
  );

  if (!termo && filtros.length === 0) return produtos;

  return produtos.filter((p) => {
    if (termo && !p.busca.includes(termo)) return false;
    for (const [campo, alvo] of filtros) {
      const v = p[campo];
      if (v === null || v === undefined) return false;
      if (Math.abs(v - alvo) > tol + EPSILON_MM) return false;
    }
    return true;
  });
}

function abrirCacheIdb() {
  const idb = globalThis.indexedDB;
  if (!idb) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = idb.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function lerCacheIdb() {
  const db = await abrirCacheIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function gravarCacheIdb(payload) {
  const db = await abrirCacheIdb();
  if (!db) return;
  await new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(payload, IDB_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

async function limparCacheIdb() {
  const db = await abrirCacheIdb();
  if (!db) return;
  await new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).delete(IDB_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

class DatabaseService {
  constructor() {
    this.versao = null;
    this.categorias = [];
    this.categoriasById = new Map();
    this.categoriasByNome = new Map();
    this.aplicacoes = [];
    this.perfis = [];
    this.materiais = [];
    this.produtos = [];
    this._catalogoLoaded = false;
    this._catalogoPromise = null;
    this._revalidando = false;
  }

  _aplicarCatalogo({ versao, categorias, aplicacoes, perfis, materiais, produtos }) {
    this.versao = versao || null;
    this.categorias = categorias;
    this.categoriasById = new Map(categorias.map((c) => [c.id, c]));
    this.categoriasByNome = new Map(categorias.map((c) => [c.nome, c]));
    this.produtos = produtos;

    this.aplicacoes =
      Array.isArray(aplicacoes) && aplicacoes.length > 0 ? aplicacoes : FALLBACK_APLICACOES;

    const perfisDerivados =
      Array.isArray(perfis) && perfis.length > 0
        ? perfis
        : [...new Set(produtos.map((p) => p.perfil).filter(Boolean))];
    this.perfis = [...new Set(perfisDerivados)].sort((a, b) => collator.compare(a, b));

    const materiaisDerivados =
      Array.isArray(materiais) && materiais.length > 0
        ? materiais
        : [...new Set(produtos.map((p) => p.material).filter((m) => m && m !== "—"))];
    this.materiais = [...new Set(materiaisDerivados)].sort((a, b) => collator.compare(a, b));

    this._catalogoLoaded = true;
  }

  resetCache({ clearDisk = false } = {}) {
    this.versao = null;
    this.categorias = [];
    this.categoriasById = new Map();
    this.categoriasByNome = new Map();
    this.aplicacoes = [];
    this.perfis = [];
    this.materiais = [];
    this.produtos = [];
    this._catalogoLoaded = false;
    this._catalogoPromise = null;
    this._revalidando = false;
    if (clearDisk) {
      limparCacheIdb().catch(() => {});
    }
  }

  async _baixarCatalogoRemoto() {
    const { data, error } = await supabase.rpc("carregar_catalogo");
    if (error) throw error;

    const categorias = (data?.categorias || []).map(normalizarCategoriaRow);
    const categoriasById = new Map(categorias.map((c) => [c.id, c]));
    const produtosBrutos = (data?.produtos || []).map((t) => descompactarProdutoTuple(t, categoriasById));
    const produtos = ordenarProdutosNatural(produtosBrutos);
    const payload = {
      versao: data?.versao || null,
      categorias,
      aplicacoes: Array.isArray(data?.aplicacoes) ? data.aplicacoes : FALLBACK_APLICACOES,
      perfis: Array.isArray(data?.perfis) ? data.perfis : [],
      materiais: Array.isArray(data?.materiais) ? data.materiais : [],
      produtos,
    };

    this._aplicarCatalogo(payload);
    gravarCacheIdb(payload).catch(() => {});
    return payload;
  }

  async _revalidarEmBackground(onBackgroundUpdate) {
    if (this._revalidando) return;
    this._revalidando = true;
    try {
      const { data: versaoRemota, error } = await supabase.rpc("catalogo_versao");
      if (error || !versaoRemota || versaoRemota === this.versao) return;
      const payload = await this._baixarCatalogoRemoto();
      onBackgroundUpdate?.(payload);
    } catch {
      // Falha silenciosa em background; mantém cache local utilizável
    } finally {
      this._revalidando = false;
    }
  }

  async precarregar({ force = false, onBackgroundUpdate = null } = {}) {
    if (this._catalogoLoaded && !force) return this.categorias;
    if (this._catalogoPromise && !force) return this._catalogoPromise;

    this._catalogoPromise = (async () => {
      try {
        if (!force) {
          const cached = await lerCacheIdb();
          if (
            cached &&
            cached.versao &&
            Array.isArray(cached.categorias) &&
            Array.isArray(cached.produtos) &&
            cached.produtos.length > 0
          ) {
            this._aplicarCatalogo(cached);
            this._revalidarEmBackground(onBackgroundUpdate);
            return this.categorias;
          }
        }

        const payload = await this._baixarCatalogoRemoto();
        return payload.categorias;
      } finally {
        this._catalogoPromise = null;
      }
    })();

    return this._catalogoPromise;
  }

  async carregarCategorias(opts) {
    return this.precarregar(opts);
  }

  getCategorias() {
    return this.categorias;
  }

  getOrdemTipos() {
    return this.categorias.map((c) => c.nome);
  }

  getCategoriaByNome(nome) {
    return this.categoriasByNome.get(nome) ?? null;
  }

  getBadgeByTipo(nome) {
    return this.categoriasByNome.get(nome)?.badge || BADGE_FALLBACK;
  }

  getAplicacoes() {
    return this.aplicacoes.length > 0 ? this.aplicacoes : FALLBACK_APLICACOES;
  }

  getAplicacoesMap() {
    const lista = this.getAplicacoes();
    return Object.fromEntries(lista.map((a) => [a.slug, a.nome]));
  }

  getAplicacoesGenericas() {
    const lista = this.getAplicacoes();
    return lista.filter((a) => a.generica).map((a) => a.slug);
  }

  getPerfis() {
    return this.perfis;
  }

  getMateriais() {
    return this.materiais;
  }

  contarUsoCategoria(categoriaId) {
    return this.produtos.filter((p) => Number(p.categoriaId) === Number(categoriaId)).length;
  }

  contarUsoPerfil(nome) {
    const alvo = String(nome ?? "").trim();
    if (!alvo) return 0;
    return this.produtos.filter((p) => p.perfil === alvo).length;
  }

  contarUsoMaterial(nome) {
    const alvo = String(nome ?? "").trim();
    if (!alvo || alvo === "—") return 0;
    return this.produtos.filter((p) => p.material === alvo).length;
  }

  contarUsoAplicacao(slug) {
    if (!slug) return 0;
    return this.produtos.filter((p) => Array.isArray(p.aplicacoes) && p.aplicacoes.includes(slug)).length;
  }

  async carregarEstoque() {
    const map = {};
    let from = 0;

    while (true) {
      const { data, error } = await supabase
        .from("estoque")
        .select("codigo")
        .order("codigo", { ascending: true })
        .range(from, from + PAGE_SIZE - 1);

      if (error) throw error;
      if (!data || data.length === 0) break;

      for (const row of data) {
        map[row.codigo] = true;
      }
      if (data.length < PAGE_SIZE) break;
      from += PAGE_SIZE;
    }

    return map;
  }

  /**
   * Busca pela medida (e/ou código) sobre o catálogo pré-carregado/cacheado.
   *
   * @param {object} params
   * @param {string} params.codigo - trecho do Código
   * @param {number|string} params.tolerancia - ± em mm
   * @param {{interno?: number, externo?: number, altura?: number, secao?: number}} params.medidas
   */
  async buscar(params = {}) {
    await this.precarregar();
    return filtrarProdutosEmMemoria(this.produtos, params);
  }

  async atualizarPeca(id, { categoriaId, perfil, material, aplicacoes }) {
    const { data, error } = await supabase
      .from("produtos")
      .update({
        categoria_id: categoriaId,
        perfil: String(perfil ?? "").trim(),
        material: String(material ?? "").trim() || "—",
        modelo: "",
        aplicacoes: Array.isArray(aplicacoes) ? aplicacoes : [],
      })
      .eq("id", id)
      .select("id");

    if (error) throw error;
    if (!data || data.length === 0) {
      throw new Error("Nenhuma peça foi atualizada. Verifique as permissões (RLS) no Supabase.");
    }
    await this.precarregar({ force: true });
  }

  async criarCategoria({ nome, badgeBg, badgeText, badgeBorder, desenhoChave = "Gaxeta" }) {
    const nomeLimpo = String(nome ?? "").trim();
    const slug = slugify(nomeLimpo);
    if (!nomeLimpo || !slug) throw new Error("Nome da categoria inválido.");

    const maxOrdem = this.categorias.reduce((acc, c) => Math.max(acc, c.ordem ?? 0), 0);
    const { data, error } = await supabase
      .from("categorias")
      .insert({
        slug,
        nome: nomeLimpo,
        ordem: maxOrdem + 1,
        badge_bg: badgeBg,
        badge_text: badgeText,
        badge_border: badgeBorder,
        desenho_chave: desenhoChave,
      })
      .select("id, slug, nome, ordem, badge_bg, badge_text, badge_border, desenho_chave, dicas_medida")
      .single();

    if (error) throw error;
    await this.precarregar({ force: true });
    return normalizarCategoriaRow(data);
  }

  async atualizarCategoria(id, { nome, badgeBg, badgeText, badgeBorder, desenhoChave }) {
    const payload = {
      nome: String(nome ?? "").trim(),
      badge_bg: badgeBg,
      badge_text: badgeText,
      badge_border: badgeBorder,
    };
    if (desenhoChave) payload.desenho_chave = desenhoChave;

    const { data, error } = await supabase.from("categorias").update(payload).eq("id", id).select("id");
    if (error) throw error;
    if (!data || data.length === 0) {
      throw new Error("Nenhuma categoria foi atualizada. Verifique as permissões (RLS) no Supabase.");
    }
    await this.precarregar({ force: true });
  }

  async excluirCategoria(id) {
    const { error } = await supabase.rpc("excluir_categoria", { p_id: id });
    if (error) throw error;
    await this.precarregar({ force: true });
  }

  async criarPerfil(nome) {
    const nomeLimpo = String(nome ?? "").trim();
    if (!nomeLimpo) throw new Error("Nome do perfil não pode ser vazio.");

    const { error } = await supabase.from("perfis").insert({ nome: nomeLimpo });
    if (error) throw error;
    await this.precarregar({ force: true });
    return nomeLimpo;
  }

  async renomearPerfil(antigo, novo) {
    const { error } = await supabase.rpc("renomear_perfil", {
      p_antigo: antigo,
      p_novo: String(novo ?? "").trim(),
    });
    if (error) throw error;
    await this.precarregar({ force: true });
  }

  async excluirPerfil(nome) {
    const { error } = await supabase.rpc("excluir_perfil", { p_nome: nome });
    if (error) throw error;
    await this.precarregar({ force: true });
  }

  async criarMaterial(nome) {
    const nomeLimpo = String(nome ?? "").trim();
    if (!nomeLimpo || nomeLimpo === "—") throw new Error("Nome do material inválido.");

    const { error } = await supabase.from("materiais").insert({ nome: nomeLimpo });
    if (error) throw error;
    await this.precarregar({ force: true });
    return nomeLimpo;
  }

  async renomearMaterial(antigo, novo) {
    const { error } = await supabase.rpc("renomear_material", {
      p_antigo: antigo,
      p_novo: String(novo ?? "").trim(),
    });
    if (error) throw error;
    await this.precarregar({ force: true });
  }

  async excluirMaterial(nome) {
    const { error } = await supabase.rpc("excluir_material", { p_nome: nome });
    if (error) throw error;
    await this.precarregar({ force: true });
  }

  async criarAplicacao({ nome, generica = false }) {
    const nomeLimpo = String(nome ?? "").trim();
    const slug = slugify(nomeLimpo);
    if (!nomeLimpo || !slug) throw new Error("Nome da aplicação inválido.");

    const maxOrdem = this.getAplicacoes().reduce((acc, a) => Math.max(acc, a.ordem ?? 0), 0);
    const { data, error } = await supabase
      .from("aplicacoes")
      .insert({
        slug,
        nome: nomeLimpo,
        generica: Boolean(generica),
        ordem: maxOrdem + 1,
      })
      .select("id, slug, nome, generica, ordem")
      .single();

    if (error) throw error;
    await this.precarregar({ force: true });
    return data;
  }

  async renomearAplicacao(id, { nome, generica }) {
    const nomeLimpo = String(nome ?? "").trim();
    if (!nomeLimpo) throw new Error("Nome da aplicação inválido.");

    const { data, error } = await supabase
      .from("aplicacoes")
      .update({ nome: nomeLimpo, generica: Boolean(generica) })
      .eq("id", id)
      .select("id");

    if (error) throw error;
    if (!data || data.length === 0) {
      throw new Error("Nenhuma aplicação foi atualizada. Verifique as permissões (RLS) no Supabase.");
    }
    await this.precarregar({ force: true });
  }

  async excluirAplicacao(id) {
    const { error } = await supabase.rpc("excluir_aplicacao", { p_id: id });
    if (error) throw error;
    await this.precarregar({ force: true });
  }
}

export default new DatabaseService();
