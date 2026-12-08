-- Migration: 004_enable_admin_catalog_editing
-- Descrição: Adiciona tabelas de opções (perfis, materiais, aplicacoes), políticas de escrita para autenticados,
--            RPCs atômicas de renomeação/exclusão e atualiza carregar_catalogo / catalogo_versao.

-- ============================================
-- 1. TABELAS DE OPÇÕES: perfis, materiais, aplicacoes
-- ============================================

create table if not exists public.perfis (
  id         bigint generated always as identity primary key,
  nome       text not null unique,
  created_at timestamp with time zone not null default timezone('utc'::text, now()),
  updated_at timestamp with time zone not null default timezone('utc'::text, now())
);

create index if not exists perfis_updated_at_idx on public.perfis (updated_at desc);

create table if not exists public.materiais (
  id         bigint generated always as identity primary key,
  nome       text not null unique,
  created_at timestamp with time zone not null default timezone('utc'::text, now()),
  updated_at timestamp with time zone not null default timezone('utc'::text, now())
);

create index if not exists materiais_updated_at_idx on public.materiais (updated_at desc);

create table if not exists public.aplicacoes (
  id         bigint generated always as identity primary key,
  slug       text not null unique,
  nome       text not null unique,
  generica   boolean not null default false,
  ordem      integer not null default 0,
  created_at timestamp with time zone not null default timezone('utc'::text, now()),
  updated_at timestamp with time zone not null default timezone('utc'::text, now())
);

create index if not exists aplicacoes_ordem_idx on public.aplicacoes (ordem, nome);
create index if not exists aplicacoes_updated_at_idx on public.aplicacoes (updated_at desc);

drop trigger if exists trg_perfis_updated_at on public.perfis;
create trigger trg_perfis_updated_at
  before update on public.perfis
  for each row execute function public.categorias_touch_updated_at();

drop trigger if exists trg_materiais_updated_at on public.materiais;
create trigger trg_materiais_updated_at
  before update on public.materiais
  for each row execute function public.categorias_touch_updated_at();

drop trigger if exists trg_aplicacoes_updated_at on public.aplicacoes;
create trigger trg_aplicacoes_updated_at
  before update on public.aplicacoes
  for each row execute function public.categorias_touch_updated_at();

-- ============================================
-- 2. SEED INICIAL IDEMPOTENTE
-- ============================================

insert into public.aplicacoes (slug, nome, generica, ordem)
values
  ('haste', 'Haste', true, 1),
  ('embolo', 'Êmbolo', true, 2),
  ('amortecimento', 'Amortecimento', false, 3),
  ('eixo', 'Eixo', false, 4)
on conflict (slug) do nothing;

insert into public.perfis (nome)
select distinct btrim(perfil)
from public.produtos
where btrim(perfil) <> ''
order by 1
on conflict (nome) do nothing;

insert into public.materiais (nome)
select distinct btrim(material)
from public.produtos
where btrim(material) <> ''
  and btrim(material) <> '—'
order by 1
on conflict (nome) do nothing;

-- ============================================
-- 3. RLS PARA ADMINISTRADORES AUTENTICADOS
-- ============================================

alter table public.perfis enable row level security;
alter table public.materiais enable row level security;
alter table public.aplicacoes enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'categorias'
      and policyname = 'Gerenciamento de categorias para administradores autenticados'
  ) then
    create policy "Gerenciamento de categorias para administradores autenticados"
      on public.categorias
      for all
      to authenticated
      using (true)
      with check (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'produtos'
      and policyname = 'Gerenciamento de produtos para administradores autenticados'
  ) then
    create policy "Gerenciamento de produtos para administradores autenticados"
      on public.produtos
      for all
      to authenticated
      using (true)
      with check (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'perfis'
      and policyname = 'Gerenciamento de perfis para administradores autenticados'
  ) then
    create policy "Gerenciamento de perfis para administradores autenticados"
      on public.perfis
      for all
      to authenticated
      using (true)
      with check (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'materiais'
      and policyname = 'Gerenciamento de materiais para administradores autenticados'
  ) then
    create policy "Gerenciamento de materiais para administradores autenticados"
      on public.materiais
      for all
      to authenticated
      using (true)
      with check (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'aplicacoes'
      and policyname = 'Gerenciamento de aplicacoes para administradores autenticados'
  ) then
    create policy "Gerenciamento de aplicacoes para administradores autenticados"
      on public.aplicacoes
      for all
      to authenticated
      using (true)
      with check (true);
  end if;
