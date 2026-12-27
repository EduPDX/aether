"""Detects which Minecraft build (version + mod loader) a server dir runs.

Detection order:

1. Explicit ``provider_data["game"]`` (admin override).
2. Forge/NeoForge library layout: ``libraries/net/minecraftforge/forge/
   <mc>-<forge>/`` or ``libraries/net/neoforged/neoforge/<neoforge>/``
   (created by the installers).
3. Version pattern in server jar names.
"""

import re
from pathlib import Path

_FORGE_DIR = re.compile(r"^([\d.]+)-([\d.]+)")
_NEOFORGE_DIR = re.compile(r"^(\d+)\.(\d+)\.(\d+)(?:\.(\d+))?(?:-beta)?$")
_JAR_VERSION = re.compile(r"(?:minecraft_server[._-]?|server[._-]?)?(1\.\d{1,2}(?:\.\d{1,2})?)")


def _parse_forge(name: str) -> tuple[str, str] | None:
    """``1.20.1-47.2.0`` → (Minecraft, loader)."""
    m = _FORGE_DIR.match(name)
    return (m.group(1), m.group(2)) if m else None


def _parse_neoforge(name: str) -> tuple[str, str] | None:
    """A pasta do NeoForge só tem a versão do loader; a do jogo sai dela.

    Três números seguem o Minecraft 1.x (``21.1.77`` → 1.21.1, ``21.0.167`` →
    1.21); quatro seguem a numeração por ano (``26.1.0.5`` → 26.1, ``26.4.1.7``
    → 26.4.1). Alphas de snapshot não casam: não dizem a versão exata do jogo.
    """
    m = _NEOFORGE_DIR.match(name)
    if not m:
        return None
    a, b, c, d = m.groups()
    if d is None:
        return (f"1.{a}" if b == "0" else f"1.{a}.{b}"), name
    return (f"{a}.{b}" if c == "0" else f"{a}.{b}.{c}"), name


_LAYOUTS = (
    ("forge", "libraries/net/minecraftforge/forge", _parse_forge),
    ("neoforge", "libraries/net/neoforged/neoforge", _parse_neoforge),
    # O NeoForge de 1.20.1 ainda saía com o nome e a numeração do Forge.
    ("neoforge", "libraries/net/neoforged/forge", _parse_forge),
)


def _numeros(versao: str) -> tuple[int, ...]:
    """Para comparar como número: por texto, ``21.1.9`` ganharia de ``21.1.77``."""
    return tuple(int(n) for n in versao.split("-")[0].split(".") if n)


def detect_game_metadata(root: Path, provider_data: dict) -> dict | None:
    explicit = provider_data.get("game")
    if isinstance(explicit, dict) and explicit.get("minecraft"):
        return explicit

    # A versão-alvo (instância provisionada) desempata quando o volume tem sobra
    # de outra versão: trocar de versão deixa a instalação antiga no disco, e
    # pegar a "maior por nome" apontaria para a errada — ex.: um 1.20.1 que virou
    # 26.2 e voltou continuaria detectando 26.2. O tipo desempata pelo mesmo
    # motivo: quem trocou Forge por NeoForge tem os dois no disco.
    container = provider_data.get("container") or {}
    alvo = container.get("version") or ""
    tipo = str(container.get("type") or "").lower()

    achados: list[tuple[str, str, str]] = []
    for loader, maven_path, parse in _LAYOUTS:
        base = root / maven_path
        if not base.is_dir():
            continue
        for child in base.iterdir():
            versoes = parse(child.name)
            if versoes:
                achados.append((loader, *versoes))

    if achados:
        # Sem alvo nem tipo (pasta adotada), fica o Forge e, nele, o mais novo.
        loader, minecraft, loader_version = max(
            achados,
            key=lambda a: (a[0] == tipo, a[1] == alvo, a[0] == "forge", *map(_numeros, a[1:])),
        )
        return {"minecraft": minecraft, "loader": loader, "loader_version": loader_version}

    for jar in root.glob("*.jar"):
        m = _JAR_VERSION.search(jar.name.lower())
        if m and m.group(1).startswith("1."):
            return {"minecraft": m.group(1), "loader": "vanilla"}
    return None


# O formulário de criação usa os rótulos do jogo (FORGE, FABRIC…); o Modrinth
# usa os nomes do loader em minúsculo. VANILLA não tem loader de mods e PAPER
# usa plugins — mas ambos ganham o mapeamento mais próximo para o filtro por
# versão continuar valendo.
_TYPE_TO_LOADER = {
    "FORGE": "forge",
    "NEOFORGE": "neoforge",
    "FABRIC": "fabric",
    "QUILT": "quilt",
    "PAPER": "paper",
    # VANILLA: ausente de propósito — sem loader, o catálogo não filtra por ele.
}


def catalog_context(provider_data: dict) -> tuple[str | None, str | None]:
    """Versão do jogo e loader para filtrar o catálogo de mods.

    Uma instância nasce de dois jeitos e guarda essa informação em lugares
    diferentes — é a origem do bug que fazia o catálogo baixar mod de qualquer
    versão:

    - **provisionada** (servidor criado do zero): versão e tipo vivem no bloco
      ``container``, e o tipo vem em maiúsculo do formulário;
    - **adotada** (pasta existente): vêm da detecção dos arquivos, no bloco
      ``game``, já no formato do loader.

    Devolve ``(None, None)`` quando não dá para saber — melhor não filtrar do
    que filtrar por um valor inválido e não achar nada.
    """
    dados = provider_data or {}

    container = dados.get("container") or {}
    version = container.get("version")
    loader = _TYPE_TO_LOADER.get(str(container.get("type") or "").upper())

    game = dados.get("game") or {}
    version = version or game.get("minecraft")
    loader = loader or game.get("loader")

    # LATEST não é uma versão concreta (só se resolve quando o servidor sobe);
    # vanilla não carrega jar de mod. Nos dois casos, some com o filtro daquele
    # eixo em vez de travar a busca inteira.
    if version and str(version).upper() == "LATEST":
        version = None
    if loader in (None, "", "vanilla"):
        loader = None
    return version, loader
