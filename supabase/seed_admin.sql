-- Rodar UMA vez no SQL Editor, depois de criar o usuário no painel:
-- Authentication > Users > Add user
--   e-mail: administrador@pointdoingresso.local
--   senha:  (defina no painel — não guarde senha em arquivo)
--   marque "Auto Confirm User"
-- O trigger já cria o perfil com papel "usuario"; aqui promovemos a admin.

update public.usuarios
set nome = 'Administrador'
where email = 'administrador@pointdoingresso.local';

insert into public.usuario_papeis (usuario_id, papel)
select id, 'admin' from auth.users
where email = 'administrador@pointdoingresso.local'
on conflict do nothing;

delete from public.usuario_papeis
where papel = 'usuario'
  and usuario_id = (select id from auth.users where email = 'administrador@pointdoingresso.local');
