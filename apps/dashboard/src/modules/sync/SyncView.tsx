import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Pencil, Plus, Trash2, UploadCloud } from "lucide-react";
import { type Dispatch, type SetStateAction, useEffect, useState } from "react";
import { useDialog } from "../../components/Dialog";
import { Badge, Button, Input, Modal, Select, Spinner } from "../../components/ui";
import type { Instance, SyncProfileOut, SyncRule, SyncRules } from "../../lib/api";
import { api, copyText, formatBytes } from "../../lib/api";

/** Padrão correto para jogadores: entrega o PERFIL DE CLIENTE
 *  (aether-client/mods) na pasta mods/ do PC deles. */
const PRESET_CLIENTE: SyncRules = {
  rules: [
    {
      dir: "aether-client/mods",
      target: "mods",
      patterns: ["*.jar"],
      recursive: true,
      action: "require",
    },
    { dir: "config", target: "config", patterns: ["*"], recursive: true, action: "optional" },
  ],
  exclude: ["*.bak", "*.tmp"],
};

/** Espelha a pasta do servidor (útil para réplicas, não para jogadores). */
const PRESET_SERVIDOR: SyncRules = {
  rules: [{ dir: "mods", target: "mods", patterns: ["*.jar"], recursive: true, action: "require" }],
  exclude: ["*.bak", "*.tmp"],
};

function ruleSummary(rules: SyncRules): string {
  return rules.rules
    .map((r) => {
      const dest = r.target ?? r.dir;
      const seta = dest !== r.dir ? ` → ${dest}/` : "";
      return `${r.dir}/${seta} (${r.patterns.join(", ")}) ${
        r.action === "require" ? "obrigatório" : "opcional"
      }`;
    })
    .join(" · ");
}

function emptyDirsWarning(dirs: string[]): string {
  if (dirs.length === 0) return "";
  return `Publicado, mas nenhum arquivo foi encontrado em: ${dirs.join(", ")}. Confira o nome da pasta e o tipo de arquivo.`;
}

