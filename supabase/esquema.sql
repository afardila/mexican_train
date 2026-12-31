-- Marcador de tren mexicano con sesiones.
-- Las tablas viven en el esquema "privado", que la API no publica: todo pasa por las siete funciones públicas del final.
-- Mirar una sesión pide su nombre. Anotar pide además su clave, que se cambia por un permiso por dispositivo.

create schema privado;
revoke all on schema privado from public, anon, authenticated;

create table privado.sesiones (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  nombre_norm text not null unique,          -- sin tildes ni mayúsculas
  clave_hash text not null,                  -- bcrypt
  creada timestamptz not null default now(),
  ultimo_uso timestamptz not null default now()
);
create table privado.documentos (
  sesion uuid not null references privado.sesiones(id) on delete cascade,
  ruta text not null check (ruta ~ '^(partida/actual|juegos/[a-z0-9]{4,40})$'),
  data jsonb not null check (coalesce(jsonb_typeof(data -> 'json'), '') = 'string' and pg_column_size(data) < 100000),
  primary key (sesion, ruta)
);
create table privado.permisos (
  hash text primary key,
  sesion uuid not null references privado.sesiones(id) on delete cascade,
  creado timestamptz not null default now()
);
create index permisos_sesion on privado.permisos (sesion);
create table privado.intentos (              -- claves equivocadas
  sesion uuid not null references privado.sesiones(id) on delete cascade,
  momento timestamptz not null default now()
);
create index intentos_sesion on privado.intentos (sesion, momento);
alter table privado.sesiones enable row level security;
alter table privado.documentos enable row level security;
alter table privado.permisos enable row level security;
alter table privado.intentos enable row level security;

create function privado.normalizar(x text) returns text language sql immutable set search_path = '' as $$
  select translate(lower(regexp_replace(btrim(coalesce(x, '')), '\s+', ' ', 'g')), 'áéíóúüñ', 'aeiouun');
$$;
create function privado.huella(x text) returns text language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(coalesce(x, ''), 'UTF8')), 'hex');
$$;
create function privado.nuevo_permiso(p_id uuid) returns text language plpgsql set search_path = '' as $$
declare v text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  insert into privado.permisos (hash, sesion) values (privado.huella(v), p_id);
  return v;
end $$;

