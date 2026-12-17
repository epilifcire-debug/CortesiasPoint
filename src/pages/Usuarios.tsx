import { useCallback, useEffect, useState, type FormEvent } from "react";
import { KeyRound, Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { api } from "@api";
import type { UsuarioInput, UsuarioRow } from "../lib/types";
import { mensagemErro } from "../lib/format";
import { useMe } from "../lib/session";
import { useEventos } from "../lib/useEventos";
import { Btn, Confirm, Empty, ErrorBox, Field, IconBtn, Panel, SkeletonRows, useToast } from "../components/ui";

function FormUsuario({ u, onClose, onSaved }: { u: UsuarioRow | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const { eventos } = useEventos();
  const [v, setV] = useState<UsuarioInput>(() => u ? { ...u } : {
    nome: "", login: "", senha: "", papel: "usuario", ativo: true, evento_id: null, setor_id: null,
    pode_cadastrar: true, pode_editar: false, pode_excluir: false,
  });
  const [erros, setErros] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const set = <K extends keyof UsuarioInput>(k: K, val: UsuarioInput[K]) => { setV((o) => ({ ...o, [k]: val })); setErros({}); };
  const setores = eventos.find((e) => e.id === v.evento_id)?.setores ?? [];
  // evento com um setor só (ex.: Nona na Praia): já deixa o setor marcado
  const escolherEvento = (id: string | null) => {
    const ss = eventos.find((e) => e.id === id)?.setores ?? [];
    set("evento_id", id); set("setor_id", ss.length === 1 ? ss[0].id : null);
  };
  // usuário novo e só um evento aberto: já vem selecionado
  useEffect(() => {
    const abertos = eventos.filter((e) => e.aberto);
    if (!u && !v.evento_id && abertos.length === 1) escolherEvento(abertos[0].id);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventos]);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const es: Record<string, string> = {};
    if (v.nome.trim().length < 2) es.nome = "Informe o nome.";
    if (!u && !v.login?.trim()) es.login = "Informe um usuário ou e-mail para o login.";
    if (!u && (v.senha?.length ?? 0) < 8) es.senha = "Use pelo menos 8 caracteres.";
    if (v.papel === "usuario" && !v.evento_id) es.evento = "Usuário comum precisa estar ligado a um evento.";
    setErros(es);
    if (Object.keys(es).length) return;
    setLoading(true);
    try { await api.salvarUsuario(u?.id ?? null, v); toast(u ? "Usuário atualizado." : "Usuário criado."); onSaved(); onClose(); }
    catch (err) { setErros({ geral: mensagemErro(err) }); } finally { setLoading(false); }
  }

  return (
    <Panel title={u ? `Editar ${u.nome}` : "Novo usuário"} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>Cancelar</button>
      <Btn className="btn btn-primary" type="submit" form="f-us" loading={loading}>{u ? "Salvar usuário" : "Criar usuário"}</Btn></>}>
      <form id="f-us" className="grid" onSubmit={salvar} noValidate>
        {erros.geral && <div className="form-alert" role="alert">{erros.geral}</div>}
        <Field label="Nome" req htmlFor="u-n" error={erros.nome}><input id="u-n" className="input" data-autofocus value={v.nome} onChange={(e) => set("nome", e.target.value)} /></Field>
        {!u && <>
          <Field label="Usuário ou e-mail para login" req htmlFor="u-l" error={erros.login} hint="Sem @, vira usuario@pointdoingresso.local.">
            <input id="u-l" className="input" autoCapitalize="none" value={v.login} onChange={(e) => set("login", e.target.value)} /></Field>
          <Field label="Senha inicial" req htmlFor="u-s" error={erros.senha}>
            <input id="u-s" className="input" type="password" autoComplete="new-password" value={v.senha} onChange={(e) => set("senha", e.target.value)} /></Field>
        </>}
        <Field label="Papel" htmlFor="u-p">
          <select id="u-p" className="select" value={v.papel} onChange={(e) => set("papel", e.target.value as UsuarioInput["papel"])}>
            <option value="usuario">Usuário (preso a evento/setor)</option><option value="admin">Administrador (acesso total)</option>
          </select>
        </Field>
        {v.papel === "usuario" && <>
          <div className="grid grid-2">
            <Field label="Evento" req htmlFor="u-e" error={erros.evento}>
              <select id="u-e" className="select" value={v.evento_id ?? ""} onChange={(e) => escolherEvento(e.target.value || null)}>
                <option value="">Selecione…</option>{eventos.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}</select></Field>
            <Field label="Setor" htmlFor="u-se" hint="Vazio = todos os setores do evento.">
              <select id="u-se" className="select" value={v.setor_id ?? ""} disabled={!v.evento_id} onChange={(e) => set("setor_id", e.target.value || null)}>
                <option value="">Todos</option>{setores.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}</select></Field>
          </div>
          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="field" style={{ fontSize: 13, fontWeight: 500, marginBottom: 4 }}>Permissões</legend>
            <label className="check"><input type="checkbox" checked readOnly disabled /> Conferir cortesias (sempre)</label><br />
            <label className="check"><input type="checkbox" checked={v.pode_cadastrar} onChange={(e) => set("pode_cadastrar", e.target.checked)} /> Cadastrar cortesias</label><br />
            <label className="check"><input type="checkbox" checked={v.pode_editar} onChange={(e) => set("pode_editar", e.target.checked)} /> Editar dados das cortesias</label><br />
            <label className="check"><input type="checkbox" checked={v.pode_excluir} onChange={(e) => set("pode_excluir", e.target.checked)} /> Excluir cortesias</label>
          </fieldset>
        </>}
        <label className="check"><input type="checkbox" checked={v.ativo} onChange={(e) => set("ativo", e.target.checked)} /> Acesso ativo</label>
      </form>
    </Panel>
  );
}

