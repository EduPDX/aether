import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeftRight,
  Boxes,
  ClipboardList,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Server,
  Settings,
  Trash2,
  UserRound,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { IconButton, Spinner } from "./components/ui";
import { api } from "./lib/api";
import { applyTheme, currentTheme } from "./lib/themes";
import { useAuth } from "./modules/auth/AuthGate";
import { CompareView } from "./modules/content/CompareView";
import { CreateInstanceDialog } from "./modules/instances/CreateInstanceDialog";
import { InstanceView } from "./modules/instances/InstanceView";
import { useDialog } from "./components/Dialog";
import { AuditView, UsersView } from "./modules/admin/AdminViews";
import { CatalogView } from "./modules/catalog/CatalogView";
import { GameView } from "./modules/catalog/GameView";
import { ImagesView } from "./modules/images/ImagesView";
import { OverviewView } from "./modules/overview/OverviewView";
import { SettingsView } from "./modules/settings/SettingsView";

type View =
  | { kind: "overview" }
  | { kind: "instance"; id: string }
  | { kind: "compare" }
  | { kind: "users" }
  | { kind: "audit" }
  | { kind: "images" }
  | { kind: "catalog" }
  | { kind: "game"; id: string }
  | { kind: "settings" }
  | { kind: "profile" };

const TITLES: Record<string, string> = {
  overview: "Visão geral",
  compare: "Comparar instâncias",
  users: "Usuários",
  audit: "Auditoria",
  images: "Imagens de container",
  catalog: "Catálogo de jogos",
  game: "Catálogo de jogos",
  settings: "Configurações",
  profile: "Meu perfil",
};

/** Item de navegação da barra lateral. */
function NavItem({
  icon,
  label,
  active,
  onClick,
  children,
}: {
  icon: ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
  children?: ReactNode;
}) {
  return (
    <div
      className={`group flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2.5 text-[15px] transition-colors ${
        active ? "bg-surface-3 text-text" : "text-muted hover:bg-surface-2 hover:text-text"
      }`}
    >
      <button type="button" onClick={onClick} aria-current={active ? "page" : undefined}
        className="flex min-w-0 flex-1 items-center gap-2.5 text-left focus-visible:outline-2 focus-visible:outline-accent">
        {icon}
        <span className="min-w-0 flex-1 truncate">{label}</span>
      </button>
      {children}
    </div>
  );
}

/** Título de seção da barra lateral. */
function NavSection({ children }: { children: ReactNode }) {
  return (
    <div className="px-3 pt-4 pb-1.5 text-xs font-semibold tracking-widest text-muted uppercase">
      {children}
    </div>
  );
}

