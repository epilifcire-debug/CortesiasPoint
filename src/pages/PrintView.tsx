import { createPortal } from "react-dom";
import type { Cortesia } from "../lib/types";
import { cpfImpressao, dataBR } from "../lib/format";

/** Lista de conferência impressa: CPF parcial (*.456.789-) e "✔ Conferido" no campo de assinatura. */
export function PrintView({ rows, titulo }: { rows: Cortesia[]; titulo: string }) {
  const eventos = [...new Set(rows.map((r) => r.evento))];
  return createPortal(
    <div className="print-view">
      <header>
        <img src={`${import.meta.env.BASE_URL}logo.png`} alt="" />
        <div>
          <h1>{titulo}</h1>
          <div>{eventos.join(" / ")}{rows[0] ? ` — ${dataBR(rows[0].data_evento)}` : ""} · Emitido em {new Date().toLocaleString("pt-BR")}</div>
        </div>
      </header>
      <table>
        <thead><tr><th>#</th><th>Nome</th><th>CPF</th><th>Evento</th><th>Setor</th><th>Autorizado por</th><th>Assinatura</th></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id}>
              <td>{i + 1}</td>
              <td>{r.nome}</td>
              <td>{cpfImpressao(r.cpf)}</td>
              <td>{r.evento}</td>
              <td>{r.setor}</td>
              <td>{r.autorizado_por ?? ""}</td>
              <td className="sig">{r.conferido ? <span className="ok">✔ Conferido</span> : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <footer>Total: {rows.length} · Conferidos: {rows.filter((r) => r.conferido).length} · Point do Ingresso · Cortesias</footer>
    </div>,
    document.body,
  );
}
