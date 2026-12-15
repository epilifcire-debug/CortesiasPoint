// Copiado de efcsys-skills/skills/efeitos-site/transicoes-login.js (tipado). Point Cortesias usa "iris".
// Transições de login EFCsys: troca entrar ↔ criar conta dentro do card e entrada no painel em tela cheia.
// Sem dependência. Cada app usa um tipo diferente (tabela em SKILL.md → "Transições de login").
//   await transicaoTroca(card, { tipo: "cortina", onMeio: () => setMode("signup") })
//   await transicaoTela("cortina", () => navigate({ to: "/app" }))
// Tipos: onda, cortina, persiana, iris, virar (virar só no card; em tela cheia vira iris).
// Cores: --transicao (corpo) e --transicao-borda (filete) no card ou num ancestral.

export const TIPOS = ["onda", "cortina", "persiana", "iris", "virar"] as const;
export type Tipo = (typeof TIPOS)[number];
type Origem = { x: number | string; y: number | string };
type Est = { spread: number; oa: number[]; ob: number[]; origem: Origem };

const clamp = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

// Onda: 32 faixas com atraso em seno de fase sorteada (borda curva diferente a cada troca).
export function rowOffsets(n = 32) {
  const a = Math.random() * Math.PI * 2;
  const raw = Array.from({ length: n }, (_, i: number) => Math.sin(a + i * 0.1));
  const lo = Math.min(...raw), hi = Math.max(...raw);
  return raw.map((v) => (hi === lo ? 0.5 : (v - lo) / (hi - lo)));
}

// Borda vertical feita de faixas: cada faixa i entra com atraso off[i]. step=true deixa as faixas retas (persiana).
function faixas(ta: number, tb: number, oa: number[], ob: number[], spread: number, step: boolean) {
  const n = oa.length, x = (p: number, off: number) => 106 - 112 * ease(clamp((p - off * spread) / (1 - spread)));
  const a = clamp(ta * 2), b = clamp(tb * 2 - 1), ida: string[] = [], volta: string[] = [];
  for (let i = 0; i < n; i++) {
    const y0 = (step ? i / n : i / (n - 1)) * 102 - 1, y1 = step ? ((i + 1) / n) * 102 - 1 : y0;
    const xa = x(a, oa[i]).toFixed(2), xb = x(b, ob[i]).toFixed(2);
    ida.push(`${xa}% ${y0.toFixed(2)}%`, `${xa}% ${y1.toFixed(2)}%`);
    volta.unshift(`${xb}% ${y1.toFixed(2)}%`, `${xb}% ${y0.toFixed(2)}%`);
  }
  return `polygon(${ida.concat(volta).join(",")})`;
}

// Cortina: uma reta inclinada varre da direita para a esquerda e volta a abrir no mesmo sentido.
function cortina(ta: number, tb: number) {
  const L = (p: number) => 125 - 150 * ease(clamp(p));
  const a = L(ta * 2), b = L(tb * 2 - 1);
  return `polygon(${a}% -1%,${b}% -1%,${b + 25}% 101%,${a + 25}% 101%)`;
}

// Íris: círculo abre a partir da origem (botão clicado) e fecha no centro revelando a tela nova.
function iris(t: number, o: Origem) {
  if (t <= 0.5) return `circle(${(150 * ease(clamp(t * 2))).toFixed(2)}% at ${o.x}% ${o.y}%)`;
  return `circle(${(150 * (1 - ease(clamp(t * 2 - 1)))).toFixed(2)}% at 50% 50%)`;
}

function forma(tipo: Tipo, t: number, d: number, est: Est) {
  if (tipo === "cortina") return cortina(t + d, t - d);
  if (tipo === "iris") return iris(t + (d ? (t <= 0.5 ? 0.01 : -0.01) : 0), est.origem);
  if (tipo === "persiana") d = 0; // faixas retas: o filete viraria blocos soltos
  return faixas(t + d, t - d, est.oa, est.ob, est.spread, tipo === "persiana");
}

function camada(raiz: HTMLElement, cls: string, cor: string, z: number) {
  const el = document.createElement("div");
  el.className = cls;
  el.setAttribute("aria-hidden", "true");
  el.style.cssText = `position:absolute;inset:0;z-index:${z};pointer-events:none;background:var(${cor});clip-path:polygon(110% 0,110% 0,110% 100%,110% 100%)`;
  raiz.appendChild(el);
  return el;
}

