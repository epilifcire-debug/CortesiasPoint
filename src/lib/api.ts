import { createClient, type SupportedStorage } from "@supabase/supabase-js";
import { soDigitos } from "./format";
import type { Api, Comparativo, AuditoriaRow, Cortesia, Evento, Filtros, Me, Ordem, UsuarioRow } from "./types";

// Valores públicos (URL + chave publishable) — ficam no código como padrão
// para o build nunca sair quebrado se o .env faltar. Nada secreto aqui.
const URL_ = (import.meta.env.VITE_SUPABASE_URL as string) || "https://vgylblmocamhoxlwjzpp.supabase.co";
const KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string) || "sb_publishable_htgX9h056pDIi4oIbme_3w_9r9W-skI";
const DOMINIO = (import.meta.env.VITE_LOGIN_DOMAIN as string) || "pointdoingresso.local";
const LEMBRAR = "cortesias.lembrar";

// "Lembrar-me": sessão em localStorage; sem marcar, some ao fechar a aba.
// Token fica no storage (não em cookie), então a sessão funciona dentro de iframe.
const storage: SupportedStorage = {
  getItem: (k) => {
    try { return localStorage.getItem(k) ?? sessionStorage.getItem(k); } catch { return null; }
  },
  setItem: (k, v) => {
    try {
      const lembrar = localStorage.getItem(LEMBRAR) !== "0";
      (lembrar ? localStorage : sessionStorage).setItem(k, v);
      (lembrar ? sessionStorage : localStorage).removeItem(k);
    } catch { /* storage bloqueado */ }
  },
  removeItem: (k) => {
    try { localStorage.removeItem(k); sessionStorage.removeItem(k); } catch { /* */ }
  },
};

