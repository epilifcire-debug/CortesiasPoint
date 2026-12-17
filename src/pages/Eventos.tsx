import { useState, type FormEvent } from "react";
import { CalendarDays, Plus, Power, Tag, Trash2, X , Archive, ArchiveRestore, Eraser } from "lucide-react";
import { api } from "@api";
import type { Evento } from "../lib/types";
import { dataBR, hojeISO, mensagemErro } from "../lib/format";
import { useEventos } from "../lib/useEventos";
import { useMe } from "../lib/session";
import { Btn, Confirm, Empty, ErrorBox, Field, Panel, useToast } from "../components/ui";

function NovoEvento({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [nome, setNome] = useState("");
  const [data, setData] = useState("");
  const [setores, setSetores] = useState("Área VIP\nArena");
  const [erros, setErros] = useState<{ nome?: string; data?: string; geral?: string }>({});
  const [loading, setLoading] = useState(false);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const es: typeof erros = {};
    if (nome.trim().length < 2) es.nome = "Informe o nome do evento.";
    if (!data) es.data = "Informe a data do evento.";
    else if (data < hojeISO()) es.data = "A data já passou; o evento nasceria inativo.";
    setErros(es);
    if (Object.keys(es).length) return;
    setLoading(true);
    try { await api.criarEvento(nome, data, setores.split(/\n|,/)); toast("Evento criado."); onSaved(); onClose(); }
    catch (err) { setErros({ geral: mensagemErro(err) }); } finally { setLoading(false); }
  }

  return (
    <Panel title="Criar evento" onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>Cancelar</button>
      <Btn className="btn btn-primary" type="submit" form="f-ev" loading={loading}>Criar evento</Btn></>}>
      <form id="f-ev" className="grid" onSubmit={salvar} noValidate>
        {erros.geral && <div className="form-alert" role="alert">{erros.geral}</div>}
        <Field label="Nome do evento" req htmlFor="ev-n" error={erros.nome}>
          <input id="ev-n" className="input" value={nome} data-autofocus onChange={(e) => { setNome(e.target.value); setErros({}); }} aria-invalid={erros.nome ? true : undefined} />
        </Field>
        <Field label="Data do evento" req htmlFor="ev-d" error={erros.data} hint="Depois desta data o evento fica inativo e só aceita consulta.">
          <input id="ev-d" className="input" type="date" min={hojeISO()} value={data} onChange={(e) => { setData(e.target.value); setErros({}); }} aria-invalid={erros.data ? true : undefined} />
        </Field>
        <Field label="Setores" htmlFor="ev-s" hint="Um por linha. Dá para adicionar ou remover depois.">
          <textarea id="ev-s" className="input" style={{ minHeight: 120, paddingTop: 10 }} value={setores} onChange={(e) => setSetores(e.target.value)} />
        </Field>
      </form>
    </Panel>
  );
}

