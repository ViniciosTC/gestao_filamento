alter table public.filamentos
  add column if not exists formato text not null default 'Carretel completo'
  check (formato in ('Carretel completo', 'Refil'));