// Origem da íris em % do card: um evento de clique, {x,y} em %, ou o centro.
function origemDe(card: HTMLElement, origem?: Origem | MouseEvent): Origem {
  if (origem && "clientX" in origem) {
    const r = card.getBoundingClientRect();
    return { x: (((origem.clientX - r.left) / r.width) * 100).toFixed(1), y: (((origem.clientY - r.top) / r.height) * 100).toFixed(1) };
  }
  return origem || { x: 50, y: 50 };
}

// Virar: o card gira até ficar de lado, troca o conteúdo e termina o giro (ideia do flip-invite-ticket do Originkit).
function virar(card: HTMLElement, onMeio: () => unknown, duracao: number) {
  const meia = duracao / 2, opts: KeyframeAnimationOptions = { duration: meia, easing: "cubic-bezier(.55,0,.75,.2)", fill: "forwards" };
  return card.animate([{ transform: "perspective(1400px) rotateY(0)" }, { transform: "perspective(1400px) rotateY(90deg)" }], opts).finished
    .then(() => onMeio())
    .then(() => card.animate([{ transform: "perspective(1400px) rotateY(-90deg)" }, { transform: "perspective(1400px) rotateY(0)" }], { ...opts, easing: "cubic-bezier(.25,.8,.45,1)" }).finished)
    .then(() => { card.getAnimations().forEach((x) => x.cancel()); return true; });
}

/**
 * Troca o conteúdo do card com a transição escolhida. onMeio roda com o card todo coberto;
 * se devolver uma Promise, a transição espera coberta. Com prefers-reduced-motion, só chama onMeio.
 * Uma segunda chamada durante a transição é ignorada (resolve false).
 */
export function transicaoTroca(card: HTMLElement, { tipo = "onda", onMeio = () => {}, duracao, origem, spread = 0.38 }: {
  tipo?: Tipo; onMeio?: () => unknown; duracao?: number; origem?: Origem | MouseEvent; spread?: number;
} = {}): Promise<boolean> {
  if (card.dataset.transicao) return Promise.resolve(false);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return Promise.resolve(onMeio()).then(() => true);
  if (!TIPOS.includes(tipo)) tipo = "onda";
  card.dataset.transicao = tipo;
  const fim = () => { delete card.dataset.transicao; return true; };
  if (tipo === "virar") return virar(card, onMeio, duracao || 900).finally(fim);

  duracao = duracao || (tipo === "persiana" ? 1200 : 1300);
  const n = tipo === "persiana" ? 7 : 32;
  const lin = Array.from({ length: n }, (_, i) => i / (n - 1));
  const est: Est = {
    spread: tipo === "persiana" ? 0.5 : spread,
    oa: tipo === "persiana" ? lin : rowOffsets(n),
    ob: tipo === "persiana" ? lin : rowOffsets(n),
    origem: origemDe(card, origem),
  };
  const corpo = camada(card, "transicao-corpo", "--transicao", 50);
  const borda = camada(card, "transicao-borda", "--transicao-borda", 49);
  let t0 = performance.now(), trocou = false;
  return new Promise((resolve) => {
    (function quadro(agora: number) {
      const t = clamp((agora - t0) / duracao);
      corpo.style.clipPath = forma(tipo, t, 0, est);
      borda.style.clipPath = forma(tipo, t, 0.007, est);
      if (!trocou && t >= 0.5) {
        trocou = true;
        const r = onMeio();
        if (r instanceof Promise) {
          const pausa = performance.now();
          r.finally(() => { t0 += performance.now() - pausa; requestAnimationFrame(quadro); });
          return;
        }
      }
      if (t < 1) return requestAnimationFrame(quadro);
      corpo.remove(); borda.remove();
      resolve(fim());
    })(t0);
  });
}

/** A mesma transição na tela inteira: cobre tudo, roda onMeio (ex.: ir para o painel) e recua na tela nova. */
export function transicaoTela(tipo: Tipo, onMeio: () => unknown, { cores = { corpo: "#000", borda: "#fff" }, origem }: {
  cores?: { corpo: string; borda: string }; origem?: Origem | MouseEvent;
} = {}): Promise<boolean> {
  const tela = document.createElement("div");
  tela.style.cssText = `position:fixed;inset:0;z-index:2147483000;pointer-events:none;overflow:hidden;--transicao:${cores.corpo};--transicao-borda:${cores.borda}`;
  document.body.appendChild(tela);
  return transicaoTroca(tela, { tipo: tipo === "virar" ? "iris" : tipo, onMeio, origem }).finally(() => tela.remove());
}
