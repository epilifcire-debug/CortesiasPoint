import { useCallback, useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";
import { api } from "@api";
import type { AuditoriaRow } from "../lib/types";
import { dataHoraBR, mensagemErro } from "../lib/format";
import { Btn, Empty, ErrorBox, SkeletonRows, useToast } from "../components/ui";

const POR = 50;
const cls = { INSERT: "badge-insert", UPDATE: "badge-update", DELETE: "badge-delete" } as const;

export default function Auditoria() {
  const [pagina, setPagina] = useState(1);
  const [d, setD] = useState<{ rows: AuditoriaRow[]; total: number } | null>(null);
  const [erro, setErro] = useState("");
  const [restaurando, setRestaurando] = useState<number | null>(null);
  const toast = useToast();
  const carregar = useCallback(async () => {
    setErro("");
    try { setD(await api.auditoria(pagina, POR)); } catch (e) { setErro(mensagemErro(e)); }
  }, [pagina]);
  useEffect(() => { carregar(); }, [carregar]);
  const paginas = d ? Math.max(1, Math.ceil(d.total / POR)) : 1;

  return (
    <>
      <div className="page-head"><div><h1>Auditoria</h1><p>Histórico de alterações em cortesias (somente administradores).</p></div></div>
      <section className="card card-pad">
        <h2 style={{ marginBottom: 8 }}>{d ? `${d.total} registro${d.total === 1 ? "" : "s"}` : "Carregando…"}</h2>
        {erro ? <ErrorBox msg={erro} onRetry={carregar} /> : (
          <div className="table-wrap"><table className="data stack">
            <thead><tr><th>Quando</th><th>Ação</th><th>Cortesia</th><th>Alteração</th><th>Alterado por</th><th className="num"><span className="sr-only">Ações</span></th></tr></thead>
            {!d ? <SkeletonRows cols={6} /> : (
              <tbody>{d.rows.map((a) => (
                <tr key={a.id}>
                  <td className="primary mono" style={{ fontWeight: 500 }}>{dataHoraBR(a.quando)}</td>
                  <td data-label="Ação"><span className={`badge ${cls[a.acao]}`}>{a.acao}</span></td>
                  <td data-label="Cortesia" className="strong">{a.pessoa_nome ?? "—"}</td>
                  <td data-label="Alteração">{a.alteracao}</td>
                  <td data-label="Alterado por">{a.alterado_por_nome ?? "—"}</td>
                  <td className="acts num">{a.restauravel && (
                    <Btn className="btn" loading={restaurando === a.id} onClick={async () => {
                      setRestaurando(a.id);
                      try { await api.restaurar(a.id); toast(`Cortesia de ${a.pessoa_nome ?? ""} restaurada.`); carregar(); }
                      catch (e) { toast(mensagemErro(e), "error"); } finally { setRestaurando(null); }
                    }}><RotateCcw size={16} /> Restaurar</Btn>)}</td>
                </tr>))}</tbody>
            )}
          </table>
          {d?.total === 0 && <Empty title="Nenhuma alteração registrada" text="Cada cadastro, conferência, edição ou exclusão de cortesia aparece aqui." />}
          </div>
        )}
        {d && d.total > POR && (
          <div className="pager"><span>Página {pagina} de {paginas}</span><div className="btns">
            <button className="btn" disabled={pagina <= 1} onClick={() => setPagina(pagina - 1)}>Anterior</button>
            <button className="btn" disabled={pagina >= paginas} onClick={() => setPagina(pagina + 1)}>Próxima</button></div></div>
        )}
      </section>
    </>
  );
}
