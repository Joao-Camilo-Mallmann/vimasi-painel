/**
 * Taxonomia de produtos — definições estruturais das facetas do funil
 * (Medida → Tipo → Modelo → Material → Aplicação).
 *
 * Os Tipos (categorias), sua ordem de exibição, cores de badge e dicas de medida
 * vêm da tabela `public.categorias` no Supabase.
 */

export const BADGE_FALLBACK = { bg: "#555555", text: "#ffffff", border: "#555555" };

// ── Aplicações ──────────────────────────────────────────────────
export const APLICACOES = {
  haste: "Haste",
  embolo: "Êmbolo",
  amortecimento: "Amortecimento",
  eixo: "Eixo", // retentores (eixo rotativo)
};

// Peças sem aplicação (genéricas) atendem só estas. Retentor sempre vem com "eixo".
export const APLICACOES_GENERICAS = ["haste", "embolo"];

// ── Facetas do funil (ordem do fluxo principal) ─────────────────
export const FACETAS = [
  { key: "tipo", label: "Tipo" },
  { key: "modelo", label: "Perfil" }, // campo interno "modelo" (B, AG 1, STD…); na tela, "Perfil"
  { key: "material", label: "Material" },
  { key: "aplicacao", label: "Aplicação" },
];

// ── Campos de medida pesquisáveis ───────────────────────────────
export const CAMPOS_MEDIDA = [
  { key: "interno", label: "Ø Interno" },
  { key: "externo", label: "Ø Externo" },
  { key: "altura", label: "Altura" },
  { key: "secao", label: "Seção" },
];

// Perfil dos anéis O-ring, o único do Tipo Anel
export const PERFIL_ORING = "O-ring";
