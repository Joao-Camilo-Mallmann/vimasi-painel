-- Migration: 003_optimize_catalogo_rpc
-- Descrição: Adiciona controle de versão updated_at e RPCs compactas para leitura rápida do catálogo

alter table public.categorias
  add column if not exists updated_at timestamp with time zone not null default timezone('utc'::text, now());

alter table public.produtos
  add column if not exists updated_at timestamp with time zone not null default timezone('utc'::text, now());

create index if not exists categorias_updated_at_idx on public.categorias (updated_at desc);
create index if not exists produtos_updated_at_idx on public.produtos (updated_at desc);

create or replace function public.categorias_touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := timezone('utc'::text, now());
  return new;
end;
$$;

drop trigger if exists trg_categorias_updated_at on public.categorias;
create trigger trg_categorias_updated_at
  before update on public.categorias
  for each row execute function public.categorias_touch_updated_at();

create or replace function public.produtos_normalizar()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    new.updated_at := timezone('utc'::text, now());
  end if;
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
    coalesce((select (extract(epoch from max(updated_at)) * 1000000)::bigint from public.produtos), 0)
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

revoke all on function public.catalogo_versao() from public, anon;
grant execute on function public.catalogo_versao() to authenticated, service_role;

revoke all on function public.carregar_catalogo() from public, anon;
grant execute on function public.carregar_catalogo() to authenticated, service_role;
