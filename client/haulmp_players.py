"""Read the current HaulMP session and fetch nearby players from its public map."""

import json
import math
import os
import re
from urllib.request import Request, urlopen


SERVERS = {"Europe 1": "europe1", "Traffic 1": "traffic", "Events": "events"}
PICK = re.compile(rb"^\[net\] server picked: ([^,]+), [a-z0-9.-]+\.haulmp\.com:\d+$")
READY = re.compile(rb"^\[ADMISSION\].*\bready=([01])(?:\s|$)")
FEED = "https://map.haulmp.com/api/live"
INTERVAL = 3
MAX_BYTES = 4_000_000


class Session:
    def __init__(self):
        self.reset()

    def reset(self):
        self.path = None
        self.identity = None
        self.offset = 0
        self.server = None
        self.ready = False

    def read(self, path, started_at=None):
        if path != self.path:
            self.reset()
            self.path = path
        if path is None:
            return None
        try:
            with path.open("rb") as log:
                stat = os.fstat(log.fileno())
                if started_at is not None and stat.st_mtime < started_at:
                    self.reset()
                    return None
                identity = (stat.st_dev, stat.st_ino, started_at)
                if self.identity != identity or stat.st_size < self.offset:
                    self.reset()
                    self.path, self.identity = path, identity
                log.seek(self.offset)
                for line in log:
                    if not line.endswith(b"\n"):
                        break
                    self.offset += len(line)
                    line = line.rstrip()
                    pick = PICK.fullmatch(line)
                    if pick:
                        self.server = SERVERS.get(pick[1].decode("ascii", "replace"))
                        self.ready = False
                    elif (ready := READY.match(line)):
                        self.ready = ready[1] == b"1"
        except OSError:
            self.reset()
        return self.server if self.ready else None


def nearby(snapshot, position):
    if snapshot.get("online") is not True:
        return []
    x, z = position
    players = []
    for player in snapshot.get("players", ()):
        if not isinstance(player, dict) or player.get("ghost"):
            continue
        px, pz = player.get("x"), player.get("z")
        ident = player.get("id")
        if type(ident) not in (str, int) or len(str(ident)) > 64:
            continue
        if any(type(value) not in (int, float) or not -500000 <= value <= 500000 for value in (px, pz)):
            continue
        distance = math.hypot(px - x, pz - z)
        if 6 <= distance <= 3000:
            name = player.get("name")
            players.append((distance, {
                "id": ident, "x": round(px, 1), "z": round(pz, 1),
                "name": name[:64] if isinstance(name, str) else "",
            }))
    return [player for _, player in sorted(players, key=lambda entry: entry[0])[:32]]


def fetch(server, position):
    if server not in SERVERS.values():
        return []
    try:
        request = Request(f"{FEED}?server={server}", headers={
            "User-Agent": "Truck Dash (HaulMP player map)",
            "Accept": "application/json",
        })
        with urlopen(request, timeout=4) as response:
            snapshot = json.loads(response.read(MAX_BYTES))
        return nearby(snapshot, position)
    except (OSError, ValueError, TypeError, AttributeError):
        return []
