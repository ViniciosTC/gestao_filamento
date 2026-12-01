create extension if not exists pgcrypto;

create table if not exists public.materiais (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  criado_em timestamptz not null default now()
);

create table if not exists public.marcas (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  criado_em timestamptz not null default now()
);

create table if not exists public.impressoras (
  id uuid primary key default gen_random_uuid(),
  fabricante text not null,
  modelo text not null,
  versao text,
  criado_em timestamptz not null default now()
);

create table if not exists public.compras (
  id uuid primary key default gen_random_uuid(),
  numero_nf text,
  data_aquisicao date not null,
  fornecedor text,
  frete numeric(12,2),
  valor_total numeric(12,2),
  anexo_url text,
  observacoes text,
  criado_em timestamptz not null default now()
);

create table if not exists public.filamentos (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materiais(id) on delete restrict,
  marca_id uuid not null references public.marcas(id) on delete restrict,
  nome_comercial text not null,
  cor text not null,
  acabamento text,
  diametro numeric(8,3) not null,
  peso_nominal_g numeric(10,2) not null,
  descricao text,
  foto_principal_url text,
  observacoes text,
  criado_em timestamptz not null default now()
);

create sequence if not exists public.codigo_rolo_seq;

create table if not exists public.rolos (
  id uuid primary key default gen_random_uuid(),
  codigo_rolo integer not null unique default nextval('public.codigo_rolo_seq'),
  filamento_id uuid not null references public.filamentos(id) on delete restrict,
  compra_id uuid references public.compras(id) on delete restrict,
  peso_inicial_g numeric(10,2) not null check (peso_inicial_g > 0),
  peso_atual_g numeric(10,2) not null check (peso_atual_g >= 0),
  valor_unitario numeric(12,2),
  data_compra date,
  fornecedor text,
  localizacao text,
  situacao text not null default 'Disponível'
    check (situacao in ('Disponível', 'Em uso', 'Emprestado', 'Vazio', 'Descartado')),
  observacoes text,
  ultima_pesagem timestamptz,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create table if not exists public.itens_compra (
  id uuid primary key default gen_random_uuid(),
  compra_id uuid not null references public.compras(id) on delete restrict,
  filamento_id uuid not null references public.filamentos(id) on delete restrict,
  quantidade integer not null check (quantidade > 0),
  peso_inicial_g numeric(10,2) not null check (peso_inicial_g > 0),
  valor_unitario numeric(12,2),
  criado_em timestamptz not null default now()
);

create table if not exists public.perfis_impressao (
  id uuid primary key default gen_random_uuid(),
  nome_perfil text not null,
  linha_comercial text,
  material_id uuid not null references public.materiais(id) on delete restrict,
  marca_id uuid references public.marcas(id) on delete restrict,
  impressora_id uuid references public.impressoras(id) on delete restrict,
  bico_mm numeric(8,3) not null,
  temp_bico numeric(8,2),
  temp_mesa numeric(8,2),
  velocidade_mms numeric(10,2),
  ventilacao_percent numeric(6,2),
  retracao_distancia_mm numeric(8,2),
  retracao_velocidade_mms numeric(10,2),
  secagem_info text,
  anexo_url text,
  classificacao text not null default 'Experimental'
    check (classificacao in ('Padrão do fabricante', 'Testado/aprovado', 'Experimental')),
  favorito boolean not null default false,
  versao integer not null default 1,
  observacoes text,
  criado_em timestamptz not null default now()
);

create table if not exists public.fotografias (
  id uuid primary key default gen_random_uuid(),
  filamento_id uuid references public.filamentos(id) on delete cascade,
  rolo_id uuid references public.rolos(id) on delete cascade,
  categoria text not null
    check (categoria in ('Principal - Rolo/Cor', 'Principal - Configuração', 'Complementar')),
  principal boolean not null default false,
  url text not null,
  descricao text,
  criado_em timestamptz not null default now()
);

create table if not exists public.movimentacoes (
  id uuid primary key default gen_random_uuid(),
  rolo_id uuid not null references public.rolos(id) on delete restrict,
  tipo text not null,
  peso_anterior_g numeric(10,2),
  peso_novo_g numeric(10,2),
  situacao_anterior text,
  situacao_nova text,
  observacao text,
  criado_em timestamptz not null default now()
);

create table if not exists public.emprestimos (
  id uuid primary key default gen_random_uuid(),
  rolo_id uuid not null references public.rolos(id) on delete restrict,
  responsavel text not null,
  data_saida date not null default current_date,
  data_devolucao date,
  observacao text,
  criado_em timestamptz not null default now()
);

create or replace function public.garantir_codigo_rolo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.codigo_rolo is null then
    new.codigo_rolo := nextval('public.codigo_rolo_seq');
  end;
  return new;
end;
$$;

drop trigger if exists trg_garantir_codigo_rolo on public.rolos;
create trigger trg_garantir_codigo_rolo
before insert on public.rolos
for each row execute function public.garantir_codigo_rolo();

create or replace function public.garantir_peso_vazio()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.peso_atual_g = 0 then
    new.situacao := 'Vazio';
  elsif old.situacao = 'Vazio' and new.peso_atual_g > 0
    and (new.situacao = 'Vazio' or new.situacao is null) then
    new.situacao := 'Disponível';
  end;
  return new;
end;
$$;

drop trigger if exists trg_garantir_peso_vazio on public.rolos;
create trigger trg_garantir_peso_vazio
before update of peso_atual_g, situacao on public.rolos
for each row execute function public.garantir_peso_vazio();

alter table public.materiais enable row level security;
alter table public.marcas enable row level security;
alter table public.impressoras enable row level security;
alter table public.compras enable row level security;
alter table public.filamentos enable row level security;
alter table public.rolos enable row level security;
alter table public.itens_compra enable row level security;
alter table public.perfis_impressao enable row level security;
alter table public.fotografias enable row level security;
alter table public.movimentacoes enable row level security;
alter table public.emprestimos enable row level security;

do $$
declare
  tabela text;
begin
  foreach tabela in array array[
    'materiais','marcas','impressoras','compras','filamentos','rolos',
    'itens_compra','perfis_impressao','fotografias','movimentacoes','emprestimos'
  ] loop
    execute format('drop policy if exists %I on public.%I', 'authenticated_all', tabela);
    execute format(
      'create policy %I on public.%I for all to authenticated using (true) with check (true)',
      'authenticated_all', tabela
    );
  end loop;
end;
$$;

grant usage on schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant all on all tables in schema public to authenticated, service_role;

insert into storage.buckets (id, name, public)
values ('filamentos-fotos', 'filamentos-fotos', true)
on conflict (id) do update set public = excluded.public;

drop policy if exists "Fotos autenticadas podem ler" on storage.objects;
create policy "Fotos autenticadas podem ler"
on storage.objects for select to authenticated
using (bucket_id = 'filamentos-fotos');

drop policy if exists "Fotos autenticadas podem inserir" on storage.objects;
create policy "Fotos autenticadas podem inserir"
on storage.objects for insert to authenticated
with check (bucket_id = 'filamentos-fotos');

drop policy if exists "Fotos autenticadas podem atualizar" on storage.objects;
create policy "Fotos autenticadas podem atualizar"
on storage.objects for update to authenticated
using (bucket_id = 'filamentos-fotos')
with check (bucket_id = 'filamentos-fotos');

drop policy if exists "Fotos autenticadas podem excluir" on storage.objects;
create policy "Fotos autenticadas podem excluir"
on storage.objects for delete to authenticated
using (bucket_id = 'filamentos-fotos');
