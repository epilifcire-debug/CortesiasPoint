import { Component, type ReactNode } from "react";

type Kind = "404" | "erro" | "offline" | "sem-permissao";

const TEXTOS: Record<Kind, { codigo: string; titulo: string; texto: string }> = {
  "404": { codigo: "404", titulo: "Esta página não está na lista", texto: "O endereço pode ter mudado ou sido digitado errado. Volte para a lista de cortesias." },
  erro: { codigo: "500", titulo: "Não deu para abrir esta tela", texto: "Algo falhou ao carregar. Tente de novo; se continuar, avise o administrador." },
  offline: { codigo: "OFF", titulo: "Sem internet", texto: "Conecte-se para entrar pela primeira vez. Depois do primeiro acesso, prepare o modo offline para usar sem sinal." },
  "sem-permissao": { codigo: "403", titulo: "Acesso restrito", texto: "Esta área é só para administradores. Peça acesso a um administrador, se precisar." },
};

/** Tela de erro do Cortesias: um convite "inválido", com o código no canhoto picotado. */
export function ErrorScreen({ kind, detalhe, onRetry, inicio = "/cortesias" }: {
  kind: Kind; detalhe?: string; onRetry?: () => void; inicio?: string;
}) {
  const t = TEXTOS[kind];
  return (
    <main className="err-screen">
      <div className="err-ticket" role="alert">
        <div className="err-main">
          <img src={`${import.meta.env.BASE_URL}logo.png`} alt="Point do Ingresso · Cortesias" width={72} height={72} />
          <h1>{t.titulo}</h1>
          <p>{t.texto}</p>
          <div className="err-acts">
            {onRetry && <button className="btn btn-primary" onClick={onRetry}>Tentar novamente</button>}
            <a className={`btn ${onRetry ? "" : "btn-primary"}`} href={import.meta.env.MODE === "demo" ? "#/cortesias" : inicio}>Voltar ao início</a>
          </div>
          {detalhe && <details className="err-det"><summary>Detalhes para o suporte</summary><code>{detalhe}</code></details>}
        </div>
        <div className="err-stub" aria-hidden><span>{t.codigo}</span><small>CONVITE INVÁLIDO</small></div>
      </div>
      <p className="efc-sign"><a href="https://www.efcsys.com" target="_blank" rel="noopener">by: efcsys</a><br />v{__APP_VERSION__}</p>
    </main>
  );
}

/** Captura erro de renderização e mostra a tela de erro do app no lugar da tela branca. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { erro: Error | null }> {
  state = { erro: null as Error | null };
  static getDerivedStateFromError(erro: Error) { return { erro }; }
  render() {
    if (this.state.erro) return <ErrorScreen kind="erro" detalhe={this.state.erro.message} onRetry={() => location.reload()} />;
    return this.props.children;
  }
}