export default function App() {
  const qc = useQueryClient();
  const { user, logout } = useAuth();
  const dialog = useDialog();
  const instancesQuery = useQuery({ queryKey: ["instances"], queryFn: api.instances });
  const [view, setView] = useState<View | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  // Só no celular: aberto o tempo todo, o menu comia um terço da tela.
  const [menuOpen, setMenuOpen] = useState(false);
  // O jogo escolhido no catálogo entra direto no assistente.
  const [providerParaCriar, setProviderParaCriar] = useState<string | null>(null);

  const instances = instancesQuery.data ?? [];

  const removeInstance = useMutation({
    mutationFn: (id: string) => api.deleteInstance(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["instances"] }),
  });

  useEffect(() => {
    if (!view) setView({ kind: "overview" });
    setMenuOpen(false); // escolheu a tela, o menu sai da frente
  }, [view]);

  useEffect(() => {
    applyTheme(currentTheme());
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        document.getElementById("content-search")?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const active = view?.kind === "instance" ? instances.find((i) => i.id === view.id) : undefined;
  const canManageUsers = user?.role === "owner";
  const canSeeAudit = user?.role === "owner" || user?.role === "admin";

  return (
    <div className="flex h-full flex-col md:flex-row">
      {/* Sidebar */}
      <aside className="flex max-h-[80vh] w-full shrink-0 flex-col border-b border-border bg-surface md:max-h-none md:w-68 md:border-r md:border-b-0">
        <div className="flex items-center gap-2 px-4 py-2.5 md:py-4">
          <Boxes size={20} className="text-accent" />
          <span className="text-base font-bold tracking-wide">Aether</span>
          <IconButton
            title={menuOpen ? "Fechar menu" : "Abrir menu"}
            aria-expanded={menuOpen}
            className="ml-auto md:hidden"
            onClick={() => setMenuOpen((o) => !o)}
          >
            <Menu size={20} />
          </IconButton>
        </div>

        <nav
          className={`min-h-0 flex-1 overflow-y-auto px-2 pb-2 md:block ${menuOpen ? "" : "hidden"}`}
        >
          <NavSection>Painel</NavSection>
          <NavItem
            icon={<LayoutDashboard size={17} />}
            label="Visão geral"
            active={view?.kind === "overview"}
            onClick={() => setView({ kind: "overview" })}
          />

          <NavSection>Servidores</NavSection>
          {instances.map((inst) => (
            <NavItem
              key={inst.id}
              icon={
                <span className="relative shrink-0">
                  <Server size={17} />
                  <span
                    className={`absolute -right-0.5 -bottom-0.5 h-2 w-2 rounded-full border border-surface ${
                      inst.state === "running"
                        ? "bg-accent"
                        : inst.state === "crashed"
                          ? "bg-danger"
                          : inst.state === "stopped"
                            ? "bg-surface-3"
                            : "bg-warn"
                    }`}
                  />
                </span>
              }
              label={inst.name}
              active={view?.kind === "instance" && view.id === inst.id}
              onClick={() => setView({ kind: "instance", id: inst.id })}
            >
              <button
                title="Remover instância"
                aria-label={`Remover ${inst.name}`}
                // Opacidade, e não display: escondido por display o botão some do
                // teclado, e no toque (sem hover) ninguém conseguia remover.
                className="shrink-0 cursor-pointer rounded p-1 text-muted opacity-0 group-hover:opacity-100 hover:text-danger focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
                onClick={async (e) => {
                  e.stopPropagation();
                  // O texto muda com o dono dos arquivos: servidor que o painel
                  // criou é apagado de verdade; pasta que o usuário apontou não.
                  const gerenciada = inst.managed_dir;
                  const ok = await dialog.confirm({
                    title: "Remover instância",
                    message: gerenciada
                      ? `“${inst.name}” será apagado do disco: mundo, configuração, backups e o container. Isto não tem volta.`
                      : `“${inst.name}” sai do painel e o container é removido. A pasta do servidor (${inst.root_dir}) não é apagada.`,
                    confirmText: gerenciada ? "Apagar tudo" : "Remover do painel",
                    tone: "danger",
                  });
                  if (ok) {
                    try {
                      const result = await removeInstance.mutateAsync(inst.id);
                      if (view?.kind === "instance" && view.id === inst.id) setView(null);
                      if (result.falhas.length) await dialog.notify({
                        title: "Instância removida com pendências",
                        message: result.falhas.join("\n"), tone: "danger",
                      });
                    } catch (error) {
                      await dialog.notify({title: "Falha ao remover instância",
                        message: error instanceof Error ? error.message : String(error), tone: "danger"});
                    }
                  }
                }}
              >
                <Trash2 size={13} />
              </button>
            </NavItem>
          ))}
          <NavItem
            icon={<ArrowLeftRight size={17} />}
            label="Comparar"
            active={view?.kind === "compare"}
            onClick={() => setView({ kind: "compare" })}
          />
          <NavItem
            icon={<Plus size={17} />}
            label="Nova instância"
            active={view?.kind === "catalog" || view?.kind === "game"}
            onClick={() => setView({ kind: "catalog" })}
          />

          {(canManageUsers || canSeeAudit) && (
            <>
              <NavSection>Administração</NavSection>
              {canManageUsers && (
                <NavItem
                  icon={<Users size={17} />}
                  label="Usuários"
                  active={view?.kind === "users"}
                  onClick={() => setView({ kind: "users" })}
                />
              )}
              {canSeeAudit && (
                <NavItem
                  icon={<ClipboardList size={17} />}
                  label="Auditoria"
                  active={view?.kind === "audit"}
                  onClick={() => setView({ kind: "audit" })}
                />
              )}
              {canSeeAudit && (
                <NavItem
                  icon={<Layers size={17} />}
                  label="Imagens"
                  active={view?.kind === "images"}
                  onClick={() => setView({ kind: "images" })}
                />
              )}
            </>
          )}

          <NavSection>Você</NavSection>
          <NavItem
            icon={<Settings size={17} />}
            label="Configurações"
            active={view?.kind === "settings"}
            onClick={() => setView({ kind: "settings" })}
          />
          <NavItem
            icon={<UserRound size={17} />}
            label="Meu perfil"
            active={view?.kind === "profile"}
            onClick={() => setView({ kind: "profile" })}
          />
        </nav>

        <div
          className={`items-center gap-2 border-t border-border p-3 md:flex ${menuOpen ? "flex" : "hidden"}`}
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-dim text-xs font-bold text-black">
            {(user?.label ?? user?.username ?? "?").charAt(0).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs font-medium">{user?.label ?? user?.username}</span>
            <span className="block text-xs text-muted">{user?.role}</span>
          </span>
          <button title="Sair" aria-label="Sair" className="cursor-pointer rounded p-1 text-muted hover:text-danger" onClick={logout}>
            <LogOut size={17} />
          </button>
        </div>
      </aside>

      {/* Main */}
      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-border px-4 py-3">
          <h1 className="text-sm font-semibold">
            {view ? (TITLES[view.kind] ?? active?.name ?? "—") : "—"}
          </h1>
          {active && (
            <span className="truncate text-xs text-muted" title={active.root_dir}>
              {active.root_dir}
            </span>
          )}
        </header>

        <div className="min-h-0 flex-1">
          {instancesQuery.isLoading && <Spinner />}
          {instancesQuery.isError && (
            <div className="p-6 text-sm text-danger">
              Não foi possível conectar ao Aether Core. Ele está rodando? (
              {String(instancesQuery.error)})
            </div>
          )}
          {view?.kind === "overview" && !instancesQuery.isLoading && !instancesQuery.isError && (
            <OverviewView
              instances={instances}
              onOpen={(id) => setView({ kind: "instance", id })}
            />
          )}
          {!["overview", "catalog", "game", "settings", "profile", "users", "audit", "images"].includes(
            view?.kind ?? "",
          ) &&
            !instancesQuery.isLoading &&
            instances.length === 0 &&
            !instancesQuery.isError && (
              <div className="flex h-full flex-col items-center justify-center gap-3 text-muted">
                <Boxes size={40} />
                <p className="text-sm">Nenhuma instância ainda.</p>
                <button
                  className="cursor-pointer text-sm text-accent"
                  onClick={() => setView({ kind: "catalog" })}
                >
                  Criar a primeira instância →
                </button>
              </div>
            )}
          {view?.kind === "instance" && active && (
            <InstanceView key={active.id} instance={active} />
          )}
          {view?.kind === "compare" && instances.length >= 2 && (
            <CompareView instances={instances} />
          )}
          {view?.kind === "users" && <UsersView />}
          {view?.kind === "audit" && <AuditView />}
          {view?.kind === "images" && <ImagesView />}
          {view?.kind === "catalog" && (
            <CatalogView onAbrir={(id) => setView({ kind: "game", id })} />
          )}
          {view?.kind === "game" && (
            <GameView
              gameId={view.id}
              onVoltar={() => setView({ kind: "catalog" })}
              onCriar={(providerId) => {
                setProviderParaCriar(providerId);
                setCreateOpen(true);
              }}
            />
          )}
          {view?.kind === "settings" && <SettingsView />}
          {/* O perfil virou uma seção das configurações; o atalho da barra
              lateral apenas abre essa seção direto. */}
          {view?.kind === "profile" && <SettingsView initialSection="perfil" />}
          {view?.kind === "compare" && instances.length < 2 && (
            <div className="p-6 text-sm text-muted">
              É preciso ter pelo menos duas instâncias para comparar.
            </div>
          )}
        </div>
      </main>

      <CreateInstanceDialog
        open={createOpen}
        providerId={providerParaCriar}
        onClose={() => setCreateOpen(false)}
      />
    </div>
  );
}
