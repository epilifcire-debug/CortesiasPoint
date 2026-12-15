import { NavLink, Outlet } from "react-router-dom";
import { BarChart3, CalendarDays, History, LogOut, Ticket, User, Users } from "lucide-react";
import { api } from "@api";
import { useMe } from "../lib/session";
import { iniciais } from "../lib/format";
import { SairBotao } from "./Sair";

const LOGO = `${import.meta.env.BASE_URL}logo.png`;

export function Layout() {
  const { me } = useMe();
  const admin = me.papel === "admin";
  const itens = [
    { to: "/cortesias", label: "Cortesias", icon: Ticket },
    { to: "/relatorio", label: "Relatório", icon: BarChart3 },
    ...(admin ? [
      { to: "/eventos", label: "Eventos", icon: CalendarDays },
      { to: "/usuarios", label: "Usuários", icon: Users },
      { to: "/auditoria", label: "Auditoria", icon: History },
    ] : []),
    { to: "/perfil", label: "Perfil", icon: User },
  ];

  return (
    <div className="shell">
      <aside className="sidebar" aria-label="Menu principal">
        <div className="brand">
          <img src={LOGO} alt="" />
          <div><strong>Point do Ingresso</strong><span>Cortesias</span></div>
        </div>
        <div className="nav-label">Menu</div>
        <nav className="nav">
          {itens.map(({ to, label, icon: I }) => (
            <NavLink key={to} to={to}><I size={18} strokeWidth={1.8} /> {label}</NavLink>
          ))}
        </nav>
        <div className="sidebar-foot"><a href="https://www.efcsys.com" target="_blank" rel="noopener">by: efcsys</a><br /><span style={{ fontSize: 11 }}>v{__APP_VERSION__}</span></div>
      </aside>

      <div className="main">
        {api.modoDemo && <div className="demo-banner">Preview com dados fictícios — nada aqui é salvo.</div>}
        <header className="topbar">
          <div className="mobile-brand"><img src={LOGO} alt="" /> Cortesias</div>
          <span className="crumb">Point do Ingresso · Cortesias</span>
          <span className="spacer" />
          <NavLink to="/perfil" className="user-chip" aria-label="Meu perfil">
            <span><b>{me.nome}</b><small>{admin ? "Administrador" : "Usuário"}</small></span>
            <span className="avatar">{me.foto_url ? <img src={me.foto_url} alt="" /> : iniciais(me.nome)}</span>
          </NavLink>
          <SairBotao className="icon-btn" label="Sair"><LogOut size={20} /></SairBotao>
        </header>
        <main className="content" id="conteudo">
          <Outlet />
        </main>
      </div>

      <nav className="bottom-nav" aria-label="Navegação">
        {itens.slice(0, 5).map(({ to, label, icon: I }) => (
          <NavLink key={to} to={to}><I size={22} strokeWidth={1.8} /><span>{label}</span></NavLink>
        ))}
      </nav>
    </div>
  );
}
