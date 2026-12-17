// Teste da fila offline com 200 cortesias: npx tsx tests/fila-offline.test.ts
// Simula navegador (localStorage, eventos) e um servidor falso; não toca no Supabase.
import assert from "node:assert/strict";

const store = new Map<string, string>();
const g = globalThis as Record<string, unknown>;
g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
g.window = { dispatchEvent: () => true, addEventListener() {}, removeEventListener() {} };
let online = false;
Object.defineProperty(globalThis, "navigator", { value: { get onLine() { return online; } }, configurable: true });

const off = await import("../src/lib/offline.ts");
import type { Api, Cortesia } from "../src/lib/types.ts";

// 200 cortesias em 2 áreas, metade já conferida
const cpf = (i: number) => String(10000000000 + i * 7919).slice(0, 11);
const rows = Array.from({ length: 200 }, (_, i) => ({
  id: `c${i}`, nome: `Pessoa ${String(i).padStart(3, "0")}`, cpf: cpf(i), evento_id: "ev", setor_id: i % 2 ? "s1" : "s2",
  setor: i % 2 ? "Área VIP" : "Arena", autorizado_por: "Teste", solicitado_por: null, conferido: i % 2 === 0, ativa: true,
})) as unknown as Cortesia[];

// servidor falso
const servidor = new Map(rows.map((r) => [r.id, { conferido: r.conferido, conferido_em: null as string | null }]));
let chamadas = 0, quedaNaChamada = -1;
const api = {
  async conferir(id: string, v: boolean) {
    chamadas++;
    if (chamadas === quedaNaChamada) throw new TypeError("Failed to fetch");
    if (id === "c199") throw new Error("Cortesia não encontrada."); // excluída no servidor
    servidor.set(id, { conferido: v, conferido_em: v ? new Date().toISOString() : null });
  },
  async estadoConferencia(id: string) { return servidor.get(id) ?? null; },
} as unknown as Api;

// 1) Preparar a reserva
let t = performance.now();
off.salvarReserva(off.montarReserva(rows, { id: "ev", nome: "Teste 200", data: "2026-12-20" }));
const kb = (store.get("cortesias.offline.reserva")!.length / 1024).toFixed(1);
assert.equal(off.lerReserva()!.itens.length, 200);
assert.ok(off.lerReserva()!.itens.every((i) => i.cpf.startsWith("*.")), "reserva só com CPF parcial");
console.log(`reserva: 200 itens, ${kb} KB, ${(performance.now() - t).toFixed(1)} ms`);

// 2) Sem internet: marca os 100 não conferidos, desmarca 10 conferidos, e muda de ideia em 5
t = performance.now();
for (let i = 1; i < 200; i += 2) off.conferirOffline(`c${i}`, true);
for (let i = 0; i < 20; i += 2) off.conferirOffline(`c${i}`, false);
for (let i = 1; i < 10; i += 2) off.conferirOffline(`c${i}`, false); // desfaz 5 marcações
console.log(`115 toques offline em ${(performance.now() - t).toFixed(1)} ms`);
assert.equal(off.lerFila().length, 110, "um item por pessoa (vale o último toque)");
assert.equal(off.lerReserva()!.itens.filter((i) => i.conferido).length, 100 - 10 + 100 - 5);

// 3) Busca local
assert.equal(off.buscarLocal(off.lerReserva()!.itens, "pessoa 05", "", "").length, 10);
assert.equal(off.buscarLocal(off.lerReserva()!.itens, cpf(42), "", "").length >= 1, true, "acha pelo CPF digitado inteiro");

// 4) Outro aparelho confere c0 depois do desmarcar offline → "conferido vence"
await new Promise((r) => setTimeout(r, 5));
servidor.set("c0", { conferido: true, conferido_em: new Date().toISOString() });

// 5) Sinal volta, mas cai de novo na 30ª chamada
online = true; quedaNaChamada = 30;
let r = await off.enviarFila(api);
console.log(`1ª tentativa: ${r.enviados} enviados, ${r.ignorados} ignorados, ${off.lerFila().length} na fila`);
assert.ok(off.lerFila().length >= 1, "o que falhou por rede continua na fila");

// 6) Sinal estável: termina de enviar
quedaNaChamada = -1;
r = await off.enviarFila(api);
console.log(`2ª tentativa: ${r.enviados} enviados, ${r.ignorados} ignorados, ${off.lerFila().length} na fila`);
assert.equal(off.lerFila().length, 0, "fila vazia");
assert.equal(servidor.get("c0")!.conferido, true, "desmarcar offline não desfaz conferência feita depois em outro aparelho");
assert.equal(servidor.get("c2")!.conferido, false, "desmarcar offline sem conflito vale");
assert.equal(servidor.get("c11")!.conferido, true, "marcação offline chegou");
assert.equal(servidor.get("c3")!.conferido, false, "mudou de ideia offline: vale o último toque");

// 7) Sair apaga reserva e fila
off.apagarReserva();
assert.equal(off.lerReserva(), null);
console.log("OK: todos os testes da fila passaram");
