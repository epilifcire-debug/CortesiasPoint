import { useRef, useState } from "react";
import { Camera, LogOut, User } from "lucide-react";
import { api } from "@api";
import { iniciais, mensagemErro } from "../lib/format";
import { useMe } from "../lib/session";
import { Btn, Field, useToast } from "../components/ui";
import { SairBotao } from "../components/Sair";

export default function Perfil() {
  const { me, recarregar } = useMe();
  const toast = useToast();
  const [nome, setNome] = useState(me.nome);
  const [erroNome, setErroNome] = useState("");
  const [s1, setS1] = useState(""); const [s2, setS2] = useState("");
  const [erroSenha, setErroSenha] = useState("");
  const [load, setLoad] = useState<"" | "nome" | "senha" | "foto">("");
  const file = useRef<HTMLInputElement>(null);

  return (
    <>
      <div className="page-head"><div><h1>Perfil</h1><p>Suas informações e configurações.</p></div></div>
      <div style={{ maxWidth: 680 }}>
        <section className="card card-pad">
          <h2 style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 16 }}><User size={18} /> Dados</h2>
          <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 18 }}>
            <span className="avatar" style={{ width: 72, height: 72, fontSize: 24 }}>{me.foto_url ? <img src={me.foto_url} alt="Sua foto" /> : iniciais(me.nome)}</span>
            <div>
              <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={async (e) => {
                const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
                setLoad("foto");
                try { await api.enviarFoto(f); await recarregar(); toast("Foto atualizada."); } catch (err) { toast(mensagemErro(err), "error"); } finally { setLoad(""); }
              }} />
              <Btn className="btn" loading={load === "foto"} onClick={() => file.current?.click()}><Camera size={16} /> {me.foto_url ? "Trocar foto" : "Adicionar foto"}</Btn>
              <div className="field-hint" style={{ marginTop: 6 }}>Opcional. JPG, PNG ou WEBP até 2 MB.</div>
            </div>
          </div>
          <form className="grid" onSubmit={async (e) => {
            e.preventDefault();
            if (nome.trim().length < 2) { setErroNome("Informe seu nome."); return; }
            setLoad("nome");
            try { await api.salvarPerfil(nome); await recarregar(); toast("Dados salvos."); } catch (err) { setErroNome(mensagemErro(err)); } finally { setLoad(""); }
          }}>
            <Field label="E-mail / login" htmlFor="p-e"><input id="p-e" className="input" value={me.email} readOnly disabled /></Field>
            <Field label="Nome" htmlFor="p-n" error={erroNome}><input id="p-n" className="input" value={nome} onChange={(e) => { setNome(e.target.value); setErroNome(""); }} /></Field>
            <div><Btn className="btn btn-primary" type="submit" loading={load === "nome"}>Salvar dados</Btn></div>
          </form>
        </section>

        <section className="card card-pad">
          <h2 style={{ marginBottom: 16 }}>Alterar senha</h2>
          <form className="grid" onSubmit={async (e) => {
            e.preventDefault();
            if (s1.length < 8) { setErroSenha("Use pelo menos 8 caracteres."); return; }
            if (s1 !== s2) { setErroSenha("As duas senhas precisam ser iguais."); return; }
            setLoad("senha");
            try { await api.trocarMinhaSenha(s1); setS1(""); setS2(""); toast("Senha atualizada."); } catch (err) { setErroSenha(mensagemErro(err)); } finally { setLoad(""); }
          }}>
            <div className="grid grid-2">
              <Field label="Nova senha" htmlFor="p-s1"><input id="p-s1" className="input" type="password" autoComplete="new-password" value={s1} onChange={(e) => { setS1(e.target.value); setErroSenha(""); }} /></Field>
              <Field label="Repita a nova senha" htmlFor="p-s2" error={erroSenha}><input id="p-s2" className="input" type="password" autoComplete="new-password" value={s2} onChange={(e) => { setS2(e.target.value); setErroSenha(""); }} /></Field>
            </div>
            <div><Btn className="btn btn-primary" type="submit" loading={load === "senha"}>Atualizar senha</Btn></div>
          </form>
        </section>

        <section className="card card-pad">
          <h2 style={{ marginBottom: 6 }}>Sessão</h2>
          <p className="field-hint" style={{ marginBottom: 14 }}>Sair encerra o acesso neste aparelho.</p>
          <SairBotao className="btn btn-danger"><LogOut size={16} /> Sair do sistema</SairBotao>
        </section>
        <p className="field-hint" style={{ marginTop: 20, textAlign: "center" }}>Desenvolvido por EFCsys • Todos os direitos reservados.<br /><a href="https://www.efcsys.com" target="_blank" rel="noopener">by: efcsys</a> · v{__APP_VERSION__}</p>
      </div>
    </>
  );
}
