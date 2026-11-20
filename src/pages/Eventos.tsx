import { useState, type FormEvent } from "react";
import { CalendarDays, Plus, Power, Tag, Trash2, X } from "lucide-react";
import { api } from "@api";
import type { Evento } from "../lib/types";
import { dataBR, hojeISO, mensagemErro } from "../lib/format";
import { useEventos } from "../lib/useEventos";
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
  const [confirmar, setConfirmar] = useState<null | "evento" | { id: string; nome: string }>(null);
  const passou = ev.data_evento < hojeISO();

  const run = async (fn: () => Promise<void>, ok: string) => {
    try { await fn(); toast(ok); onChange(); } catch (e) { toast(mensagemErro(e), "error"); }
  };

  return (
    <article className="card event-card">
      <div className="ev-head">
        <div><h3>{ev.nome}</h3><div className="ev-date"><CalendarDays size={13} style={{ verticalAlign: -2 }} /> {dataBR(ev.data_evento)}</div></div>
        <span className={`badge ${ev.aberto ? "badge-ok" : "badge-off"}`}>{ev.aberto ? "Ativo" : passou ? "Encerrado" : "Inativo"}</span>
      </div>
      <div>
        <div className="field-hint" style={{ marginBottom: 8 }}>Setores</div>
        <div className="chips">
          {ev.setores.length === 0 && <span className="field-hint">Nenhum setor ainda.</span>}
          {ev.setores.map((s) => (
            <span key={s.id} className="chip"><Tag size={12} /> {s.nome}
              <button aria-label={`Remover setor ${s.nome}`} onClick={() => setConfirmar({ id: s.id, nome: s.nome })}><X size={14} /></button></span>
          ))}
        </div>
      </div>
      <form className="inline-add" onSubmit={async (e) => {
        e.preventDefault(); if (!novo.trim()) return;
        setAdd(true); await run(() => api.adicionarSetor(ev.id, novo), `Setor "${novo.trim()}" adicionado.`); setNovo(""); setAdd(false);
      }}>
        <label className="sr-only" htmlFor={`ns-${ev.id}`}>Novo setor</label>
        <input id={`ns-${ev.id}`} className="input" placeholder="Novo setor…" value={novo} onChange={(e) => setNovo(e.target.value)} />
        <Btn className="btn" type="submit" loading={add} aria-label="Adicionar setor"><Plus size={18} /></Btn>
      </form>
      <div className="ev-foot">
        {!passou ? (
          <button className="btn" onClick={() => run(() => api.editarEvento(ev.id, { ativo: !ev.ativo }), ev.ativo ? "Evento desativado." : "Evento reativado.")}>
            <Power size={16} /> {ev.ativo ? "Desativar" : "Reativar"}
          </button>
        ) : <span className="field-hint">Disponível para consulta e relatórios.</span>}
        <button className="btn btn-ghost btn-danger" onClick={() => setConfirmar("evento")}><Trash2 size={16} /> Remover</button>
      </div>

      {confirmar === "evento" && <Confirm title={`Remover o evento "${ev.nome}"?`} text="Só é possível remover eventos sem cortesias cadastradas. Para encerrar um evento com cadastros, use Desativar."
        action="Remover evento" onClose={() => setConfirmar(null)} onConfirm={() => run(() => api.removerEvento(ev.id), "Evento removido.")} />}
      {confirmar && typeof confirmar === "object" && <Confirm title={`Remover o setor "${confirmar.nome}"?`} text="Setores com cortesias cadastradas não podem ser removidos."
        action="Remover setor" onClose={() => setConfirmar(null)} onConfirm={() => run(() => api.removerSetor(confirmar.id), "Setor removido.")} />}
    </article>
  );
}

export default function Eventos() {
  const { eventos, loading, erro, carregar } = useEventos();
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
      {criar && <NovoEvento onClose={() => setCriar(false)} onSaved={carregar} />}
    </>
  );
}