end $$;

-- ============================================
-- 4. NORMALIZAÇÃO AUTOMÁTICA DE PRODUTOS
-- ============================================

create or replace function public.produtos_normalizar()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_cat_nome text;
  v_perfil_compartilhado boolean;
begin
  if tg_op = 'UPDATE' then
    new.updated_at := timezone('utc'::text, now());
  end if;

  new.codigo := btrim(coalesce(new.codigo, ''));
  new.busca := upper(new.codigo);
  new.perfil := btrim(coalesce(new.perfil, ''));
  new.material := case
    when new.material is null or btrim(new.material) = '' then '—'
    else btrim(new.material)
  end;

  if new.modelo is null or btrim(new.modelo) = '' or (
    tg_op = 'UPDATE'
    and new.modelo = old.modelo
    and (
      new.perfil is distinct from old.perfil
      or new.categoria_id is distinct from old.categoria_id
      or new.linha is distinct from old.linha
    )
  ) then
    if new.perfil = '' then
      new.modelo := '—';
    elsif new.linha = 'Pneumática' then
      new.modelo := new.perfil || ' · Pneumática';
    else
      select nome into v_cat_nome
      from public.categorias
      where id = new.categoria_id;

      if v_cat_nome = 'Retentor' then
        select exists (
          select 1 from public.produtos p
          where p.perfil = new.perfil
            and p.categoria_id <> new.categoria_id
        ) into v_perfil_compartilhado;

        if v_perfil_compartilhado then
          new.modelo := new.perfil || ' · Retentor';
        else
          new.modelo := new.perfil;
        end if;
      else
        new.modelo := new.perfil;
      end if;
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

  if new.perfil <> '' then
    insert into public.perfis (nome)
    values (new.perfil)
    on conflict (nome) do nothing;
  end if;

  if new.material <> '—' then
    insert into public.materiais (nome)
    values (new.material)
    on conflict (nome) do nothing;
  end if;

  return new;
end;
$$;

-- ============================================
-- 5. RPCs ATÔMICAS DE RENOMEAÇÃO E EXCLUSÃO
-- ============================================

create or replace function public.renomear_perfil(p_antigo text, p_novo text)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_antigo text := btrim(coalesce(p_antigo, ''));
  v_novo   text := btrim(coalesce(p_novo, ''));
  v_count  integer := 0;
begin
  if v_novo = '' then
    raise exception 'Nome do perfil não pode ser vazio.';
  end if;

  insert into public.perfis (nome) values (v_novo) on conflict (nome) do nothing;

  if v_antigo <> '' and v_antigo <> v_novo then
    delete from public.perfis where nome = v_antigo;
  end if;

  update public.produtos
  set perfil = v_novo
  where perfil = v_antigo;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.excluir_perfil(p_nome text)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_nome  text := btrim(coalesce(p_nome, ''));
  v_count integer := 0;
begin
  delete from public.perfis where nome = v_nome;

  update public.produtos
  set perfil = '',
      modelo = '—'
  where perfil = v_nome;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.renomear_material(p_antigo text, p_novo text)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_antigo text := btrim(coalesce(p_antigo, ''));
  v_novo   text := btrim(coalesce(p_novo, ''));
  v_count  integer := 0;
begin
  if v_novo = '' or v_novo = '—' then
    raise exception 'Nome do material inválido.';
  end if;

  insert into public.materiais (nome) values (v_novo) on conflict (nome) do nothing;

  if v_antigo <> '' and v_antigo <> v_novo then
    delete from public.materiais where nome = v_antigo;
  end if;

  update public.produtos
  set material = v_novo
  where material = v_antigo;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.excluir_material(p_nome text)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_nome  text := btrim(coalesce(p_nome, ''));
  v_count integer := 0;
begin
  delete from public.materiais where nome = v_nome;

  update public.produtos
  set material = '—'
  where material = v_nome;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.excluir_aplicacao(p_id bigint)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_slug  text;
  v_count integer := 0;
begin
  select slug into v_slug
  from public.aplicacoes
  where id = p_id;

  if v_slug is null then
    return 0;
  end if;

  delete from public.aplicacoes where id = p_id;

  update public.produtos
  set aplicacoes = array_remove(aplicacoes, v_slug),
      updated_at = timezone('utc'::text, now())
  where v_slug = any(aplicacoes);

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.excluir_categoria(p_id bigint)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_slug      text;
  v_outros_id bigint;
  v_count     integer := 0;
