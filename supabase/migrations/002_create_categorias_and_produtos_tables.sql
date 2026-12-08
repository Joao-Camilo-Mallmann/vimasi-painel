-- Migration: 002_create_categorias_and_produtos_tables
-- Descrição: Cria as tabelas de categorias (tipos) e produtos do catálogo com índices, trigger de normalização e RLS
-- Projeto: Vimasi Painel

-- ============================================
-- 1. EXTENSÃO TRIGRAM (para busca por trecho em código)
-- ============================================

create extension if not exists pg_trgm with schema extensions;

-- ============================================
-- 2. TABELA: categorias
-- Tipos de peças com ordem de exibição, cores do badge,
-- chave de desenho técnico e dicas de medida.
-- ============================================

create table if not exists public.categorias (
  id            bigint generated always as identity primary key,
  slug          text not null unique,
  nome          text not null unique,
  ordem         integer not null default 0,
  badge_bg      text not null default '#555555',
  badge_text    text not null default '#ffffff',
  badge_border  text not null default '#555555',
  desenho_chave text not null default 'Gaxeta',
  dicas_medida  jsonb not null default '{}'::jsonb,
  created_at    timestamp with time zone not null default timezone('utc'::text, now())
);

comment on table  public.categorias               is 'Categorias (Tipos) de peças do catálogo, com ordem, estilo de badge e metadados de exibição.';
comment on column public.categorias.slug          is 'Identificador estável em kebab-case sem acentos.';
comment on column public.categorias.nome          is 'Nome exibido do Tipo (ex.: Gaxeta, Raspador, Retentor).';
comment on column public.categorias.ordem         is 'Ordem de exibição no funil.';
comment on column public.categorias.badge_bg      is 'Cor de fundo hexadecimal do badge.';
comment on column public.categorias.badge_text    is 'Cor do texto hexadecimal do badge.';
comment on column public.categorias.badge_border  is 'Cor da borda hexadecimal do badge.';
comment on column public.categorias.desenho_chave is 'Chave do desenho técnico 3D em DesenhoPeca.';
comment on column public.categorias.dicas_medida  is 'Dicas contextuais por campo de medida (jsonb).';

create index if not exists categorias_ordem_idx on public.categorias (ordem, nome);

-- ============================================
-- 3. TABELA: produtos
-- Catálogo unificado de peças (APC + legado).
-- ============================================

create table if not exists public.produtos (
  id              bigint generated always as identity primary key,
  categoria_id    bigint not null references public.categorias(id) on update cascade on delete restrict,
  codigo          text not null,
  busca           text not null default '',
  referencia      text not null default '',
  perfil          text not null default '',
  modelo          text not null default '—',
  material        text not null default '—',
  linha           text not null default '',
  aplicacoes      text[] not null default '{}'::text[],
  interno         numeric(12, 6),
  externo         numeric(12, 6),
  altura          numeric(12, 6),
  altura_base     numeric(12, 6),
  secao           numeric(12, 6),
  ficha           jsonb,
  extras          jsonb not null default '[]'::jsonb,
  descricao       text not null default '',
  unidade_nominal text not null default 'mm',
  origem          text not null default 'manual',
  fonte           text not null default 'manual',
  catalogo        text not null default '',
  pagina          text not null default '',
  created_at      timestamp with time zone not null default timezone('utc'::text, now()),
  constraint produtos_busca_cat_modelo_mat_key unique (busca, categoria_id, modelo, material)
);

comment on table  public.produtos                 is 'Peças do catálogo Vimasi (APC + legado) com dimensões em mm e facetas de busca.';
comment on column public.produtos.categoria_id    is 'Referência para public.categorias (Tipo da peça).';
comment on column public.produtos.codigo          is 'Código comercial da peça.';
comment on column public.produtos.busca           is 'Código normalizado em maiúsculas sem espaços nas pontas para busca.';
comment on column public.produtos.referencia      is 'Referência do fornecedor.';
comment on column public.produtos.perfil          is 'Perfil comercial exibido no cartão/tabela.';
comment on column public.produtos.modelo          is 'Rótulo desambiguado do perfil utilizado na faceta do funil.';
comment on column public.produtos.material        is 'Material da peça (ou "—" quando não informado).';
comment on column public.produtos.linha           is 'Linha comercial (ex.: Hidráulica, Pneumática, Retentores).';
comment on column public.produtos.aplicacoes      is 'Lista de aplicações (haste, embolo, amortecimento, eixo).';
comment on column public.produtos.interno         is 'Diâmetro interno em mm.';
comment on column public.produtos.externo         is 'Diâmetro externo em mm.';
comment on column public.produtos.altura          is 'Altura em mm.';
comment on column public.produtos.altura_base     is 'Altura base em mm (peças de conjunto).';
comment on column public.produtos.secao           is 'Seção radial em mm.';
comment on column public.produtos.ficha           is 'Ficha técnica (pressao, tempMin, tempMax, velocidade) em jsonb.';
comment on column public.produtos.extras          is 'Atributos adicionais [{ label, value }] em jsonb.';

create index if not exists produtos_categoria_id_idx on public.produtos (categoria_id);
create index if not exists produtos_busca_trgm_idx on public.produtos using gin (busca extensions.gin_trgm_ops);
create index if not exists produtos_interno_idx on public.produtos (interno) where interno is not null;
create index if not exists produtos_externo_idx on public.produtos (externo) where externo is not null;
create index if not exists produtos_altura_idx on public.produtos (altura) where altura is not null;
create index if not exists produtos_secao_idx on public.produtos (secao) where secao is not null;

-- ============================================
-- 4. TRIGGER DE NORMALIZAÇÃO
-- Mantém busca, material, modelo e medidas derivadas
-- consistentes mesmo em inserções manuais no Studio.
-- ============================================

create or replace function public.produtos_normalizar()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.codigo := btrim(new.codigo);
  new.busca := upper(new.codigo);
  if new.material is null or btrim(new.material) = '' then
    new.material := '—';
  end if;
  if new.modelo is null or btrim(new.modelo) = '' then
    if new.perfil is null or btrim(new.perfil) = '' then
      new.modelo := '—';
    elsif new.linha = 'Pneumática' then
      new.modelo := btrim(new.perfil) || ' · Pneumática';
    else
      new.modelo := btrim(new.perfil);
    end if;
  end if;
  if new.secao is null and new.interno is not null and new.externo is not null and new.externo > new.interno then
    new.secao := round((new.externo - new.interno) / 2.0, 6);
  end if;
  if new.externo is null and new.interno is not null and new.secao is not null and new.perfil = 'O-ring' then
    new.externo := round(new.interno + 2.0 * new.secao, 4);
    if new.altura is null then
      new.altura := new.secao;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_produtos_normalizar on public.produtos;
create trigger trg_produtos_normalizar
  before insert or update on public.produtos
  for each row execute function public.produtos_normalizar();

-- ============================================
-- 5. ROW LEVEL SECURITY (RLS)
-- Leitura exclusiva para usuários autenticados.
-- Requisições anônimas são bloqueadas.
-- ============================================

alter table public.categorias enable row level security;
alter table public.produtos enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'categorias'
      and policyname = 'Leitura de categorias para usuários autenticados'
  ) then
    create policy "Leitura de categorias para usuários autenticados"
      on public.categorias
      for select
      to authenticated
      using (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'produtos'
      and policyname = 'Leitura de produtos para usuários autenticados'
  ) then
    create policy "Leitura de produtos para usuários autenticados"
      on public.produtos
      for select
      to authenticated
      using (true);
  end if;
end $$;