-- Error: nombre, clave, existe o lleno
create function public.crear_sesion(p_nombre text, p_clave text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_nombre text := regexp_replace(btrim(coalesce(p_nombre, '')), '\s+', ' ', 'g'); v_norm text := privado.normalizar(p_nombre); v_id uuid;
begin
  if v_norm !~ '^[a-z0-9][a-z0-9 _-]{2,29}$' then return jsonb_build_object('error', 'nombre'); end if;
  if char_length(coalesce(p_clave, '')) not between 4 and 40 then return jsonb_build_object('error', 'clave'); end if;
  if (select count(*) from privado.sesiones where creada > now() - interval '1 hour') >= 100
     or (select count(*) from privado.sesiones) >= 3000 then return jsonb_build_object('error', 'lleno'); end if;
  insert into privado.sesiones (nombre, nombre_norm, clave_hash)
    values (v_nombre, v_norm, extensions.crypt(p_clave, extensions.gen_salt('bf', 8)))
    on conflict (nombre_norm) do nothing returning id into v_id;
  if v_id is null then return jsonb_build_object('error', 'existe'); end if;
  return jsonb_build_object('id', v_id, 'nombre', v_nombre, 'permiso', privado.nuevo_permiso(v_id));
end $$;

-- Sin clave: solo mirar. Con clave: devuelve un permiso. Error: no_existe, clave o espera (10 claves malas en 15 minutos)
create function public.entrar_sesion(p_nombre text, p_clave text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s privado.sesiones;
begin
  select * into s from privado.sesiones where nombre_norm = privado.normalizar(p_nombre);
  if s.id is null then return jsonb_build_object('error', 'no_existe'); end if;
  if coalesce(p_clave, '') = '' then return jsonb_build_object('id', s.id, 'nombre', s.nombre); end if;
  if (select count(*) from privado.intentos where sesion = s.id and momento > now() - interval '15 minutes') >= 10 then
    return jsonb_build_object('error', 'espera');
  end if;
  if extensions.crypt(left(p_clave, 40), s.clave_hash) <> s.clave_hash or char_length(p_clave) > 40 then
    delete from privado.intentos where momento < now() - interval '1 day';
    insert into privado.intentos (sesion) values (s.id);
    return jsonb_build_object('error', 'clave');
  end if;
  return jsonb_build_object('id', s.id, 'nombre', s.nombre, 'permiso', privado.nuevo_permiso(s.id));
end $$;

create function public.leer_sesion(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('nombre', s.nombre, 'docs', coalesce((select jsonb_object_agg(d.ruta, d.data) from privado.documentos d where d.sesion = s.id), '{}'::jsonb))
  from privado.sesiones s where s.id = p_id;
$$;

create function public.puede_anotar_sesion(p_id uuid, p_permiso text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from privado.permisos where hash = privado.huella(p_permiso) and sesion = p_id);
$$;

-- Devuelve: ok, sin_permiso, viejo (ya hay una versión más nueva) o lleno
create function public.anotar_sesion(p_id uuid, p_permiso text, p_ruta text, p_data jsonb) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.puede_anotar_sesion(p_id, p_permiso) then return 'sin_permiso'; end if;
  if (select count(*) from privado.documentos where sesion = p_id) > 500
     and not exists (select 1 from privado.documentos where sesion = p_id and ruta = p_ruta) then return 'lleno'; end if;
  insert into privado.documentos as d (sesion, ruta, data) values (p_id, p_ruta, p_data)
  on conflict (sesion, ruta) do update set data = excluded.data
    where p_ruta <> 'partida/actual'
       or coalesce((excluded.data ->> 't')::numeric, 0) >= coalesce((d.data ->> 't')::numeric, 0);
  if not found then return 'viejo'; end if;
  update privado.sesiones set ultimo_uso = now() where id = p_id;
  perform realtime.send(jsonb_build_object('ruta', p_ruta), 'cambio', 'sesion:' || p_id, false);   -- aviso en vivo, sin datos
  return 'ok';
end $$;

create function public.borrar_de_sesion(p_id uuid, p_permiso text, p_ruta text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.puede_anotar_sesion(p_id, p_permiso) then return 'sin_permiso'; end if;
  delete from privado.documentos where sesion = p_id and ruta = p_ruta and ruta <> 'partida/actual';
  perform realtime.send(jsonb_build_object('ruta', p_ruta), 'cambio', 'sesion:' || p_id, false);
  return 'ok';
end $$;

-- Borra la sesión con todas sus partidas. Siempre pide nombre y clave. Error: no_existe, clave o espera
create function public.eliminar_sesion(p_nombre text, p_clave text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s privado.sesiones;
begin
  select * into s from privado.sesiones where nombre_norm = privado.normalizar(p_nombre);
  if s.id is null then return jsonb_build_object('error', 'no_existe'); end if;
  if (select count(*) from privado.intentos where sesion = s.id and momento > now() - interval '15 minutes') >= 10 then
    return jsonb_build_object('error', 'espera');
  end if;
  if char_length(coalesce(p_clave, '')) not between 4 and 40 or extensions.crypt(p_clave, s.clave_hash) <> s.clave_hash then
    insert into privado.intentos (sesion) values (s.id);
    return jsonb_build_object('error', 'clave');
  end if;
  delete from privado.sesiones where id = s.id;
  perform realtime.send(jsonb_build_object('ruta', 'eliminada'), 'cambio', 'sesion:' || s.id, false);
  return jsonb_build_object('ok', true);
end $$;

revoke all on all tables in schema privado from public, anon, authenticated;
revoke all on all functions in schema privado from public;
revoke all on function public.crear_sesion(text, text), public.entrar_sesion(text, text), public.leer_sesion(uuid), public.puede_anotar_sesion(uuid, text), public.anotar_sesion(uuid, text, text, jsonb), public.borrar_de_sesion(uuid, text, text), public.eliminar_sesion(text, text) from public;
grant execute on function public.crear_sesion(text, text), public.entrar_sesion(text, text), public.leer_sesion(uuid), public.puede_anotar_sesion(uuid, text), public.anotar_sesion(uuid, text, text, jsonb), public.borrar_de_sesion(uuid, text, text), public.eliminar_sesion(text, text) to anon, authenticated;