begin
  select slug into v_slug
  from public.categorias
  where id = p_id;

  if v_slug is null then
    return 0;
  end if;

  if v_slug = 'outros' then
    raise exception 'A categoria Outros não pode ser excluída.';
  end if;

  select id into v_outros_id
  from public.categorias
  where slug = 'outros';

  if v_outros_id is null then
    raise exception 'Categoria fallback "outros" não encontrada.';
  end if;

  update public.produtos
  set categoria_id = v_outros_id
  where categoria_id = p_id;

  get diagnostics v_count = row_count;

  delete from public.categorias where id = p_id;
  return v_count;
end;
$$;

-- ============================================
-- 6. ATUALIZAR catalogo_versao E carregar_catalogo
-- ============================================

create or replace function public.catalogo_versao()
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select concat_ws(
    ':',
    (select count(*) from public.categorias),
    coalesce((select (extract(epoch from max(updated_at)) * 1000000)::bigint from public.categorias), 0),
    (select count(*) from public.produtos),
    coalesce((select (extract(epoch from max(updated_at)) * 1000000)::bigint from public.produtos), 0),
    (select count(*) from public.perfis),
    coalesce((select (extract(epoch from max(updated_at)) * 1000000)::bigint from public.perfis), 0),
    (select count(*) from public.materiais),
    coalesce((select (extract(epoch from max(updated_at)) * 1000000)::bigint from public.materiais), 0),
    (select count(*) from public.aplicacoes),
    coalesce((select (extract(epoch from max(updated_at)) * 1000000)::bigint from public.aplicacoes), 0)
  );
$$;

create or replace function public.carregar_catalogo()
returns json
language sql
stable
security invoker
set search_path = ''
as $$
  select json_build_object(
    'versao', public.catalogo_versao(),
    'categorias', coalesce((
      select json_agg(
        json_build_object(
          'id', c.id,
          'slug', c.slug,
          'nome', c.nome,
          'ordem', c.ordem,
          'badge_bg', c.badge_bg,
          'badge_text', c.badge_text,
          'badge_border', c.badge_border,
          'desenho_chave', c.desenho_chave,
          'dicas_medida', c.dicas_medida
        ) order by c.ordem, c.nome
      )
      from public.categorias c
    ), '[]'::json),
    'aplicacoes', coalesce((
      select json_agg(
        json_build_object(
          'id', a.id,
          'slug', a.slug,
          'nome', a.nome,
          'generica', a.generica,
          'ordem', a.ordem
        ) order by a.ordem, a.nome
      )
      from public.aplicacoes a
    ), '[]'::json),
    'perfis', coalesce((
      select json_agg(pf.nome order by pf.nome)
      from public.perfis pf
    ), '[]'::json),
    'materiais', coalesce((
      select json_agg(mt.nome order by mt.nome)
      from public.materiais mt
    ), '[]'::json),
    'produtos', coalesce((
      select json_agg(
        json_build_array(
          p.id,
          p.categoria_id,
          p.codigo,
          p.referencia,
          p.perfil,
          p.modelo,
          p.material,
          p.linha,
          p.aplicacoes,
          p.interno,
          p.externo,
          p.altura,
          p.altura_base,
          p.secao,
          p.ficha,
          p.extras
        )
      )
      from public.produtos p
    ), '[]'::json)
  );
$$;

revoke all on function public.renomear_perfil(text, text) from public, anon;
grant execute on function public.renomear_perfil(text, text) to authenticated, service_role;

revoke all on function public.excluir_perfil(text) from public, anon;
grant execute on function public.excluir_perfil(text) to authenticated, service_role;

revoke all on function public.renomear_material(text, text) from public, anon;
grant execute on function public.renomear_material(text, text) to authenticated, service_role;

revoke all on function public.excluir_material(text) from public, anon;
grant execute on function public.excluir_material(text) to authenticated, service_role;

revoke all on function public.excluir_aplicacao(bigint) from public, anon;
grant execute on function public.excluir_aplicacao(bigint) to authenticated, service_role;

revoke all on function public.excluir_categoria(bigint) from public, anon;
grant execute on function public.excluir_categoria(bigint) to authenticated, service_role;

revoke all on function public.catalogo_versao() from public, anon;
grant execute on function public.catalogo_versao() to authenticated, service_role;

revoke all on function public.carregar_catalogo() from public, anon;
grant execute on function public.carregar_catalogo() to authenticated, service_role;
