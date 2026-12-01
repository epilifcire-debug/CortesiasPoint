import { useEffect, useState, type FormEvent } from "react";
import { Eye, EyeOff, Moon, Sun } from "lucide-react";
import { api } from "@api";
import { mensagemErro } from "../lib/format";
import { Btn, IconBtn } from "../components/ui";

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
  const [esqueci, setEsqueci] = useState(false);
  const [loading, setLoading] = useState(false);

  async function entrar(e: FormEvent) {
    e.preventDefault();
    setErro("");
    if (!login.trim() || !senha) { setErro("Informe seu usuário ou e-mail e a senha."); return; }
    setLoading(true);
    try { await api.entrar(login, senha, lembrar); }
    catch (e2) { setErro(mensagemErro(e2)); }
    finally { setLoading(false); }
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
            <a href="#" onClick={(e) => { e.preventDefault(); setEsqueci(!esqueci); }}>Esqueceu a senha?</a>
          </div>
          {esqueci && <div className="field-hint" style={{ color: "inherit", fontSize: 14 }}>Peça a um administrador para redefinir sua senha em Usuários.</div>}
          <Btn type="submit" className="btn btn-primary btn-block" loading={loading}>Entrar</Btn>
        </form>
        <p className="login-foot">Ainda não tem acesso? Fale com o administrador.</p>
        {api.modoDemo && <p className="login-foot" style={{ fontSize: 13 }}>Preview: qualquer usuário e senha entram como administrador; use “leitura” para ver o acesso de usuário comum.</p>}
        <p className="efc-sign">by: efcsys</p>
        <p className="efc-sign" style={{ marginTop: 4, fontSize: 11 }}>v{__APP_VERSION__}</p>
      </div>
    </div>
  );
}
