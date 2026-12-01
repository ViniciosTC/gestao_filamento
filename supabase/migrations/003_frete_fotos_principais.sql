alter table public.compras
  add column if not exists frete numeric(12,2);

alter table public.fotografias
  add column if not exists principal boolean not null default false;

update public.fotografias
set principal = true
where categoria = 'Principal - Rolo/Cor'
  and principal = false;

grant all on table public.compras to authenticated, service_role;
grant all on table public.fotografias to authenticated, service_role;
grant all on table public.itens_compra to authenticated, service_role;

alter table public.itens_compra enable row level security;

drop policy if exists "itens_compra_authenticated_all" on public.itens_compra;
create policy "itens_compra_authenticated_all"
on public.itens_compra
for all
to authenticated
using (true)
with check (true);
