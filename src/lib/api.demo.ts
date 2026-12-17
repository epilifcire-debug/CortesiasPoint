// MODO DEMONSTRAÇÃO — usado só no preview navegável (build --mode demo).
// Dados fictícios em memória, nunca chegam ao Supabase. O app real usa api.ts.
import { cpfImpressao, cpfValido, hojeISO, soDigitos } from "./format";
import type { Api, AuditoriaRow, Cortesia, Evento, Filtros, Me, Ordem, Setor, UsuarioRow } from "./types";

const wait = (ms = 250) => new Promise((r) => setTimeout(r, ms));
const uid = () => Math.random().toString(36).slice(2, 10);
const addDias = (n: number) => { const d = new Date(hojeISO() + "T12:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

function gerarCpf(seed: number) {
  const b = String(100000000 + ((seed * 7919) % 899999999)).slice(0, 9).split("").map(Number);
  const dv = (arr: number[]) => { const n = arr.length + 1; const s = arr.reduce((a, x, i) => a + x * (n - i), 0); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  const d1 = dv(b); const d2 = dv([...b, d1]);
  return [...b, d1, d2].join("");
}

const eventos: Omit<Evento, "setores" | "aberto">[] = [
  { id: "ev1", nome: "Ensaio de Verão", data_evento: addDias(5), ativo: true },
  { id: "ev2", nome: "Festival de Inverno", data_evento: addDias(-20), ativo: false },
];
const setores: Setor[] = [
  { id: "s1", evento_id: "ev1", nome: "Área VIP" }, { id: "s2", evento_id: "ev1", nome: "Lounge" },
  { id: "s3", evento_id: "ev1", nome: "Arena" }, { id: "s4", evento_id: "ev2", nome: "Camarote" },
  { id: "s5", evento_id: "ev2", nome: "Front Stage" },
];
const usuarios: UsuarioRow[] = [
  { id: "u1", nome: "Administrador", email: "administrador@pointdoingresso.local", ativo: true, papel: "admin", evento_id: null, setor_id: null, evento: null, setor: null, pode_cadastrar: true, pode_editar: true, pode_excluir: true },
  { id: "u2", nome: "Leitura Área VIP", email: "leitura.vip@exemplo.com", ativo: true, papel: "usuario", evento_id: "ev1", setor_id: "s1", evento: "Ensaio de Verão", setor: "Área VIP", pode_cadastrar: true, pode_editar: false, pode_excluir: false },
  { id: "u3", nome: "Leitura Arena", email: "leitura.arena@exemplo.com", ativo: false, papel: "usuario", evento_id: "ev1", setor_id: "s3", evento: "Ensaio de Verão", setor: "Arena", pode_cadastrar: true, pode_editar: false, pode_excluir: false },
];

const nomes = ["Ana Exemplo Souza", "Bruno Teste Lima", "Carla Modelo Dias", "Daniel Fictício Rocha", "Elisa Demo Santos", "Fábio Amostra Melo", "Gabriela Exemplo Reis", "Hugo Teste Barros", "Isabela Modelo Nunes", "João Fictício Prado", "Karina Demo Costa", "Lucas Amostra Viana", "Marina Exemplo Alves", "Nicolas Teste Freitas", "Olívia Modelo Pires", "Paulo Fictício Ramos", "Quésia Demo Farias", "Rafael Amostra Teles", "Sabrina Exemplo Lopes", "Tiago Teste Moura", "Úrsula Modelo Brito", "Vitor Fictício Sales", "Wanda Demo Cunha", "Yuri Amostra Matos"];
const autorizadores = ["Fabiano", "Mauricio", "André"];
const solicitantes = ["Imprensa", "Patrocínio", "Produção", null];

type Row = Omit<Cortesia, "evento" | "data_evento" | "setor" | "status" | "cpf_impressao" | "excluida_por_nome"> & { excluida_por_nome?: string | null };
let cortesias: Row[] = nomes.map((nome, i) => {
  const s = setores[i % 5];
  return {
    id: `c${i}`, nome, cpf: gerarCpf(i + 3), telefone: `7999${String(1000000 + i * 3711).slice(0, 7)}`,
    evento_id: s.evento_id, setor_id: s.id, autorizado_por: autorizadores[i % 3], solicitado_por: solicitantes[i % 4],
    conferido: i % 3 !== 0, conferido_em: null, data_cadastro: new Date(Date.now() - i * 3600e3).toISOString(),
    usuario_responsavel: i % 2 ? "Administrador" : "Leitura Área VIP",
    ativa: i !== 7, excluida_em: i === 7 ? new Date().toISOString() : null, excluida_por_nome: i === 7 ? "Administrador" : null,
  };
});
const audit: AuditoriaRow[] = cortesias.slice(0, 12).map((c, i) => ({
  id: 100 - i, quando: new Date(Date.now() - i * 900e3).toISOString(), acao: i % 4 === 0 ? "INSERT" : "UPDATE",
  pessoa_nome: c.nome, alteracao: i % 4 === 0 ? "Cortesia cadastrada" : i % 2 ? "Marcada como conferida" : "Desmarcada como conferida",
  alterado_por_nome: i % 2 ? "Administrador" : "Leitura Área VIP", restauravel: false,
}));

let logado = false;
let me: Me = { id: "u1", nome: "Administrador", email: "administrador@pointdoingresso.local", papel: "admin", master: true, evento_id: null, setor_id: null, pode_cadastrar: true, pode_editar: true, pode_excluir: true, foto_url: null };
const listeners = new Set<(l: boolean) => void>();

const aberto = (id: string) => { const e = eventos.find((x) => x.id === id)!; return e.ativo && e.data_evento >= hojeISO(); };
const view = (r: Row): Cortesia => {
  const e = eventos.find((x) => x.id === r.evento_id)!; const s = setores.find((x) => x.id === r.setor_id)!;
  return { ...r, excluida_por_nome: r.excluida_por_nome ?? null, evento: e.nome, data_evento: e.data_evento, setor: s.nome, cpf_impressao: cpfImpressao(r.cpf), status: r.conferido ? "Conferido" : "Não conferido" };
};
const noEscopo = (r: Row) => me.papel === "admin" || (r.evento_id === me.evento_id && (!me.setor_id || r.setor_id === me.setor_id));
const log = (acao: AuditoriaRow["acao"], nome: string, alteracao: string) =>
  audit.unshift({ id: Date.now(), quando: new Date().toISOString(), acao, pessoa_nome: nome, alteracao, alterado_por_nome: me.nome, restauravel: false });

function filtrar(f: Filtros, ordem: Ordem, asc: boolean) {
  const cpf = soDigitos(f.cpf ?? "");
  const has = (v: string | null, q?: string) => !q?.trim() || (v ?? "").toLowerCase().includes(q.trim().toLowerCase());
  return cortesias.filter(noEscopo).map(view).filter((c) =>
    (f.evento_id ? c.evento_id === f.evento_id : !eventos.find((e) => e.id === c.evento_id)?.arquivado) && (!f.setor_id || c.setor_id === f.setor_id) &&
    has(c.nome, f.nome) && (!cpf || c.cpf.includes(cpf)) && has(c.autorizado_por, f.autorizado_por) &&
    has(c.solicitado_por, f.solicitado_por) && (!f.conferido || (f.conferido === "sim") === c.conferido) &&
    (f.situacao === "todas" || (f.situacao === "excluidas" ? !c.ativa : c.ativa)),
  ).sort((a, b) => {
    const va = String(a[ordem] ?? ""), vb = String(b[ordem] ?? "");
    return (asc ? 1 : -1) * va.localeCompare(vb, "pt-BR") || a.nome.localeCompare(b.nome, "pt-BR");
  });
}

export const api: Api = {
  modoDemo: true,
  async entrar(login, senha) {
    await wait(400);
    if (!login.trim() || !senha) throw new Error("Usuário ou senha incorretos.");
    // no preview: "leitura" entra como usuário comum para mostrar o escopo restrito
    if (/leitura/i.test(login)) me = { ...me, id: "u2", nome: "Leitura Área VIP", email: "leitura.vip@exemplo.com", papel: "usuario", master: false, evento_id: "ev1", setor_id: "s1", pode_editar: false, pode_excluir: false };
    else me = { ...me, id: "u1", nome: "Administrador", email: "administrador@pointdoingresso.local", papel: "admin", master: true, evento_id: null, setor_id: null, pode_editar: true, pode_excluir: true };
    logado = true; listeners.forEach((l) => l(true));
  },
  async sair() { logado = false; listeners.forEach((l) => l(false)); },
  async sessaoAtiva() { return logado; },
  aoMudarSessao(cb) { listeners.add(cb); return () => listeners.delete(cb); },
  async me() { await wait(100); return me; },

  async eventos() {
    await wait();
    return eventos.filter((e) => me.papel === "admin" || e.id === me.evento_id)
      .map((e) => ({ ...e, aberto: aberto(e.id), setores: setores.filter((s) => s.evento_id === e.id && (me.papel === "admin" || !me.setor_id || s.id === me.setor_id)) }))
      .sort((a, b) => b.data_evento.localeCompare(a.data_evento));
  },
  async criarEvento(nome, data, ss) {
    await wait(); const id = uid(); eventos.push({ id, nome, data_evento: data, ativo: true });
    ss.filter(Boolean).forEach((n) => setores.push({ id: uid(), evento_id: id, nome: n.trim() }));
  },
  async editarEvento(id, patch) { await wait(); Object.assign(eventos.find((e) => e.id === id)!, patch); },
  async arquivarEvento(id, arquivar) { await wait(); Object.assign(eventos.find((e) => e.id === id)!, { arquivado: arquivar }); },
  async comparativo() {
    await wait();
    return eventos.map((e) => {
      const cs = cortesias.filter((c) => c.evento_id === e.id && c.ativa);
      const setoresEv = setores.filter((s) => s.evento_id === e.id).map((s) => {
        const d = cs.filter((c) => c.setor_id === s.id);
        return { setor: s.nome, total: d.length, conferidos: d.filter((c) => c.conferido).length };
      }).filter((s) => s.total);
      return { id: e.id, nome: e.nome, data_evento: e.data_evento, arquivado: !!(e as { arquivado?: boolean }).arquivado,
        limpo_em: (e as { limpo_em?: string }).limpo_em ?? null, total: cs.length, conferidos: cs.filter((c) => c.conferido).length, setores: setoresEv };
    }).sort((a, b) => b.data_evento.localeCompare(a.data_evento));
  },
  async limparEvento(id) {
    await wait(); const n = cortesias.filter((c) => c.evento_id === id).length;
    cortesias = cortesias.filter((c) => c.evento_id !== id);
    Object.assign(eventos.find((e) => e.id === id)!, { limpo_em: new Date().toISOString() });
    return n;
  },

  async removerEvento(id) {
    await wait();
    if (cortesias.some((c) => c.evento_id === id)) throw new Error("Não é possível remover: existem cortesias ligadas a este item.");
    eventos.splice(eventos.findIndex((e) => e.id === id), 1);
  },
  async adicionarSetor(evento_id, nome) {
    await wait(150);
    if (setores.some((s) => s.evento_id === evento_id && s.nome.toLowerCase() === nome.trim().toLowerCase())) throw new Error("Este setor já existe no evento.");
    setores.push({ id: uid(), evento_id, nome: nome.trim() });
  },
  async removerSetor(id) {
    await wait(150);
    if (cortesias.some((c) => c.setor_id === id)) throw new Error("Não é possível remover: existem cortesias ligadas a este item.");
    setores.splice(setores.findIndex((s) => s.id === id), 1);
  },

  async cortesias(f, ordem, asc, pagina, por) {
    await wait(); const all = filtrar(f, ordem, asc);
    return { rows: all.slice((pagina - 1) * por, pagina * por), total: all.length };
  },
  async todasCortesias(f, ordem = "nome", asc = true) { await wait(); return filtrar(f, ordem, asc); },
  async cadastrar(c) {
    await wait(400);
    const cpf = soDigitos(c.cpf);
    if (!cpfValido(cpf)) throw new Error("CPF inválido. Confira os números digitados.");
    if (!aberto(c.evento_id)) throw new Error("Este evento está inativo e não aceita novos cadastros.");
    const mesmo = cortesias.find((x) => x.cpf === cpf);
    if (mesmo && mesmo.evento_id === c.evento_id) throw new Error(mesmo.ativa ? "Este CPF já possui uma cortesia cadastrada." : "Este CPF tem uma cortesia excluída neste evento. Reative-a em Situação → Excluídas.");
    if (mesmo && mesmo.nome.toLowerCase() !== c.nome.trim().toLowerCase()) throw new Error(`Este CPF já está cadastrado para outra pessoa (${mesmo.nome}).`);
    const row: Row = { ativa: true, excluida_em: null, id: uid(), nome: c.nome.trim(), cpf, telefone: soDigitos(c.telefone) || null, evento_id: c.evento_id, setor_id: c.setor_id, autorizado_por: c.autorizado_por || null, solicitado_por: c.solicitado_por || null, conferido: false, conferido_em: null, data_cadastro: new Date().toISOString(), usuario_responsavel: me.nome };
    cortesias = [row, ...cortesias]; log("INSERT", row.nome, "Cortesia cadastrada");
  },
  async editar(id, c) {
    await wait(400); const r = cortesias.find((x) => x.id === id)!; const cpf = soDigitos(c.cpf);
    if (!cpfValido(cpf)) throw new Error("CPF inválido. Confira os números digitados.");
    if (cortesias.some((x) => x.id !== id && x.cpf === cpf && x.evento_id === c.evento_id)) throw new Error("Este CPF já possui uma cortesia cadastrada.");
    Object.assign(r, { nome: c.nome.trim(), cpf, telefone: soDigitos(c.telefone) || null, evento_id: c.evento_id, setor_id: c.setor_id, autorizado_por: c.autorizado_por || null, solicitado_por: c.solicitado_por || null });
    log("UPDATE", r.nome, "Dados alterados");
  },
  async estadoConferencia(id) { const r = cortesias.find((x) => x.id === id); return r ? { conferido: r.conferido, conferido_em: r.conferido_em } : null; },
  async conferir(id, v) {
    await wait(150); const r = cortesias.find((x) => x.id === id)!;
    if (!aberto(r.evento_id) && me.papel !== "admin") throw new Error("Este evento está inativo e só pode ser consultado.");
    r.conferido = v; r.conferido_em = v ? new Date().toISOString() : null;
    log("UPDATE", r.nome, v ? "Marcada como conferida" : "Desmarcada como conferida");
  },
  async excluir(id) {
    await wait(); const r = cortesias.find((x) => x.id === id)!;
    Object.assign(r, { ativa: false, excluida_em: new Date().toISOString(), excluida_por_nome: me.nome }); log("DELETE", r.nome, "Cortesia excluída");
  },
  async reativar(id) {
    await wait(); const r = cortesias.find((x) => x.id === id)!;
    Object.assign(r, { ativa: true, excluida_em: null, excluida_por_nome: null }); log("UPDATE", r.nome, "Cortesia reativada");
  },
  async restaurar() { await wait(); },

  async usuarios() { await wait(); return usuarios.map((u) => ({ ...u, evento: eventos.find((e) => e.id === u.evento_id)?.nome ?? null, setor: setores.find((s) => s.id === u.setor_id)?.nome ?? null })); },
  async salvarUsuario(id, u) {
    await wait(400);
    if (id) Object.assign(usuarios.find((x) => x.id === id)!, u);
    else {
      if (!u.senha || u.senha.length < 8) throw new Error("A senha precisa ter pelo menos 8 caracteres.");
      const login = u.login!.includes("@") ? u.login! : `${u.login}@pointdoingresso.local`;
      usuarios.push({ ...u, id: uid(), email: login, evento: null, setor: null } as UsuarioRow);
    }
  },
  async trocarSenhaUsuario(_id, senha) { await wait(); if (senha.length < 8) throw new Error("A senha precisa ter pelo menos 8 caracteres."); },
  async excluirUsuario(id) { await wait(); if (id === me.id) throw new Error("Você não pode excluir a si mesmo."); usuarios.splice(usuarios.findIndex((u) => u.id === id), 1); },

  async auditoria(pagina, por) { await wait(); return { rows: audit.slice((pagina - 1) * por, pagina * por), total: audit.length }; },
  async salvarPerfil(nome) { await wait(); me = { ...me, nome }; },
  async trocarMinhaSenha(senha) { await wait(); if (senha.length < 8) throw new Error("A senha precisa ter pelo menos 8 caracteres."); },
  async enviarFoto(file) { await wait(); me = { ...me, foto_url: URL.createObjectURL(file) }; },
};
