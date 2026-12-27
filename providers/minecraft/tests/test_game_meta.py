"""Detecção de versão/loader dos arquivos do servidor."""

import pytest
from aether_provider_minecraft.server.container import (
    PROVISION_SCHEMA,
    build_container_spec,
    provision,
)
from aether_provider_minecraft.server.game_meta import catalog_context, detect_game_metadata
from aether_sdk import LaunchContext


def _neoforge_dir(root, versao, artefato="neoforge"):
    (root / "libraries" / "net" / "neoforged" / artefato / versao).mkdir(parents=True)


@pytest.mark.parametrize(
    ("versao", "minecraft"),
    [
        ("20.2.86", "1.20.2"),
        ("21.0.167", "1.21"),
        ("21.1.77", "1.21.1"),
        ("21.10.5-beta", "1.21.10"),
        ("26.1.0.5-beta", "26.1"),
        ("26.4.1.7-beta", "26.4.1"),
    ],
)
def test_neoforge_revela_a_versao_do_minecraft(tmp_path, versao, minecraft):
    """Regressão: a pasta do NeoForge não tem o hífen que a detecção exigia, então
    ela nunca casava. O manifesto do sync saía sem o loader e o launcher abria o
    jogo sem os mods."""
    _neoforge_dir(tmp_path, versao)
    assert detect_game_metadata(tmp_path, {}) == {
        "minecraft": minecraft,
        "loader": "neoforge",
        "loader_version": versao,
    }


def test_neoforge_de_1_20_1_usa_o_nome_antigo(tmp_path):
    _neoforge_dir(tmp_path, "1.20.1-47.1.106", artefato="forge")
    meta = detect_game_metadata(tmp_path, {})
    assert meta == {"minecraft": "1.20.1", "loader": "neoforge", "loader_version": "47.1.106"}


def test_neoforge_compara_versoes_como_numero(tmp_path):
    _neoforge_dir(tmp_path, "21.1.9")
    _neoforge_dir(tmp_path, "21.1.77")
    assert detect_game_metadata(tmp_path, {})["loader_version"] == "21.1.77"


def test_neoforge_de_snapshot_nao_inventa_versao(tmp_path):
    _neoforge_dir(tmp_path, "26.1.0.0-alpha.1+snapshot-1")
    assert detect_game_metadata(tmp_path, {}) is None


@pytest.mark.parametrize("tipo", ["FORGE", "NEOFORGE"])
def test_o_tipo_escolhido_desempata_forge_e_neoforge(tmp_path, tipo):
    """Trocar de loader deixa a instalação antiga no disco."""
    _forge_dir(tmp_path, "1.21.1", "52.0.1")
    _neoforge_dir(tmp_path, "21.1.77")
    pd = {"container": {"type": tipo, "version": "1.21.1"}}
    assert detect_game_metadata(tmp_path, pd)["loader"] == tipo.lower()


def test_criar_servidor_neoforge(tmp_path):
    """Do formulário ao container: o itzg instala o loader pelo TYPE."""
    tipo = next(f for f in PROVISION_SCHEMA.fields if f.key == "type")
    assert "NEOFORGE" in tipo.options

    dados = provision(tmp_path, {"type": "NEOFORGE", "version": "1.21.1", "eula": "true"})
    spec = build_container_spec(LaunchContext(root_dir=tmp_path, provider_data=dados))
    assert spec.env["TYPE"] == "NEOFORGE"
    assert spec.env["VERSION"] == "1.21.1"
    assert catalog_context(dados) == ("1.21.1", "neoforge")


def _forge_dir(root, mc, forge):
    d = root / "libraries" / "net" / "minecraftforge" / "forge" / f"{mc}-{forge}"
    d.mkdir(parents=True)
    (d / "marker").write_text("x")


def test_prefere_a_versao_configurada_e_nao_a_maior(tmp_path):
    """Regressão: trocar 1.20.1 → 26.2 e voltar deixa as duas instalações no
    disco. A detecção pegava a maior por nome (26.2) mesmo com o servidor de
    volta em 1.20.1, e o manifesto do sync saía com a versão errada."""
    _forge_dir(tmp_path, "1.20.1", "47.4.10")
    _forge_dir(tmp_path, "26.2", "65.0.6")

    pd = {"container": {"type": "FORGE", "version": "1.20.1"}}
    meta = detect_game_metadata(tmp_path, pd)
    assert meta == {"minecraft": "1.20.1", "loader": "forge", "loader_version": "47.4.10"}


def test_sem_versao_alvo_pega_a_mais_nova(tmp_path):
    """Pasta adotada (sem bloco container): mantém o comportamento de pegar a
    instalação mais recente."""
    _forge_dir(tmp_path, "1.20.1", "47.4.10")
    _forge_dir(tmp_path, "1.19.2", "43.0.0")

    meta = detect_game_metadata(tmp_path, {})
    assert meta["minecraft"] == "1.20.1"


def test_override_explicito_vence(tmp_path):
    _forge_dir(tmp_path, "1.20.1", "47.4.10")
    pd = {"game": {"minecraft": "1.7.10", "loader": "forge"}}
    assert detect_game_metadata(tmp_path, pd)["minecraft"] == "1.7.10"