function TrocarSenha({ u, onClose }: { u: UsuarioRow; onClose: () => void }) {
  const toast = useToast();
  const [s, setS] = useState(""); const [erro, setErro] = useState(""); const [loading, setLoading] = useState(false);
  return (
    <Panel title={`Nova senha para ${u.nome}`} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>Cancelar</button>
      <Btn className="btn btn-primary" loading={loading} onClick={async () => {
        if (s.length < 8) { setErro("Use pelo menos 8 caracteres."); return; }
        setLoading(true);
        try { await api.trocarSenhaUsuario(u.id, s); toast("Senha alterada."); onClose(); } catch (e) { setErro(mensagemErro(e)); } finally { setLoading(false); }
      }}>Alterar senha</Btn></>}>
      <Field label="Nova senha" req htmlFor="ts" error={erro}>
        <input id="ts" className="input" type="password" autoComplete="new-password" data-autofocus value={s} onChange={(e) => { setS(e.target.value); setErro(""); }} /></Field>
    </Panel>
  );
}

export default function Usuarios() {
  const { me } = useMe();
  const toast = useToast();
  const [rows, setRows] = useState<UsuarioRow[] | null>(null);
  const [erro, setErro] = useState("");
  const [form, setForm] = useState<{ u: UsuarioRow | null } | null>(null);
  const [senha, setSenha] = useState<UsuarioRow | null>(null);
  const [excluir, setExcluir] = useState<UsuarioRow | null>(null);

  const carregar = useCallback(async () => {
    setErro("");
    try { setRows(await api.usuarios()); } catch (e) { setErro(mensagemErro(e)); }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  async function alternarAtivo(u: UsuarioRow) {
    if (u.id === me.id) { toast("Você não pode desativar o próprio acesso.", "error"); return; }
    setRows((r) => r!.map((x) => (x.id === u.id ? { ...x, ativo: !u.ativo } : x)));
    try { await api.salvarUsuario(u.id, { ...u, ativo: !u.ativo }); toast(u.ativo ? `${u.nome} desativado.` : `${u.nome} reativado.`); }
    catch (e) { toast(mensagemErro(e), "error"); carregar(); }
  }

  return (
    <>
      <div className="page-head">
        <div><h1>Usuários</h1><p>Gerencie o acesso ao sistema.</p></div>
        <div className="page-actions"><button className="btn btn-primary" onClick={() => setForm({ u: null })}><Plus size={18} /> Novo usuário</button></div>
      </div>
      <section className="card card-pad">
        <h2 style={{ marginBottom: 8 }}>{rows ? `${rows.length} usuário${rows.length === 1 ? "" : "s"}` : "Carregando…"}</h2>
        {erro ? <ErrorBox msg={erro} onRetry={carregar} /> : (
          <div className="table-wrap"><table className="data stack">
            <thead><tr><th>Nome</th><th>E-mail / login</th><th>Papel</th><th>Evento</th><th>Setor</th><th>Ativo</th><th className="num">Ações</th></tr></thead>
            {!rows ? <SkeletonRows cols={7} rows={4} /> : (
              <tbody>{rows.map((u) => (
                <tr key={u.id} style={{ opacity: u.ativo ? 1 : .6 }}>
                  <td className="primary strong">{u.nome}{u.id === me.id && <span className="field-hint"> (você)</span>}</td>
                  <td data-label="Login">{u.email}</td>
                  <td data-label="Papel">{u.papel === "admin" ? <span className="badge badge-admin"><ShieldCheck size={12} /> {u.master ? "Admin Master" : "Admin"}</span> : <span className="badge badge-user">Usuário</span>}</td>
                  <td data-label="Evento">{u.evento ?? "—"}</td>
                  <td data-label="Setor">{u.papel === "admin" ? "—" : u.setor ?? "Todos"}</td>
                  <td data-label="Ativo">
                    <label className="check" style={{ minHeight: 36 }}>
                      <input type="checkbox" role="switch" checked={u.ativo} disabled={u.id === me.id} onChange={() => alternarAtivo(u)} aria-label={`Acesso de ${u.nome} ativo`} />
                      <span className="sr-only">{u.ativo ? "Ativo" : "Inativo"}</span>
                    </label>
                  </td>
                  <td className="acts"><div className="row-actions">
                    <IconBtn label={`Editar ${u.nome}`} onClick={() => setForm({ u })}><Pencil size={18} /></IconBtn>
                    <IconBtn label={`Alterar senha de ${u.nome}`} onClick={() => setSenha(u)}><KeyRound size={18} /></IconBtn>
                    {u.id !== me.id && <IconBtn danger label={`Excluir ${u.nome}`} onClick={() => setExcluir(u)}><Trash2 size={18} /></IconBtn>}
                  </div></td>
                </tr>))}</tbody>
            )}
          </table>
          {rows?.length === 0 && <Empty title="Nenhum usuário" text="Crie os acessos da equipe de conferência." />}
          </div>
        )}
      </section>
      {form && <FormUsuario u={form.u} onClose={() => setForm(null)} onSaved={carregar} />}
      {senha && <TrocarSenha u={senha} onClose={() => setSenha(null)} />}
      {excluir && <Confirm title={`Excluir o usuário ${excluir.nome}?`} text="O acesso é removido na hora. As cortesias que ele cadastrou continuam no sistema."
        action="Excluir usuário" onClose={() => setExcluir(null)}
        onConfirm={async () => { try { await api.excluirUsuario(excluir.id); toast("Usuário excluído."); carregar(); } catch (e) { toast(mensagemErro(e), "error"); } }} />}
    </>
  );
}
