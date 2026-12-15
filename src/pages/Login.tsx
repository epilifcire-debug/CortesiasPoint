import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { Eye, EyeOff, Moon, Sun } from "lucide-react";
import { api } from "@api";
import { mensagemErro } from "../lib/format";
import { Btn, IconBtn } from "../components/ui";
import { transicaoTela, transicaoTroca } from "../lib/transicoes-login";
import { entrada } from "../lib/entrada";

const TIPO = "iris" as const; // tipo de transição do Point Cortesias (efcsys-skills → efeitos-site)

const TEMA = "cortesias.tema";
type Tema = "auto" | "claro" | "escuro";

function useTemaLogin() {
  const [pref, setPref] = useState<Tema>(() => (localStorage.getItem(TEMA) as Tema) || "auto");
  const [sistemaEscuro, setSistemaEscuro] = useState(() => matchMedia("(prefers-color-scheme: dark)").matches);
  useEffect(() => {
    const m = matchMedia("(prefers-color-scheme: dark)");
    const on = (e: MediaQueryListEvent) => setSistemaEscuro(e.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  const escuro = pref === "auto" ? sistemaEscuro : pref === "escuro";
  const alternar = () => {
    const novo: Tema = escuro ? "claro" : "escuro";
    setPref(novo); try { localStorage.setItem(TEMA, novo); } catch { /* */ }
  };
  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", escuro ? "#1B0F33" : "#4B2E83");
  }, [escuro]);
  return { escuro, alternar };
}

export function Login({ aviso }: { aviso?: string }) {
  const { escuro, alternar } = useTemaLogin();
  const [login, setLogin] = useState("");
  const [senha, setSenha] = useState("");
  const [ver, setVer] = useState(false);
  const [lembrar, setLembrar] = useState(true);
  const [erro, setErro] = useState(aviso ?? "");
  const [modo, setModo] = useState<"entrar" | "esqueci">("entrar");
  const card = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);

  const trocar = (proximo: "entrar" | "esqueci", ev: MouseEvent) => {
    ev.preventDefault();
    if (!card.current) return;
    transicaoTroca(card.current, { tipo: TIPO, origem: ev.nativeEvent, onMeio: () => { setModo(proximo); setErro(""); } })
      .then(() => card.current?.querySelector<HTMLElement>("input, button")?.focus());
  };
  const [loading, setLoading] = useState(false);

  async function entrar(e: FormEvent) {
    e.preventDefault();
    setErro("");
    if (!login.trim() || !senha) { setErro("Informe seu usuário ou e-mail e a senha."); return; }
    setLoading(true);
    entrada.segurando = true;            // o App só troca de tela dentro da transição
    try { await api.entrar(login, senha, lembrar); }
    catch (e2) { entrada.segurando = false; setErro(mensagemErro(e2)); setLoading(false); return; }
    // login certo: a íris abre no botão, cobre a tela, o painel carrega por baixo e ela recua já no painel
    const r = botao.current?.getBoundingClientRect();
    const origem = r ? { x: (((r.left + r.width / 2) / innerWidth) * 100).toFixed(1), y: (((r.top + r.height / 2) / innerHeight) * 100).toFixed(1) } : undefined;
    await transicaoTela(TIPO, async () => {
      entrada.segurando = false;
      await entrada.carregar?.();
      await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
    }, { cores: { corpo: "#4B2E83", borda: "#2DB88F" }, origem });
  }

  return (
    <div className={`login ${escuro ? "dark" : ""}`}>
      <div className="shape s1" /><div className="shape s2" /><div className="shape s3" />
      <span className="dot" style={{ width: 22, height: 22, background: "var(--verde)", top: "14%", left: "10%" }} />
      <span className="dot" style={{ width: 18, height: 18, background: escuro ? "#5B4A8A" : "#7A8FA6", top: "11%", left: "26%" }} />
      <div className="login-theme">
        <IconBtn label={escuro ? "Usar tema claro" : "Usar tema escuro"} onClick={alternar}>
          {escuro ? <Sun size={20} color="#fff" /> : <Moon size={20} />}
        </IconBtn>
      </div>

      <div className="login-box">
        <img className="logo" src={`${import.meta.env.BASE_URL}logo.png`} alt="Point do Ingresso · Cortesias" width={240} height={240} />
        <div className="login-card" ref={card}>
        {modo === "esqueci" ? (
          <div className="login-esqueci">
            <h1>Esqueceu a senha?</h1>
            <p className="lead">Só o administrador redefine senhas. Fale com ele e peça uma senha nova pela tela de Usuários.</p>
            <button type="button" className="btn btn-primary btn-block" onClick={(e) => trocar("entrar", e)}>Voltar para o login</button>
          </div>
        ) : <>
        <h1>Bem-vindo!</h1>
        <p className="lead">Faça login para acessar o sistema de cortesia.</p>

        <form onSubmit={entrar} noValidate>
          {erro && <div className="login-err" role="alert">{erro}</div>}
          <label className="sr-only" htmlFor="login">E-mail ou usuário</label>
          <input id="login" className="input" placeholder="E-mail ou usuário" autoComplete="username" autoCapitalize="none"
            value={login} onChange={(e) => { setLogin(e.target.value); setErro(""); }} />
          <label className="sr-only" htmlFor="senha">Senha</label>
          <div className="input-icon">
            <input id="senha" className="input" style={{ paddingLeft: 14, paddingRight: 52 }} placeholder="Senha"
              type={ver ? "text" : "password"} autoComplete="current-password"
              value={senha} onChange={(e) => { setSenha(e.target.value); setErro(""); }} />
            <span className="trail"><IconBtn label={ver ? "Ocultar senha" : "Mostrar senha"} onClick={() => setVer(!ver)}>
              {ver ? <EyeOff size={20} /> : <Eye size={20} />}</IconBtn></span>
          </div>
          <div className="login-row">
            <label className="check"><input type="checkbox" checked={lembrar} onChange={(e) => setLembrar(e.target.checked)} /> Lembrar-me</label>
            <a href="#" onClick={(e) => trocar("esqueci", e)}>Esqueceu a senha?</a>
          </div>
          <Btn ref={botao} type="submit" className="btn btn-primary btn-block" loading={loading}>Entrar</Btn>
        </form>
        <p className="login-foot">Ainda não tem acesso? Fale com o administrador.</p>
        </>}
        </div>
        {api.modoDemo && <p className="login-foot" style={{ fontSize: 13 }}>Preview: qualquer usuário e senha entram como administrador; use “leitura” para ver o acesso de usuário comum.</p>}
        <p className="efc-sign"><a href="https://www.efcsys.com" target="_blank" rel="noopener">by: efcsys</a></p>
        <p className="efc-sign" style={{ marginTop: 4, fontSize: 11 }}>v{__APP_VERSION__}</p>
      </div>
    </div>
  );
}
