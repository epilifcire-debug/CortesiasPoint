-- Define a conta epilif.cire@gmail.com como Admin Master (único).
-- Rodar no SQL Editor do Supabase.
update public.usuarios set master = false where master;
update public.usuarios set master = true where lower(email) = 'epilif.cire@gmail.com';
insert into public.usuario_papeis (usuario_id, papel)
select id, 'admin' from public.usuarios where lower(email) = 'epilif.cire@gmail.com'
on conflict do nothing;
delete from public.usuario_papeis
where papel = 'usuario' and usuario_id in (select id from public.usuarios where lower(email) = 'epilif.cire@gmail.com');
update public.usuarios set ativo = true where lower(email) = 'epilif.cire@gmail.com';

-- conferência: deve mostrar 1 linha, com o seu e-mail
select nome, email, master from public.usuarios where master;
