import { useMemo, useState, type FormEvent } from "react";
import { api } from "@api";
import type { Cortesia, CortesiaInput, Evento } from "../lib/types";
import { cpfValido, mascaraCpf, mascaraTelefone, mensagemErro, soDigitos } from "../lib/format";
import { useMe } from "../lib/session";
import { Btn, Field, Panel, useToast } from "../components/ui";

type Erros = Partial<Record<keyof CortesiaInput, string>>;

function validar(v: CortesiaInput): Erros {
  const e: Erros = {};
  if (v.nome.trim().length < 3) e.nome = "Informe o nome completo.";
  if (!soDigitos(v.cpf)) e.cpf = "Informe o CPF.";
  else if (!cpfValido(v.cpf)) e.cpf = "CPF inválido. Confira os 11 números.";
  if (v.telefone && soDigitos(v.telefone).length < 10) e.telefone = "Use DDD + número, ex.: (79) 99999-0000.";
  if (!v.evento_id) e.evento_id = "Selecione o evento.";
  if (!v.setor_id) e.setor_id = "Selecione o setor.";
  if (!v.autorizado_por.trim()) e.autorizado_por = "Informe quem autorizou.";
  return e;
}

export function CortesiaForm({ eventos, editando, onClose, onSaved }: {
  eventos: Evento[]; editando: Cortesia | null; onClose: () => void; onSaved: () => void;
}) {
  const { me } = useMe();
  const toast = useToast();
  const preso = me.papel !== "admin";
  const abertos = eventos.filter((e) => e.aberto || e.id === editando?.evento_id);
  const unico = abertos.length === 1 ? abertos[0].id : "";

  const [v, setV] = useState<CortesiaInput>(() => editando ? {
    nome: editando.nome, cpf: mascaraCpf(editando.cpf), telefone: mascaraTelefone(editando.telefone ?? ""),
    evento_id: editando.evento_id, setor_id: editando.setor_id,
    autorizado_por: editando.autorizado_por ?? "", solicitado_por: editando.solicitado_por ?? "",
  } : {
    nome: "", cpf: "", telefone: "",
    evento_id: me.evento_id ?? unico, setor_id: me.setor_id ?? "",
    autorizado_por: localStorage.getItem("cortesias.ultimoAutorizado") ?? "", solicitado_por: "",
  });
  const [erros, setErros] = useState<Erros>({});
  // "Solicitado por" já preenchido: só o Admin Master altera ou apaga
  const solicitadoTravado = !!editando?.solicitado_por?.trim() && !me.master;
  const [erroGeral, setErroGeral] = useState("");
  const [loading, setLoading] = useState(false);

  const setores = useMemo(() => eventos.find((e) => e.id === v.evento_id)?.setores ?? [], [eventos, v.evento_id]);
  const set = (k: keyof CortesiaInput, val: string) => {
    setV((o) => ({ ...o, [k]: val, ...(k === "evento_id" ? { setor_id: "" } : {}) }));
    if (erros[k]) setErros((e) => ({ ...e, [k]: undefined }));
    setErroGeral("");
  };
  const blur = (k: keyof CortesiaInput) => {
    setErros((e) => ({ ...e, [k]: validar(v)[k] }));
  };

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const es = validar(v);
    setErros(es);
    const primeiro = Object.keys(es)[0];
    if (primeiro) { document.getElementById(`f-${primeiro}`)?.focus(); return; }
    setLoading(true);
    try {
      if (editando) await api.editar(editando.id, v); else await api.cadastrar(v);
      try { localStorage.setItem("cortesias.ultimoAutorizado", v.autorizado_por.trim()); } catch { /* */ }
      toast(editando ? "Cortesia atualizada." : "Cortesia cadastrada.");
      onSaved();
      if (editando) onClose();
      else setV((o) => ({ ...o, nome: "", cpf: "", telefone: "", solicitado_por: "" })) /* pronto para o próximo */;
    } catch (err) {
      const msg = mensagemErro(err);
      if (/CPF/i.test(msg)) { setErros((x) => ({ ...x, cpf: msg })); document.getElementById("f-cpf")?.focus(); }
      else setErroGeral(msg);
    } finally { setLoading(false); }
  }

  const inv = (k: keyof CortesiaInput) => (erros[k] ? true : undefined);

  return (
    <Panel title={editando ? "Editar cortesia" : "Nova cortesia"} onClose={onClose} footer={<>
      <button className="btn" type="button" onClick={onClose}>Fechar</button>
      <Btn className="btn btn-primary" type="submit" form="form-cortesia" loading={loading}>
        {editando ? "Salvar alterações" : "Cadastrar cortesia"}
      </Btn>
    </>}>
      <form id="form-cortesia" onSubmit={salvar} noValidate className="grid">
        {erroGeral && <div className="form-alert" role="alert">{erroGeral}</div>}
        <Field label="Nome completo" req htmlFor="f-nome" error={erros.nome}>
          <input id="f-nome" className="input" value={v.nome} autoComplete="off" data-autofocus
            onChange={(e) => set("nome", e.target.value)} onBlur={() => blur("nome")} aria-invalid={inv("nome")} />
        </Field>
        <div className="grid grid-2">
          <Field label="CPF" req htmlFor="f-cpf" error={erros.cpf}>
            <input id="f-cpf" className="input mono" inputMode="numeric" placeholder="000.000.000-00" value={v.cpf}
              onChange={(e) => set("cpf", mascaraCpf(e.target.value))} onBlur={() => blur("cpf")} aria-invalid={inv("cpf")} />
          </Field>
          <Field label="Telefone" htmlFor="f-telefone" error={erros.telefone}>
            <input id="f-telefone" className="input" inputMode="tel" placeholder="(79) 99999-0000" value={v.telefone}
              onChange={(e) => set("telefone", mascaraTelefone(e.target.value))} onBlur={() => blur("telefone")} aria-invalid={inv("telefone")} />
          </Field>
        </div>
        <div className="grid grid-2">
          <Field label="Evento" req htmlFor="f-evento_id" error={erros.evento_id}>
            <select id="f-evento_id" className="select" value={v.evento_id} disabled={preso && !!me.evento_id}
              onChange={(e) => set("evento_id", e.target.value)} onBlur={() => blur("evento_id")} aria-invalid={inv("evento_id")}>
              <option value="">Selecione…</option>
              {abertos.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
            </select>
          </Field>
          <Field label="Setor" req htmlFor="f-setor_id" error={erros.setor_id}
            hint={!v.evento_id ? "Escolha o evento primeiro." : setores.length === 0 ? "Este evento ainda não tem setores." : undefined}>
            <select id="f-setor_id" className="select" value={v.setor_id} disabled={!v.evento_id || (preso && !!me.setor_id)}
              onChange={(e) => set("setor_id", e.target.value)} onBlur={() => blur("setor_id")} aria-invalid={inv("setor_id")}>
              <option value="">Selecione…</option>
              {setores.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
            </select>
          </Field>
        </div>
        <div className="grid grid-2">
          <Field label="Autorizado por" req htmlFor="f-autorizado_por" error={erros.autorizado_por}>
            <input id="f-autorizado_por" className="input" value={v.autorizado_por}
              onChange={(e) => set("autorizado_por", e.target.value)} onBlur={() => blur("autorizado_por")} aria-invalid={inv("autorizado_por")} />
          </Field>
          <Field label="Solicitado por" htmlFor="f-solicitado_por"
            hint={solicitadoTravado ? "Só o Admin Master pode alterar ou apagar." : editando?.solicitado_por && me.master ? "Apague o texto para deixar em branco." : undefined}>
            <input id="f-solicitado_por" className="input" value={v.solicitado_por} readOnly={solicitadoTravado} disabled={solicitadoTravado}
              onChange={(e) => set("solicitado_por", e.target.value)} />
          </Field>
        </div>
        {!editando && <p className="field-hint">Depois de salvar, o formulário continua aberto para o próximo cadastro.</p>}
      </form>
    </Panel>
  );
}
