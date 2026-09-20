"""RCON — a lista COMPLETA de jogadores online, direto do servidor.

O Server List Ping (``status.py``) só publica uma *amostra* dos jogadores, e em
servidor modded ela costuma vir vazia ou com um nome só — insuficiente para
mostrar "quem está online". O comando ``list`` do servidor, por outro lado, é a
verdade: devolve todos os nomes. Ele chega até aqui via RCON, o mesmo protocolo
que qualquer ferramenta de administração usa.

É puro protocolo (Source RCON sobre TCP), sem dependência externa — como o SLP.
As credenciais saem do ``server.properties`` do próprio servidor; nunca deixam o
servidor. Quando o RCON está desligado ou falha, o chamador cai de volta no SLP.
"""

from __future__ import annotations

import re
import socket
import struct
from pathlib import Path

# Tipos de pacote do Source RCON (a resposta a um comando vem como tipo 0).
_AUTH = 3
_EXEC = 2

# Minecraft colore a saída de console com §x; tira antes de parsear os nomes.
_COLOR = re.compile("§.")
_NAME = re.compile(r"[A-Za-z0-9_]{1,16}")


def _read_properties(root: Path) -> dict[str, str]:
    arq = root / "server.properties"
    if not arq.is_file():
        return {}
    props: dict[str, str] = {}
    for linha in arq.read_text(encoding="utf-8", errors="replace").splitlines():
        if "=" in linha and not linha.lstrip().startswith("#"):
            chave, valor = linha.split("=", 1)
            props[chave.strip()] = valor.strip()
    return props


def rcon_credentials(root: Path) -> tuple[int, str] | None:
    """Porta e senha do RCON, ou ``None`` se desligado/sem senha.

    Sem senha o Minecraft recusa a autenticação, então tratar como desligado
    evita uma tentativa que só ia falhar.
    """
    props = _read_properties(root)
    if props.get("enable-rcon", "false").lower() != "true":
        return None
    password = props.get("rcon.password", "")
    if not password:
        return None
    try:
        port = int(props.get("rcon.port", "25575"))
    except ValueError:
        return None
    return port, password


def parse_list(text: str) -> list[str]:
    """Extrai os nomes da saída do comando ``list``.

    O formato vanilla é ``There are 3 of a max of 20 players online: a, b, c``;
    mods mudam o texto antes dos dois-pontos e colorem a linha. Por isso o corte
    é no ÚLTIMO ``:`` e cada nome é validado — assim texto extra ou uma variação
    de formato não vira um "jogador" fantasma.
    """
    text = _COLOR.sub("", text).strip()
    if ":" not in text:
        return []
    _, _, tail = text.rpartition(":")
    nomes = []
    for pedaco in tail.split(","):
        m = _NAME.search(pedaco.strip())
        if m:
            nomes.append(m.group(0))
    # Ordena estável (casefold) e remove repetidos, casando com o contrato do SLP.
    return sorted(dict.fromkeys(nomes), key=str.casefold)


def _packet(request_id: int, typ: int, body: str) -> bytes:
    data = struct.pack("<ii", request_id, typ) + body.encode("utf-8") + b"\x00\x00"
    return struct.pack("<i", len(data)) + data


def _recv_exact(sock: socket.socket, n: int) -> bytes:
    buf = bytearray()
    while len(buf) < n:
        chunk = sock.recv(n - len(buf))
        if not chunk:
            raise ConnectionError("conexão RCON fechada")
        buf.extend(chunk)
    return bytes(buf)


def _read_packet(sock: socket.socket) -> tuple[int, int, str]:
    length = struct.unpack("<i", _recv_exact(sock, 4))[0]
    if length < 10 or length > 4_200_000:
        raise ValueError("tamanho de pacote RCON inválido")
    payload = _recv_exact(sock, length)
    request_id, typ = struct.unpack("<ii", payload[:8])
    body = payload[8:-2].decode("utf-8", "replace")
    return request_id, typ, body


def _command(host: str, port: int, password: str, command: str, timeout: float = 2.5) -> str | None:
    """Autentica e executa um comando; ``None`` em qualquer falha."""
    try:
        with socket.create_connection((host, port), timeout=timeout) as sock:
            sock.settimeout(timeout)
            sock.sendall(_packet(1, _AUTH, password))
            # A resposta de auth é um pacote tipo 2 com id 1 (ok) ou -1 (recusado).
            # Alguns servidores mandam um tipo 0 vazio antes; ignora até o tipo 2.
            for _ in range(3):
                rid, typ, _body = _read_packet(sock)
                if typ == _EXEC:
                    if rid == -1:
                        return None  # senha errada
                    break
            else:
                return None
            sock.sendall(_packet(2, _EXEC, command))
            _rid, _typ, body = _read_packet(sock)
            return body
    except (OSError, ValueError, struct.error):
        return None


def online_player_names(
    root: Path, host: str = "127.0.0.1", timeout: float = 2.5
) -> list[str] | None:
    """Nomes de todos os jogadores online via ``list``; ``None`` se indisponível.

    ``None`` significa "não deu para saber" (RCON desligado ou falhou) — aí o
    chamador usa a amostra do SLP. Uma lista vazia significa "ninguém online".
    """
    creds = rcon_credentials(root)
    if creds is None:
        return None
    port, password = creds
    resp = _command(host, port, password, "list", timeout)
    if resp is None:
        return None
    return parse_list(resp)
