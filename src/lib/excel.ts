import type { Cortesia } from "./types";
import { dataHoraBR, mascaraCpf, mascaraTelefone } from "./format";

/** Planilha pronta para conferência e envio por e-mail (.xlsx). Carregada sob demanda. */
export async function exportarExcel(rows: Cortesia[]) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Point do Ingresso · Cortesias";
  const ws = wb.addWorksheet("Cortesias", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = [
    { header: "Nome", key: "nome", width: 36 },
    { header: "CPF", key: "cpf", width: 17 },
    { header: "Evento", key: "evento", width: 26 },
    { header: "Setor", key: "setor", width: 16 },
    { header: "Telefone", key: "telefone", width: 17 },
    { header: "Data do cadastro", key: "data", width: 20 },
    { header: "Usuário responsável", key: "usuario", width: 22 },
    { header: "Status", key: "status", width: 15 },
  ];
  rows.forEach((r) => ws.addRow({
    nome: r.nome, cpf: mascaraCpf(r.cpf), evento: r.evento, setor: r.setor,
    telefone: r.telefone ? mascaraTelefone(r.telefone) : "", data: dataHoraBR(r.data_cadastro),
    usuario: r.usuario_responsavel ?? "", status: r.conferido ? "Conferido" : "Não Conferido",
  }));
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: "FFFFFFFF" } };
  head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF4B2E83" } };
  head.height = 22;
  ws.autoFilter = { from: "A1", to: "H1" };
  ws.getColumn("status").eachCell((c, n) => {
    if (n > 1) c.font = { color: { argb: c.value === "Conferido" ? "FF1E8A69" : "FFB45F00" }, bold: true };
  });
  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `cortesias_${new Date().toISOString().slice(0, 10)}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
