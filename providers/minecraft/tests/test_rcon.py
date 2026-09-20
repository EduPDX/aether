from aether_provider_minecraft.server.rcon import parse_list, rcon_credentials


def test_parse_list_vanilla():
    txt = "There are 3 of a max of 20 players online: Edu_PDX, Danonep2, Yamito"
    assert parse_list(txt) == ["Danonep2", "Edu_PDX", "Yamito"]


def test_parse_list_vazio_sem_ninguem():
    assert parse_list("There are 0 of a max of 20 players online:") == []


def test_parse_list_tira_cor_e_dedupe():
    # Mods colorem a linha (§a...) e às vezes repetem um nome; o corte é no
    # último ':' e cada nome é validado, então texto extra não vira jogador.
    txt = "§aOnline (2): §fEdu_PDX, Edu_PDX, Rapha"
    assert parse_list(txt) == ["Edu_PDX", "Rapha"]


def test_parse_list_ignora_tokens_invalidos():
    # Nada casa o formato de nome -> lista vazia, sem inventar fantasma.
    assert parse_list("Sem jogadores no momento.") == []


def test_rcon_credentials_desligado(tmp_path):
    (tmp_path / "server.properties").write_text(
        "enable-rcon=false\nrcon.port=25575\nrcon.password=x\n", encoding="utf-8"
    )
    assert rcon_credentials(tmp_path) is None


def test_rcon_credentials_ligado_sem_senha_e_none(tmp_path):
    (tmp_path / "server.properties").write_text(
        "enable-rcon=true\nrcon.port=25575\nrcon.password=\n", encoding="utf-8"
    )
    assert rcon_credentials(tmp_path) is None


def test_rcon_credentials_ligado(tmp_path):
    (tmp_path / "server.properties").write_text(
        "enable-rcon=true\nrcon.port=25580\nrcon.password=segredo\n", encoding="utf-8"
    )
    assert rcon_credentials(tmp_path) == (25580, "segredo")