export const supabase = createClient(URL_, KEY, {
  auth: { storage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});

const ok = <T>(r: { data: T; error: unknown }) => {
  if (r.error) throw r.error;
  return r.data;
};

const colunaOrdem: Record<Ordem, string> = {
  nome: "nome", evento: "evento", setor: "setor", autorizado_por: "autorizado_por",
  conferido: "conferido", data_cadastro: "data_cadastro",
};

// deno-lint-ignore no-explicit-any
function aplicarFiltros(q: any, f: Filtros) {
  if (f.evento_id) q = q.eq("evento_id", f.evento_id);
  if (f.setor_id) q = q.eq("setor_id", f.setor_id);
  if (f.nome?.trim()) q = q.ilike("nome", `%${f.nome.trim()}%`);
  const cpf = soDigitos(f.cpf ?? "");
  if (cpf) q = q.like("cpf", `%${cpf}%`);
  if (f.autorizado_por?.trim()) q = q.ilike("autorizado_por", `%${f.autorizado_por.trim()}%`);
  if (f.solicitado_por?.trim()) q = q.ilike("solicitado_por", `%${f.solicitado_por.trim()}%`);
  if (f.conferido === "sim") q = q.eq("conferido", true);
  if (f.conferido === "nao") q = q.eq("conferido", false);
  if (f.situacao === "excluidas") q = q.eq("ativa", false);
  else if (f.situacao !== "todas") q = q.eq("ativa", true);
  return q;
}

// Cortesias de evento arquivado não aparecem em lista, relatório, impressão e Excel.
let arquivados: Promise<string[]> | null = null;
const idsArquivados = () => (arquivados ??= Promise.resolve(
  supabase.from("eventos").select("id").eq("arquivado", true)
    .then((r) => (r.error ? [] : (r.data as { id: string }[]).map((x) => x.id))), // sem a coluna (SQL não rodado): nada arquivado
));
// deno-lint-ignore no-explicit-any
const semArquivados = (q: any, f: Filtros, ids: string[]) =>
  f.evento_id || !ids.length ? q : q.not("evento_id", "in", `(${ids.join(",")})`);

function erroCpf(e: unknown): never {
  const err = e as { code?: string; message?: string; details?: string };
  if (err?.code === "23505") {
    const txt = `${err.message} ${err.details ?? ""}`;
    if (txt.includes("pessoas_cpf_key")) throw new Error("Este CPF já está cadastrado para outra pessoa.");
    if (txt.includes("cortesias_pessoa_evento_key")) throw new Error("Este CPF já possui uma cortesia cadastrada.");
  }
  if (err?.code === "23514" && `${err.message}`.includes("cpf")) throw new Error("CPF inválido. Confira os números digitados.");
  throw e;
}

export const api: Api = {
  modoDemo: false,

  async entrar(login, senha, lembrar) {
    try { localStorage.setItem(LEMBRAR, lembrar ? "1" : "0"); } catch { /* */ }
    // mesma regra do banco (private.login_para_email): espaços viram ponto
    const l = login.trim().toLowerCase();
    const email = l.includes("@") ? l : `${l.replace(/\s+/g, ".")}@${DOMINIO}`;
    const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
    if (error) throw error;
  },

  async sair() { await supabase.auth.signOut(); },

  async sessaoAtiva() {
    const { data } = await supabase.auth.getSession();
    return !!data.session;
  },

  aoMudarSessao(cb) {
    const { data } = supabase.auth.onAuthStateChange((_e, s) => cb(!!s));
    return () => data.subscription.unsubscribe();
  },

  async me() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("Sessão expirada.");
    const perfil = ok(await supabase.from("usuarios").select("*").eq("id", user.id).single()) as Record<string, unknown>;
    const papeis = ok(await supabase.from("usuario_papeis").select("papel").eq("usuario_id", user.id)) as { papel: string }[];
    let foto_url: string | null = null;
    if (perfil.foto_path) {
      const s = await supabase.storage.from("avatars").createSignedUrl(perfil.foto_path as string, 3600);
      foto_url = s.data?.signedUrl ?? null;
    }
    if (!perfil.ativo) { await supabase.auth.signOut(); throw new Error("Seu acesso está desativado. Fale com o administrador."); }
    return {
      id: user.id,
      nome: perfil.nome as string,
      email: perfil.email as string,
      papel: papeis.some((p) => p.papel === "admin") ? "admin" : "usuario",
      master: !!perfil.master,
      evento_id: perfil.evento_id as string | null,
      setor_id: perfil.setor_id as string | null,
      pode_cadastrar: !!perfil.pode_cadastrar,
      pode_editar: !!perfil.pode_editar,
      pode_excluir: !!perfil.pode_excluir,
      foto_url,
    } satisfies Me;
  },

  async eventos() {
    arquivados = null;
    const evs = ok(await supabase.from("eventos_status").select("*").order("data_evento", { ascending: false })) as Omit<Evento, "setores">[];
    const sets = ok(await supabase.from("setores").select("id,evento_id,nome").order("nome")) as Evento["setores"];
    return evs.map((e) => ({ ...e, setores: sets.filter((s) => s.evento_id === e.id) }));
  },

  async criarEvento(nome, data, setores) {
    const ev = ok(await supabase.from("eventos").insert({ nome: nome.trim(), data_evento: data }).select("id").single()) as { id: string };
    const lista = [...new Set(setores.map((s) => s.trim()).filter(Boolean))];
    if (lista.length) ok(await supabase.from("setores").insert(lista.map((n) => ({ evento_id: ev.id, nome: n }))));
  },

  async editarEvento(id, patch) { ok(await supabase.from("eventos").update(patch).eq("id", id)); },
  async removerEvento(id) { ok(await supabase.from("eventos").delete().eq("id", id)); },
  async arquivarEvento(id, arquivar) {
    ok(await supabase.from("eventos").update({ arquivado: arquivar, arquivado_em: arquivar ? new Date().toISOString() : null }).eq("id", id));
    arquivados = null;
  },
  async comparativo() {
    return ok(await supabase.from("comparativo_eventos").select("*").order("data_evento", { ascending: false })) as Comparativo[];
  },
  async limparEvento(id) { return (ok(await supabase.rpc("limpar_evento", { p_evento_id: id })) as number) ?? 0; },
  async adicionarSetor(evento_id, nome) { ok(await supabase.from("setores").insert({ evento_id, nome: nome.trim() })); },
  async removerSetor(id) { ok(await supabase.from("setores").delete().eq("id", id)); },

  async cortesias(f, ordem, asc, pagina, porPagina) {
    let q = supabase.from("cortesias_lista").select("*", { count: "exact" });
    q = semArquivados(aplicarFiltros(q, f), f, await idsArquivados()).order(colunaOrdem[ordem], { ascending: asc }).order("nome", { ascending: true });
    const from = (pagina - 1) * porPagina;
    const r = await q.range(from, from + porPagina - 1);
    if (r.error) throw r.error;
    return { rows: (r.data ?? []) as Cortesia[], total: r.count ?? 0 };
  },

  async todasCortesias(f, ordem = "nome", asc = true) {
    const out: Cortesia[] = [];
    for (let from = 0; ; from += 1000) {
      let q = supabase.from("cortesias_lista").select("*");
      q = semArquivados(aplicarFiltros(q, f), f, await idsArquivados()).order(colunaOrdem[ordem], { ascending: asc }).order("id");
      const rows = ok(await q.range(from, from + 999)) as Cortesia[];
      out.push(...rows);
      if (rows.length < 1000) break;
    }
    return out;
  },

  async cadastrar(c) {
    const { error } = await supabase.rpc("cadastrar_cortesia", {
      p_nome: c.nome, p_cpf: c.cpf, p_telefone: c.telefone || null,
      p_evento_id: c.evento_id, p_setor_id: c.setor_id,
      p_autorizado_por: c.autorizado_por || null, p_solicitado_por: c.solicitado_por || null,
    });
    if (error) erroCpf(error);
  },

  async editar(id, c) {
    const atual = ok(await supabase.from("cortesias").select("pessoa_id").eq("id", id).single()) as { pessoa_id: string };
    const p = await supabase.from("pessoas")
      .update({ nome: c.nome.trim(), cpf: soDigitos(c.cpf), telefone: c.telefone || null })
      .eq("id", atual.pessoa_id);
    if (p.error) erroCpf(p.error);
    const r = await supabase.from("cortesias").update({
      evento_id: c.evento_id, setor_id: c.setor_id,
      autorizado_por: c.autorizado_por.trim() || null, solicitado_por: c.solicitado_por.trim() || null,
    }).eq("id", id);
    if (r.error) erroCpf(r.error);
  },

  async estadoConferencia(id) {
    const r = await supabase.from("cortesias").select("conferido,conferido_em").eq("id", id).maybeSingle();
    if (r.error) throw r.error;
    return r.data as { conferido: boolean; conferido_em: string | null } | null;
  },
  async conferir(id, valor) { ok(await supabase.from("cortesias").update({ conferido: valor }).eq("id", id)); },
  async excluir(id) { ok(await supabase.rpc("excluir_cortesia", { p_id: id })); },
  async reativar(id) { ok(await supabase.rpc("reativar_cortesia", { p_id: id })); },
  async restaurar(auditoriaId) { ok(await supabase.rpc("restaurar_cortesia", { p_auditoria_id: auditoriaId })); },

  async usuarios() {
    const us = ok(await supabase.from("usuarios")
      .select("*,eventos(nome),setores(nome)")
      .order("nome")) as unknown as (Record<string, unknown> & { eventos: { nome: string } | null; setores: { nome: string } | null })[];
    const ps = ok(await supabase.from("usuario_papeis").select("usuario_id,papel")) as { usuario_id: string; papel: string }[];
    return us.map((u) => ({
      id: u.id as string, nome: u.nome as string, email: u.email as string, ativo: !!u.ativo, master: !!u.master,
      papel: ps.some((p) => p.usuario_id === u.id && p.papel === "admin") ? "admin" : "usuario",
      evento_id: u.evento_id as string | null, setor_id: u.setor_id as string | null,
      evento: u.eventos?.nome ?? null, setor: u.setores?.nome ?? null,
      pode_cadastrar: !!u.pode_cadastrar, pode_editar: !!u.pode_editar, pode_excluir: !!u.pode_excluir,
    })) as UsuarioRow[];
  },

  async salvarUsuario(id, u) {
    const comum = {
      p_nome: u.nome, p_papel: u.papel, p_ativo: u.ativo,
      p_evento_id: u.papel === "admin" ? null : u.evento_id, p_setor_id: u.papel === "admin" ? null : u.setor_id,
      p_pode_cadastrar: u.pode_cadastrar, p_pode_editar: u.pode_editar, p_pode_excluir: u.pode_excluir,
    };
    const r = id
      ? await supabase.rpc("admin_editar_usuario", { p_id: id, ...comum })
      : await supabase.rpc("admin_criar_usuario", { p_login: u.login, p_senha: u.senha, ...comum });
    if (r.error) throw r.error;
  },
  async trocarSenhaUsuario(id, senha) { ok(await supabase.rpc("admin_trocar_senha", { p_id: id, p_senha: senha })); },
  async excluirUsuario(id) { ok(await supabase.rpc("admin_excluir_usuario", { p_id: id })); },

  async auditoria(pagina, porPagina) {
    const from = (pagina - 1) * porPagina;
    const r = await supabase.from("auditoria_lista").select("*", { count: "exact" })
      .order("quando", { ascending: false }).range(from, from + porPagina - 1);
    if (r.error) throw r.error;
    return { rows: (r.data ?? []) as AuditoriaRow[], total: r.count ?? 0 };
  },

  async salvarPerfil(nome) {
    const { data: { user } } = await supabase.auth.getUser();
    ok(await supabase.from("usuarios").update({ nome: nome.trim() }).eq("id", user!.id));
  },
  async trocarMinhaSenha(senha) {
    const { error } = await supabase.auth.updateUser({ password: senha });
    if (error) throw error;
  },
  async enviarFoto(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Use uma imagem JPG, PNG ou WEBP.");
    if (file.size > 2 * 1024 * 1024) throw new Error("A foto precisa ter até 2 MB.");
    const { data: { user } } = await supabase.auth.getUser();
    const path = `${user!.id}/foto-${Date.now()}`;
    ok(await supabase.storage.from("avatars").upload(path, file, { upsert: true, contentType: file.type }));
    ok(await supabase.from("usuarios").update({ foto_path: path }).eq("id", user!.id));
  },
};
