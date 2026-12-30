-- Marcador de tren mexicano: todos leen, solo escribe quien tiene la clave.

create table public.documentos (
  ruta text primary key check (ruta ~ '^(partida/actual|juegos/[a-z0-9]{4,40})$'),
  data jsonb not null check (coalesce(jsonb_typeof(data -> 'json'), '') = 'string' and pg_column_size(data) < 100000),
  actualizado timestamptz not null default now()
);
alter table public.documentos enable row level security;
revoke all on public.documentos from anon, authenticated;
grant select on public.documentos to anon, authenticated;
create policy "todos pueden mirar" on public.documentos for select to anon, authenticated using (true);

-- La clave se guarda cifrada (sha256) en un esquema que la API no publica.
create schema privado;
revoke all on schema privado from public, anon, authenticated;
create table privado.claves (hash text primary key);
alter table privado.claves enable row level security;

create function public.puede_anotar(p_clave text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from privado.claves
    where hash = pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(coalesce(p_clave, ''), 'UTF8')), 'hex')
  );
$$;

-- Devuelve: ok, sin_permiso, viejo (ya hay una versión más nueva) o lleno
create function public.anotar(p_clave text, p_ruta text, p_data jsonb) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.puede_anotar(p_clave) then return 'sin_permiso'; end if;
  if (select count(*) from public.documentos) > 1000
     and not exists (select 1 from public.documentos where ruta = p_ruta) then return 'lleno'; end if;
  insert into public.documentos as d (ruta, data) values (p_ruta, p_data)
  on conflict (ruta) do update set data = excluded.data, actualizado = now()
    where p_ruta <> 'partida/actual'
       or coalesce((excluded.data ->> 't')::numeric, 0) >= coalesce((d.data ->> 't')::numeric, 0);
  if not found then return 'viejo'; end if;
  return 'ok';
end;
$$;

create function public.borrar(p_clave text, p_ruta text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.puede_anotar(p_clave) then return 'sin_permiso'; end if;
  delete from public.documentos where ruta = p_ruta and ruta <> 'partida/actual';
  return 'ok';
end;
$$;

revoke all on function public.puede_anotar(text), public.anotar(text, text, jsonb), public.borrar(text, text) from public;
grant execute on function public.puede_anotar(text), public.anotar(text, text, jsonb), public.borrar(text, text) to anon, authenticated;

-- Avisos en vivo
alter publication supabase_realtime add table public.documentos;

-- Después de crear todo, registra tu clave (cámbiala por la tuya, de 16 caracteres o más):
-- insert into privado.claves values (encode(sha256(convert_to('TU_CLAVE', 'UTF8')), 'hex'));
