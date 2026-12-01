alter table public.filamentos
  add column if not exists descricao text;

alter table public.perfis_impressao
  add column if not exists linha_comercial text,
  add column if not exists anexo_url text;

alter table public.compras
  add column if not exists anexo_url text,
  add column if not exists observacoes text;

alter table public.rolos
  add column if not exists ativo boolean not null default true;

create table if not exists public.itens_compra (
  id uuid primary key default gen_random_uuid(),
  compra_id uuid not null references public.compras(id) on delete restrict,
  filamento_id uuid not null references public.filamentos(id) on delete restrict,
  quantidade integer not null check (quantidade > 0),
  peso_inicial_g numeric(10,2) not null check (peso_inicial_g > 0),
  valor_unitario numeric(12,2),
  criado_em timestamptz not null default now()
);

grant all on table public.filamentos to authenticated, service_role;
grant all on table public.perfis_impressao to authenticated, service_role;
grant all on table public.compras to authenticated, service_role;
grant all on table public.rolos to authenticated, service_role;
grant all on table public.itens_compra to authenticated, service_role;

alter table public.itens_compra enable row level security;

drop policy if exists "itens_compra_authenticated_all" on public.itens_compra;
create policy "itens_compra_authenticated_all"
on public.itens_compra
for all
to authenticated
using (true)
with check (true);
