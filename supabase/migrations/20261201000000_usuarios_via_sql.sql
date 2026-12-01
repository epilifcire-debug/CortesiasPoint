-- =====================================================================
-- Gestão de usuários direto pelo banco (substitui a Edge Function).
-- Funções RPC só para administrador ativo. Rodar UMA vez no SQL Editor.
-- =====================================================================
create extension if not exists pgcrypto with schema extensions;

-- login sem @ vira usuario@pointdoingresso.local
create or replace function private.login_para_email(p_login text)
returns text language sql immutable set search_path = '' as $$
  select case when position('@' in trim(p_login)) > 0
    then lower(trim(p_login))
    else regexp_replace(lower(trim(p_login)), '\s+', '.', 'g') || '@pointdoingresso.local' end;
$$;

create or replace function private.exigir_admin()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not private.is_admin() then
    raise exception 'Acesso restrito a administradores.' using errcode = '42501';
  end if;
end;
$$;

create or replace function private.aplicar_perfil(
  p_id uuid, p_nome text, p_papel public.app_role, p_ativo boolean,
  p_evento uuid, p_setor uuid, p_cad boolean, p_edit boolean, p_excl boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_papel = 'usuario' and p_evento is null then
    raise exception 'Usuário comum precisa estar ligado a um evento.' using errcode = 'P0001';
  end if;
  if p_setor is not null and not exists (select 1 from public.setores where id = p_setor and evento_id = p_evento) then
    raise exception 'O setor escolhido não pertence ao evento.' using errcode = 'P0001';
  end if;
  update public.usuarios set
    nome = trim(p_nome), ativo = p_ativo,
    evento_id = case when p_papel = 'admin' then null else p_evento end,
    setor_id  = case when p_papel = 'admin' then null else p_setor end,
    pode_cadastrar = p_cad, pode_editar = p_edit, pode_excluir = p_excl
  where id = p_id;
  delete from public.usuario_papeis where usuario_id = p_id;
  insert into public.usuario_papeis (usuario_id, papel) values (p_id, p_papel);
end;
$$;

-- ---------- Criar ----------
create or replace function public.admin_criar_usuario(
  p_nome text, p_login text, p_senha text,
  p_papel public.app_role default 'usuario', p_ativo boolean default true,
  p_evento_id uuid default null, p_setor_id uuid default null,
  p_pode_cadastrar boolean default true, p_pode_editar boolean default false, p_pode_excluir boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := gen_random_uuid();
  v_email text;
begin
  perform private.exigir_admin();
  if length(trim(coalesce(p_nome, ''))) < 2 then raise exception 'Informe o nome.' using errcode = 'P0001'; end if;
  if length(trim(coalesce(p_login, ''))) < 2 then raise exception 'Informe o usuário ou e-mail.' using errcode = 'P0001'; end if;
  if length(coalesce(p_senha, '')) < 8 then raise exception 'A senha precisa ter pelo menos 8 caracteres.' using errcode = 'P0001'; end if;
  v_email := private.login_para_email(p_login);
  if v_email !~ '^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]+$' then
    raise exception 'Login inválido. Use letras, números, ponto ou hífen, ou um e-mail completo.' using errcode = 'P0001';
  end if;
  if exists (select 1 from auth.users where lower(email) = v_email) then
    raise exception 'Já existe um usuário com este login.' using errcode = 'P0001';
  end if;

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change, email_change_token_new
  ) values (
    '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
    extensions.crypt(p_senha, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('nome', trim(p_nome)), now(), now(),
    '', '', '', ''
  );
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id, v_id::text,
          jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true),
          'email', now(), now(), now());

  -- o trigger on_auth_user_created já criou perfil e papel; aplica o resto
  perform private.aplicar_perfil(v_id, p_nome, p_papel, p_ativo, p_evento_id, p_setor_id,
                                 p_pode_cadastrar, p_pode_editar, p_pode_excluir);
  return v_id;
end;
$$;

-- ---------- Editar ----------
create or replace function public.admin_editar_usuario(
  p_id uuid, p_nome text, p_papel public.app_role, p_ativo boolean,
  p_evento_id uuid default null, p_setor_id uuid default null,
  p_pode_cadastrar boolean default true, p_pode_editar boolean default false, p_pode_excluir boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.exigir_admin();
  if p_id = (select auth.uid()) and (p_papel <> 'admin' or not p_ativo) then
    raise exception 'Você não pode tirar o próprio acesso de administrador.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.usuarios where id = p_id) then
    raise exception 'Usuário não encontrado.' using errcode = 'P0001';
  end if;
  perform private.aplicar_perfil(p_id, p_nome, p_papel, p_ativo, p_evento_id, p_setor_id,
                                 p_pode_cadastrar, p_pode_editar, p_pode_excluir);
  update auth.users set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('nome', trim(p_nome)),
                        updated_at = now()
  where id = p_id;
end;
$$;

-- ---------- Trocar senha ----------
create or replace function public.admin_trocar_senha(p_id uuid, p_senha text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.exigir_admin();
  if length(coalesce(p_senha, '')) < 8 then raise exception 'A senha precisa ter pelo menos 8 caracteres.' using errcode = 'P0001'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_senha, extensions.gen_salt('bf')), updated_at = now()
  where id = p_id;
  if not found then raise exception 'Usuário não encontrado.' using errcode = 'P0001'; end if;
end;
$$;

-- ---------- Excluir ----------
create or replace function public.admin_excluir_usuario(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.exigir_admin();
  if p_id = (select auth.uid()) then raise exception 'Você não pode excluir a si mesmo.' using errcode = 'P0001'; end if;
  delete from auth.users where id = p_id;   -- cascata apaga perfil e papéis; cortesias ficam
  if not found then raise exception 'Usuário não encontrado.' using errcode = 'P0001'; end if;
end;
$$;

grant execute on function private.login_para_email(text), private.exigir_admin() to authenticated;
revoke execute on function public.admin_criar_usuario(text,text,text,public.app_role,boolean,uuid,uuid,boolean,boolean,boolean) from public, anon;
revoke execute on function public.admin_editar_usuario(uuid,text,public.app_role,boolean,uuid,uuid,boolean,boolean,boolean) from public, anon;
revoke execute on function public.admin_trocar_senha(uuid,text) from public, anon;
revoke execute on function public.admin_excluir_usuario(uuid) from public, anon;
grant execute on function public.admin_criar_usuario(text,text,text,public.app_role,boolean,uuid,uuid,boolean,boolean,boolean) to authenticated;
grant execute on function public.admin_editar_usuario(uuid,text,public.app_role,boolean,uuid,uuid,boolean,boolean,boolean) to authenticated;
grant execute on function public.admin_trocar_senha(uuid,text) to authenticated;
grant execute on function public.admin_excluir_usuario(uuid) to authenticated;

notify pgrst, 'reload schema';