function CardEvento({ ev, onChange }: { ev: Evento; onChange: () => void }) {
  const toast = useToast();
  const [novo, setNovo] = useState("");
  const [add, setAdd] = useState(false);
  const [confirmar, setConfirmar] = useState<null | "evento" | "arquivar" | "limpar" | { id: string; nome: string }>(null);
  const passou = ev.data_evento < hojeISO();
  const { me } = useMe();

  const run = async (fn: () => Promise<void>, ok: string) => {
    try { await fn(); toast(ok); onChange(); } catch (e) { toast(mensagemErro(e), "error"); }
  };

  return (
    <article className="card event-card">
      <div className="ev-head">
        <div><h3>{ev.nome}</h3><div className="ev-date"><CalendarDays size={13} style={{ verticalAlign: -2 }} /> {dataBR(ev.data_evento)}{ev.limpo_em && <> · dados limpos em {dataBR(ev.limpo_em)}</>}</div></div>
        <span className={`badge ${ev.aberto ? "badge-ok" : "badge-off"}`}>{ev.arquivado ? "Arquivado" : ev.aberto ? "Ativo" : passou ? "Encerrado" : "Inativo"}</span>
      </div>
      <div>
        <div className="field-hint" style={{ marginBottom: 8 }}>Setores</div>
        <div className="chips">
          {ev.setores.length === 0 && <span className="field-hint">Nenhum setor ainda.</span>}
          {ev.setores.map((s) => (
            <span key={s.id} className="chip"><Tag size={12} /> {s.nome}
              {!ev.arquivado && <button aria-label={`Remover setor ${s.nome}`} onClick={() => setConfirmar({ id: s.id, nome: s.nome })}><X size={14} /></button>}</span>
          ))}
        </div>
      </div>
      {!ev.arquivado && <form className="inline-add" onSubmit={async (e) => {
        e.preventDefault(); if (!novo.trim()) return;
        setAdd(true); await run(() => api.adicionarSetor(ev.id, novo), `Setor "${novo.trim()}" adicionado.`); setNovo(""); setAdd(false);
      }}>
        <label className="sr-only" htmlFor={`ns-${ev.id}`}>Novo setor</label>
        <input id={`ns-${ev.id}`} className="input" placeholder="Novo setor…" value={novo} onChange={(e) => setNovo(e.target.value)} />
        <Btn className="btn" type="submit" loading={add} aria-label="Adicionar setor"><Plus size={18} /></Btn>
      </form>}
      {ev.arquivado ? (
        <div className="ev-foot">
          <button className="btn" onClick={() => run(() => api.arquivarEvento(ev.id, false), "Evento desarquivado.")}><ArchiveRestore size={16} /> Desarquivar</button>
          {ev.limpo_em
            ? <button className="btn btn-ghost btn-danger" onClick={() => setConfirmar("evento")}><Trash2 size={16} /> Remover</button>
            : me.master && <button className="btn btn-ghost btn-danger" onClick={() => setConfirmar("limpar")}><Eraser size={16} /> Limpar dados</button>}
        </div>
      ) : <div className="ev-foot">
        {!passou ? (
          <button className="btn" onClick={() => run(() => api.editarEvento(ev.id, { ativo: !ev.ativo }), ev.ativo ? "Evento desativado." : "Evento reativado.")}>
            <Power size={16} /> {ev.ativo ? "Desativar" : "Reativar"}
          </button>
        ) : null}
        <button className="btn" onClick={() => setConfirmar("arquivar")}><Archive size={16} /> Arquivar dados</button>
        <button className="btn btn-ghost btn-danger" onClick={() => setConfirmar("evento")}><Trash2 size={16} /> Remover</button>
      </div>}

      {confirmar === "arquivar" && <Confirm title={`Arquivar "${ev.nome}"?`} text="O evento e as cortesias dele somem da lista, dos filtros, do relatório, da impressão e do Excel. Os dados continuam guardados e dá para desarquivar."
        action="Arquivar evento" onClose={() => setConfirmar(null)} onConfirm={() => run(() => api.arquivarEvento(ev.id, true), "Evento arquivado.")} />}
      {confirmar === "limpar" && <Confirm title={`Limpar os dados de "${ev.nome}"?`} text="Apaga todas as cortesias deste evento, o histórico delas na auditoria e os dados das pessoas (nome, CPF, telefone) que não têm cortesia em outro evento. O evento continua arquivado, vazio. Não dá para desfazer."
        action="Limpar dados" onClose={() => setConfirmar(null)} onConfirm={async () => {
          try { const n = await api.limparEvento(ev.id); toast(`Dados limpos: ${n} cortesia(s) apagada(s).`); onChange(); }
          catch (e) { toast(mensagemErro(e), "error"); }
        }} />}

      {confirmar === "evento" && <Confirm title={`Remover o evento "${ev.nome}"?`} text="Só é possível remover eventos sem cortesias cadastradas. Para encerrar um evento com cadastros, use Desativar."
        action="Remover evento" onClose={() => setConfirmar(null)} onConfirm={() => run(() => api.removerEvento(ev.id), "Evento removido.")} />}
      {confirmar && typeof confirmar === "object" && <Confirm title={`Remover o setor "${confirmar.nome}"?`} text="Setores com cortesias cadastradas não podem ser removidos."
        action="Remover setor" onClose={() => setConfirmar(null)} onConfirm={() => run(() => api.removerSetor(confirmar.id), "Setor removido.")} />}
    </article>
  );
}

export default function Eventos() {
  const { eventos: todos, loading, erro, carregar } = useEventos(true);
  const eventos = todos.filter((e) => !e.arquivado);
  const arquivados = todos.filter((e) => e.arquivado);
  const [criar, setCriar] = useState(false);
  return (
    <>
      <div className="page-head">
        <div><h1>Eventos</h1><p>Gerencie eventos e seus setores.</p></div>
        <div className="page-actions"><button className="btn btn-primary" onClick={() => setCriar(true)}><Plus size={18} /> Criar evento</button></div>
      </div>
      {erro ? <ErrorBox msg={erro} onRetry={carregar} /> :
        !loading && eventos.length === 0 ? <div className="card"><Empty title="Nenhum evento criado" text="Crie o evento e seus setores para liberar o cadastro de cortesias."
          action={<button className="btn btn-primary" onClick={() => setCriar(true)}><Plus size={18} /> Criar evento</button>} /></div> :
          <div className="events-grid">{eventos.map((ev) => <CardEvento key={ev.id} ev={ev} onChange={carregar} />)}</div>}
      {arquivados.length > 0 && (
        <details className="arquivados">
          <summary>Arquivados ({arquivados.length})</summary>
          <div className="events-grid">{arquivados.map((ev) => <CardEvento key={ev.id} ev={ev} onChange={carregar} />)}</div>
        </details>
      )}
      {criar && <NovoEvento onClose={() => setCriar(false)} onSaved={carregar} />}
    </>
  );
}