export function SyncView({ instance, onInvite }: { instance: Instance; onInvite?: (profileId?: string) => void }) {
  const qc = useQueryClient();
  const dialog = useDialog();
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<SyncProfileOut | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");

  const query = useQuery({
    queryKey: ["sync", instance.id],
    queryFn: () => api.syncProfiles(instance.id),
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ["sync", instance.id] });

  const publish = useMutation({
    mutationFn: (pid: string) => api.publishSyncProfile(instance.id, pid),
    onSuccess: (p) => {
      setError(emptyDirsWarning(p.empty_dirs));
      invalidate();
    },
    onError: (e) => setError(e.message),
  });

  const remove = useMutation({
    mutationFn: (pid: string) => api.deleteSyncProfile(instance.id, pid),
    onSuccess: invalidate,
    onError: (e) => setError(e.message),
  });

  async function copyProfileId(profile: SyncProfileOut) {
    const ok = await copyText(profile.id);
    setCopied(ok ? profile.id : `falhou:${profile.id}`);
    setTimeout(() => setCopied(""), 2500);
  }

  if (query.isLoading) return <Spinner />;

  const profiles = query.data ?? [];

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <div className="flex items-center gap-3 border-b border-border px-4 py-2">
        <span className="text-sm font-semibold">Perfis de sincronização</span>
        <span className="text-xs text-muted">
          O que os jogadores devem espelhar desta instância
        </span>
        {error && <span className="text-xs text-danger">{error}</span>}
        <span className="ml-auto flex gap-2">
          {onInvite && <Button onClick={() => onInvite?.()}>Convites do Launcher</Button>}
          <Button variant="primary" onClick={() => setCreateOpen(true)}>
            <Plus size={14} /> Novo perfil
          </Button>
        </span>
      </div>

      <div className="mx-auto w-full max-w-3xl space-y-3 p-4">
        {profiles.length === 0 && (
          <div className="rounded-lg border border-border bg-surface p-6 text-center text-sm text-muted">
            Nenhum perfil ainda. Crie um para gerar o manifesto assinado que o launcher e o{" "}
            <code>aether-sync</code> consomem.
          </div>
        )}

        {profiles.map((p) => (
          <div key={p.id} className="rounded-lg border border-border bg-surface p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">{p.name}</span>
              <Badge tone={p.channel === "stable" ? "green" : "blue"}>{p.channel}</Badge>
              {p.published_at ? (
                <Badge tone="neutral" title={p.published_at}>
                  {p.files} arquivos · {formatBytes(p.total_size ?? 0)}
                </Badge>
              ) : (
                <Badge tone="orange">nunca publicado</Badge>
              )}
              <span className="ml-auto flex gap-1.5">
                <Button
                  variant="primary"
                  disabled={publish.isPending}
                  onClick={() => publish.mutate(p.id)}
                  title="Gera e assina o manifesto com o estado atual dos arquivos"
                >
                  <UploadCloud size={13} />
                  {publish.isPending && publish.variables === p.id
                    ? "Publicando…"
                    : p.published_at
                      ? "Republicar"
                      : "Publicar"}
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => setEditing(p)}
                  title="Editar as regras mantendo o mesmo código do perfil"
                >
                  <Pencil size={13} /> Editar regras
                </Button>
                {p.published_at && onInvite && <Button onClick={() => onInvite(p.id)}>Gerar convite</Button>}
                {p.published_at && (
                  <Button
                    variant="ghost"
                    onClick={() => copyProfileId(p)}
                    title="Copiar o código do perfil para colar no launcher"
                  >
                    <Copy size={13} />
                    {copied === p.id
                      ? "Copiado!"
                      : copied === `falhou:${p.id}`
                        ? "Copie abaixo"
                        : "Copiar código"}
                  </Button>
                )}
                <Button
                  variant="danger"
                  onClick={async () => {
                    const ok = await dialog.confirm({
                      title: "Excluir perfil de sincronização",
                      message: `“${p.name}” deixa de ser distribuído aos jogadores.`,
                      confirmText: "Excluir",
                      tone: "danger",
                    });
                    if (ok) remove.mutate(p.id);
                  }}
                >
                  <Trash2 size={13} />
                </Button>
              </span>
            </div>
            <p className="mt-2 text-xs text-muted">{ruleSummary(p.rules)}</p>
            {p.rules.exclude.length > 0 && (
              <p className="text-xs text-muted">Exclui: {p.rules.exclude.join(", ")}</p>
            )}
            {p.published_at && (
              <div className="mt-2 rounded-md border border-border bg-surface-2 p-2">
                <div className="text-xs text-muted">
                  Código do perfil — cole no launcher (clique para selecionar):
                </div>
                <input
                  readOnly
                  value={p.id}
                  onFocus={(e) => e.currentTarget.select()}
                  onClick={(e) => e.currentTarget.select()}
                  className="mt-1 w-full cursor-text bg-transparent font-mono text-xs text-text outline-none"
                />
              </div>
            )}
          </div>
        ))}
      </div>

      <CreateProfileDialog
        instance={instance}
        open={createOpen}
        onClose={() => setCreateOpen(false)}
      />
      {editing && (
        <EditRulesDialog
          instance={instance}
          profile={editing}
          open={!!editing}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function CreateProfileDialog({
  instance,
  open,
  onClose,
}: {
  instance: Instance;
  open: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [name, setName] = useState("Jogadores");
  const [channel, setChannel] = useState("stable");
  const [rules, setRules] = useState<SyncRules>(PRESET_CLIENTE);
  const [error, setError] = useState("");

  const create = useMutation({
    mutationFn: () => api.createSyncProfile(instance.id, { name, channel, rules }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["sync", instance.id] });
      setError("");
      onClose();
    },
    onError: (e) => setError(e.message),
  });

  return (
    <Modal open={open} onClose={onClose} title="Novo perfil de sincronização" size="lg">
      <div className="space-y-3">
        <div className="flex gap-2">
          <div className="flex-1">
            <label className="mb-1 block text-xs text-muted">Nome</label>
            <Input className="w-full" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs text-muted">Canal</label>
            <Select value={channel} onChange={(e) => setChannel(e.target.value)}>
              <option value="stable">stable</option>
              <option value="beta">beta</option>
            </Select>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs text-muted">Modelo</label>
          <div className="flex gap-2">
            <Button variant="default" onClick={() => setRules(PRESET_CLIENTE)}>
              Perfil de cliente
            </Button>
            <Button variant="ghost" onClick={() => setRules(PRESET_SERVIDOR)}>
              Espelhar servidor
            </Button>
          </div>
          <p className="mt-1 text-xs text-muted">
            O perfil de cliente entrega os mods de <code>aether-client/mods</code> na pasta{" "}
            <code>mods</code> do jogador — é o que o launcher deve usar.
          </p>
        </div>
        <RulesEditor rules={rules} setRules={setRules} />

        {error && <p className="text-xs text-danger">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            disabled={!name.trim() || rules.rules.length === 0 || create.isPending}
            onClick={() => create.mutate()}
          >
            Criar
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/** Editor de regras (origem → destino), reusado por criar e editar perfil. */
function RulesEditor({
  rules,
  setRules,
}: {
  rules: SyncRules;
  setRules: Dispatch<SetStateAction<SyncRules>>;
}) {
  function setRule(i: number, patch: Partial<SyncRule>) {
    setRules((prev) => ({
      ...prev,
      rules: prev.rules.map((r, idx) => (idx === i ? { ...r, ...patch } : r)),
    }));
  }

  return (
    <>
      <div>
        <label className="mb-1 block text-xs text-muted">
          Regras <span className="text-muted">(origem no servidor → destino no cliente)</span>
        </label>
        <div className="space-y-1.5">
          {rules.rules.map((rule, i) => (
            <div key={i} className="rounded-md border border-border bg-surface-2 p-2">
              <div className="flex items-center gap-1.5">
                <Input
                  className="min-w-0 flex-1 text-xs"
                  value={rule.dir}
                  onChange={(e) => setRule(i, { dir: e.target.value })}
                  placeholder="pasta no servidor"
                  title="Pasta de origem, dentro da instância"
                />
                <span className="shrink-0 text-muted">→</span>
                <Input
                  className="min-w-0 flex-1 text-xs"
                  value={rule.target ?? ""}
                  onChange={(e) => setRule(i, { target: e.target.value || null })}
                  placeholder="pasta no cliente"
                  title="Onde cai no PC do jogador"
                />
                <button
                  className="shrink-0 cursor-pointer p-1 text-muted hover:text-danger"
                  title="Remover regra"
                  onClick={() =>
                    setRules((prev) => ({
                      ...prev,
                      rules: prev.rules.filter((_, idx) => idx !== i),
                    }))
                  }
                >
                  <Trash2 size={13} />
                </button>
              </div>
              <div className="mt-1.5 flex items-center gap-1.5">
                <Input
                  className="min-w-0 flex-1 text-xs"
                  value={rule.patterns.join(", ")}
                  onChange={(e) =>
                    setRule(i, {
                      patterns: e.target.value.split(",").map((s) => s.trim()).filter(Boolean),
                    })
                  }
                  placeholder="*.jar"
                  title="Padrões de arquivo"
                />
                <Select
                  className="shrink-0 text-xs"
                  value={rule.action}
                  onChange={(e) => setRule(i, { action: e.target.value as SyncRule["action"] })}
                >
                  <option value="require">obrigatório</option>
                  <option value="optional">opcional</option>
                </Select>
              </div>
            </div>
          ))}
        </div>
        <button
          className="mt-1.5 cursor-pointer text-xs text-accent"
          onClick={() =>
            setRules((prev) => ({
              ...prev,
              rules: [
                ...prev.rules,
                { dir: "", target: "", patterns: ["*"], recursive: true, action: "require" },
              ],
            }))
          }
        >
          + adicionar regra
        </button>
      </div>

      <div>
        <label className="mb-1 block text-xs text-muted">Excluir (padrões, vírgula)</label>
        <Input
          className="w-full"
          value={rules.exclude.join(", ")}
          onChange={(e) =>
            setRules((prev) => ({
              ...prev,
              exclude: e.target.value.split(",").map((s) => s.trim()).filter(Boolean),
            }))
          }
        />
      </div>
    </>
  );
}

/** Edita as regras de um perfil existente — mantém o mesmo código. */
function EditRulesDialog({
  instance,
  profile,
  open,
  onClose,
}: {
  instance: Instance;
  profile: SyncProfileOut;
  open: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [rules, setRules] = useState<SyncRules>(profile.rules);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setRules(profile.rules);
      setError("");
    }
  }, [open, profile]);

  const save = useMutation({
    mutationFn: async () => {
      await api.updateSyncRules(instance.id, profile.id, rules);
      // Republica para os clientes receberem as novas regras (mesmo código).
      if (!profile.published_at) return [];
      return (await api.publishSyncProfile(instance.id, profile.id)).empty_dirs;
    },
    onSuccess: (emptyDirs) => {
      qc.invalidateQueries({ queryKey: ["sync", instance.id] });
      // Com pasta vazia a janela fica aberta, para corrigir o nome ali mesmo.
      if (emptyDirs.length > 0) setError(emptyDirsWarning(emptyDirs));
      else onClose();
    },
    onError: (e) => setError(e.message),
  });

  return (
    <Modal open={open} onClose={onClose} title={`Editar regras — ${profile.name}`} size="lg">
      <div className="space-y-3">
        <p className="text-xs text-muted">
          Edita as regras mantendo o <b>mesmo código</b> do perfil — ninguém precisa reconfigurar
          nada.
          {profile.published_at &&
            " Ao salvar, o perfil é republicado automaticamente para os jogadores."}
        </p>
        <RulesEditor rules={rules} setRules={setRules} />
        {error && <p className="text-xs text-danger">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            disabled={rules.rules.length === 0 || save.isPending}
            onClick={() => save.mutate()}
          >
            {save.isPending ? "Salvando…" : profile.published_at ? "Salvar e republicar" : "Salvar"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
