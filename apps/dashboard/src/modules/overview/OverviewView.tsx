import { useQueries, useQuery } from "@tanstack/react-query";
import { Boxes, HardDrive, Package, Server } from "lucide-react";
import { CategoryChart, Gauge, HBarChart, TimeSeries } from "../../components/BarChart";
import { Badge, Panel, Spinner, StatTile } from "../../components/ui";
import type { ContentItem, Instance } from "../../lib/api";
import { api, formatBytes } from "../../lib/api";
import { useCategoryKind, useSeriesKind } from "../../lib/charts";
import { chartPalette } from "../../lib/themes";

const STATE_LABEL: Record<string, string> = {
  running: "online",
  stopped: "parado",
  starting: "iniciando",
  stopping: "parando",
  crashed: "crashou",
};

export function OverviewView({
  instances,
  onOpen,
}: {
  instances: Instance[];
  onOpen: (id: string) => void;
}) {
  const seriesKind = useSeriesKind();
  const categoryKind = useCategoryKind();
  const palette = chartPalette();

  const metrics = useQuery({
    queryKey: ["metrics"],
    queryFn: api.metrics,
    refetchInterval: 5000,
  });

  const statuses = useQuery({
    queryKey: ["instances"],
    queryFn: api.instances,
    refetchInterval: 15000,
  });

  // Jogadores online por instância (Server List Ping via Core). Uma query por
  // servidor; parados devolvem null e não pesam.
  const playerQueries = useQueries({
    queries: instances.map((i) => ({
      queryKey: ["players-online", i.id],
      queryFn: () => api.playersOnline(i.id),
      refetchInterval: 10000,
      retry: false,
    })),
  });
  const playersById = new Map<string, { online: number; max: number } | null>();
  instances.forEach((i, idx) => playersById.set(i.id, playerQueries[idx]?.data?.players ?? null));
  const totalOnline = [...playersById.values()].reduce((s, p) => s + (p?.online ?? 0), 0);

  // Cada instância tem DOIS conjuntos: mods do servidor e do cliente.
  // Contar só um deles subestimava o total (bug relatado no uso real).
  const TIPOS = ["mod", "mod_client"] as const;
  const contentQueries = useQueries({
    queries: instances.flatMap((i) =>
      TIPOS.map((t) => ({
        queryKey: ["content", i.id, t],
        queryFn: () => api.content(i.id, t),
        retry: false,
      })),
    ),
  });

  const loading = contentQueries.some((q) => q.isLoading);
  const all: { instance: Instance; server: ContentItem[]; client: ContentItem[] }[] =
    instances.map((inst, idx) => ({
      instance: inst,
      server: (contentQueries[idx * 2]?.data as ContentItem[] | undefined) ?? [],
      client: (contentQueries[idx * 2 + 1]?.data as ContentItem[] | undefined) ?? [],
    }));

  const items = all.flatMap((a) => [...a.server, ...a.client]);
  const totalServer = all.reduce((s, a) => s + a.server.length, 0);
  const totalClient = all.reduce((s, a) => s + a.client.length, 0);
  const totalSize = items.reduce((s, i) => s + i.size_bytes, 0);

  const live = (statuses.data ?? instances).filter((i) => i.state === "running").length;

  // Magnitude por entidade (loader) — cores categóricas em ordem fixa.
  const loaderCounts = new Map<string, number>();
  for (const i of items) {
    const l = i.metadata.loader || "Desconhecido";
    loaderCounts.set(l, (loaderCounts.get(l) ?? 0) + 1);
  }
  const loaders = [...loaderCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([label, value], idx) => ({
      label,
      value,
      color: palette[idx % palette.length],
    }));

  // Ranking: maiores mods (série única → cor de destaque, sem legenda).
  // O mesmo mod pode estar em várias instâncias: conta uma vez só.
  const byName = new Map<string, ContentItem>();
  for (const i of items) {
    const key = i.metadata.content_id || i.file.toLowerCase();
    const prev = byName.get(key);
    if (!prev || i.size_bytes > prev.size_bytes) byName.set(key, i);
  }
  const biggest = [...byName.values()]
    .sort((a, b) => b.size_bytes - a.size_bytes)
    .slice(0, 8)
    .map((i) => ({
      label: i.metadata.display_name || i.file,
      value: i.size_bytes,
      hint: `${i.metadata.display_name} — ${formatBytes(i.size_bytes)}`,
    }));

  const perInstance = all.map((a) => ({
    label: a.instance.name,
    value: a.server.length + a.client.length,
    hint: `${a.instance.name}: ${a.server.length} do servidor + ${a.client.length} do cliente`,
  }));

  if (loading && items.length === 0) return <Spinner />;

  return (
    <div className="h-full overflow-y-auto p-4">
      {/* Ocupa a largura disponível; o teto só evita linhas absurdas em ultrawide. */}
      <div className="mx-auto flex w-full max-w-[1900px] flex-col gap-4">
        {/* Primeiro o que se veio ver: quem está no ar. Gráfico é detalhe. */}
        <Panel title="Servidores">
          <div className="flex flex-col gap-1.5">
            {(statuses.data ?? instances).map((i) => (
              <button
                key={i.id}
                type="button"
                onClick={() => onOpen(i.id)}
                className="flex w-full cursor-pointer items-center gap-3 rounded-lg border border-border bg-surface-2 px-3 py-2.5 text-left transition-colors hover:bg-surface-3"
              >
                <span className="truncate text-sm font-medium">{i.name}</span>
                <Badge tone={i.state === "running" ? "green" : i.state === "crashed" ? "red" : "neutral"}>
                  {STATE_LABEL[i.state] ?? i.state}
                </Badge>
                {(() => {
                  const p = playersById.get(i.id);
                  return p ? (
                    <Badge tone="neutral">
                      {p.online}/{p.max} jogadores
                    </Badge>
                  ) : null;
                })()}
                {/* No celular o caminho espremia o nome até virar "Ti…". */}
                <span className="ml-auto hidden truncate font-mono text-xs text-muted md:block">
                  {i.root_dir}
                </span>
              </button>
            ))}
          </div>
        </Panel>

        {metrics.data && (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Gauge
                percent={metrics.data.host.cpu_percent}
                label="CPU"
                detail={`${metrics.data.host.cpu_count} núcleos${
                  metrics.data.host.load_avg.length
                    ? ` · carga ${metrics.data.host.load_avg[0].toFixed(2)}`
                    : ""
                }`}
                color={palette[0]}
              />
              <Gauge
                percent={metrics.data.host.mem_percent}
                label="Memória RAM"
                detail={`${formatBytes(metrics.data.host.mem_used)} de ${formatBytes(
                  metrics.data.host.mem_total,
                )}`}
                color={palette[1]}
              />
              <Gauge
                percent={metrics.data.host.disk_percent}
                label="Armazenamento"
                detail={`${formatBytes(metrics.data.host.disk_used)} de ${formatBytes(
                  metrics.data.host.disk_total,
                )}`}
                color={palette[2]}
              />
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <Panel title="CPU ao longo do tempo">
                <TimeSeries
                  points={metrics.data.history.map((h) => h.cpu)}
                  kind={seriesKind}
                  color={palette[0]}
                  format={(n) => `${n.toFixed(0)}%`}
                />
              </Panel>
              <Panel title="Memória ao longo do tempo">
                <TimeSeries
                  points={metrics.data.history.map((h) => h.mem_percent)}
                  kind={seriesKind}
                  color={palette[1]}
                  format={(n) => `${n.toFixed(0)}%`}
                />
              </Panel>
            </div>

            {metrics.data.instances.some((i) => i.running) && (
              <Panel title="Consumo por servidor">
                <HBarChart
                  data={metrics.data.instances
                    .filter((i) => i.running)
                    .map((i, idx) => ({
                      label: i.name,
                      value: i.mem_bytes,
                      color: palette[idx % palette.length],
                      hint:
                        `${i.name}: ${formatBytes(i.mem_bytes)} · CPU ${i.cpu_percent_total}% ` +
                        `da máquina (${(i.cpu_percent / 100).toFixed(1)} de ${i.cpu_count} núcleos)`,
                    }))}
                  format={formatBytes}
                />
              </Panel>
            )}
          </>
        )}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile
            icon={<Server size={14} />}
            label="Instâncias"
            value={String(instances.length)}
            sub={`${live} online · ${totalOnline} jogador${totalOnline === 1 ? "" : "es"}`}
          />
          <StatTile
            icon={<Package size={14} />}
            label="Mods"
            value={String(items.length)}
            sub={`${totalServer} servidor · ${totalClient} cliente`}
          />
          <StatTile
            icon={<HardDrive size={14} />}
            label="Tamanho total"
            value={formatBytes(totalSize)}
            sub="somando todas as instâncias"
          />
          <StatTile
            icon={<Boxes size={14} />}
            label="Loaders"
            value={String(loaders.length)}
            sub={loaders.map((l) => l.label).join(", ") || "—"}
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
          <Panel title="Mods por loader">
            <CategoryChart data={loaders} kind={categoryKind} />
          </Panel>

          <Panel title="Mods por instância">
            <CategoryChart data={perInstance} kind={categoryKind} />
          </Panel>

          {/* Ranking por tamanho: barras sempre — rosca/pizza são para
              composição, e 8 fatias de bytes não se comparam a olho. */}
          <Panel
            title="Maiores mods"
            aside={<span className="text-xs text-muted">top 8</span>}
            className="lg:col-span-2 2xl:col-span-1"
          >
            <HBarChart data={biggest} format={formatBytes} />
          </Panel>
        </div>
      </div>
    </div>
  );
}
