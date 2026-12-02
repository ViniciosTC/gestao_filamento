alter table public.rolos
  add column if not exists numero_nf text,
  add column if not exists item_compra_id uuid;

do $$
declare
  fk record;
begin
  for fk in
    select conname
    from pg_constraint
    where conrelid = 'public.rolos'::regclass
      and confrelid = 'public.compras'::regclass
      and contype = 'f'
  loop
    execute format('alter table public.rolos drop constraint %I', fk.conname);
  end loop;
end;
$$;

alter table public.rolos
  add constraint rolos_compra_id_fkey
  foreign key (compra_id) references public.compras(id) on delete set null;

alter table public.rolos
  drop constraint if exists rolos_item_compra_id_fkey;

alter table public.rolos
  add constraint rolos_item_compra_id_fkey
  foreign key (item_compra_id) references public.itens_compra(id) on delete set null;

create index if not exists rolos_compra_id_idx on public.rolos(compra_id);
create index if not exists rolos_item_compra_id_idx on public.rolos(item_compra_id);
create index if not exists rolos_numero_nf_idx on public.rolos(numero_nf);

update public.rolos r
set numero_nf = c.numero_nf
from public.compras c
where r.compra_id = c.id
  and r.numero_nf is null
  and c.numero_nf is not null;

create or replace function public.reconciliar_rolos_notas_fiscais()
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  r record;
  v_compra_id uuid;
  v_item_id uuid;
  v_quantidade_compras integer;
  v_vinculados integer := 0;
begin
  for r in
    select id, compra_id, item_compra_id, numero_nf, filamento_id,
      peso_inicial_g, valor_unitario
    from public.rolos
    where compra_id is not null
       or (compra_id is null and nullif(trim(numero_nf), '') is not null)
  loop
    v_compra_id := r.compra_id;

    if v_compra_id is null then
      select count(*), (array_agg(id order by criado_em))[1]
      into v_quantidade_compras, v_compra_id
      from public.compras
      where numero_nf = trim(r.numero_nf);

      if v_quantidade_compras <> 1 then
        continue;
      end if;
    end if;

    v_item_id := r.item_compra_id;
    if v_item_id is null then
      perform pg_advisory_xact_lock(
        hashtextextended(v_compra_id::text || ':' || r.filamento_id::text, 0)
      );

      select id into v_item_id
      from public.itens_compra
      where compra_id = v_compra_id
        and filamento_id = r.filamento_id
        and peso_inicial_g = r.peso_inicial_g
        and valor_unitario is not distinct from r.valor_unitario
      order by criado_em, id
      limit 1;

      if v_item_id is null then
        select count(*) into v_quantidade_compras
        from public.rolos candidatos
        where candidatos.filamento_id = r.filamento_id
          and candidatos.peso_inicial_g = r.peso_inicial_g
          and candidatos.valor_unitario is not distinct from r.valor_unitario
          and (candidatos.item_compra_id is null or candidatos.id = r.id)
          and (
            candidatos.compra_id = v_compra_id
            or (
              candidatos.compra_id is null
              and candidatos.numero_nf = (
                select numero_nf from public.compras where id = v_compra_id
              )
              and (
                select count(*)
                from public.compras
                where numero_nf = (
                  select numero_nf from public.compras where id = v_compra_id
                )
              ) = 1
            )
          );

        insert into public.itens_compra (
          compra_id, filamento_id, quantidade, peso_inicial_g, valor_unitario
        ) values (
          v_compra_id, r.filamento_id, greatest(v_quantidade_compras, 1),
          r.peso_inicial_g, r.valor_unitario
        )
        returning id into v_item_id;
      end if;
    end if;

    update public.rolos
    set compra_id = v_compra_id,
        item_compra_id = v_item_id,
        numero_nf = coalesce(numero_nf, (
          select numero_nf from public.compras where id = v_compra_id
        ))
    where id = r.id
      and (compra_id is null or item_compra_id is null);

    if found then
      v_vinculados := v_vinculados + 1;
    end if;
  end loop;

  return v_vinculados;
end;
$$;

create or replace function public.excluir_compra_com_desvinculo(p_compra_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  update public.rolos
  set compra_id = null,
      item_compra_id = null,
      numero_nf = null
  where compra_id = p_compra_id
     or item_compra_id in (
       select id from public.itens_compra where compra_id = p_compra_id
     )
     or (
       numero_nf = (select numero_nf from public.compras where id = p_compra_id)
       and (
         select count(*)
         from public.compras
         where numero_nf = (
           select numero_nf from public.compras where id = p_compra_id
         )
       ) = 1
     );

  delete from public.itens_compra where compra_id = p_compra_id;
  delete from public.compras where id = p_compra_id;

  if not found then
    raise exception 'Nota fiscal não encontrada.';
  end if;
end;
$$;

revoke all on function public.reconciliar_rolos_notas_fiscais() from public;
revoke all on function public.excluir_compra_com_desvinculo(uuid) from public;
grant execute on function public.reconciliar_rolos_notas_fiscais() to authenticated, service_role;
grant execute on function public.excluir_compra_com_desvinculo(uuid) to authenticated, service_role;
grant all on table public.rolos to authenticated, service_role;

select public.reconciliar_rolos_notas_fiscais();
