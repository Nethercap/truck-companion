import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import URLError

from haulmp_players import Session, fetch, nearby


class HaulmpPlayersTest(unittest.TestCase):
    def test_only_admitted_server_of_this_process(self):
        traffic = b"[net] server picked: Traffic 1, eu2.haulmp.com:9984\n"
        europe = b"[net] server picked: Europe 1, eu1.haulmp.com:9999\n"
        ready = b"[ADMISSION] sdk=1 truck_name=1 position=1 joining=0 ready=1"
        session = Session()
        with tempfile.TemporaryDirectory() as tmp:
            log = Path(tmp) / "haulmp-runtime-123.log"
            log.write_bytes(b"[net] eu1.haulmp.com resolved -> 192.0.2.1:9999\n" + traffic + ready)
            self.assertIsNone(session.read(log))
            with log.open("ab") as stream:
                stream.write(b"\n")
            self.assertEqual(session.read(log), "traffic")
            with log.open("ab") as stream:
                stream.write(europe)
            self.assertIsNone(session.read(log))
            with log.open("ab") as stream:
                stream.write(ready + b"\n")
            self.assertEqual(session.read(log), "europe1")
            with log.open("ab") as stream:
                stream.write(b"[ADMISSION] sdk=1 ready=0\n")
            self.assertIsNone(session.read(log))
            log.write_bytes(traffic + ready + b"\n")
            self.assertEqual(session.read(log), "traffic")
            os.utime(log, (10, 10))
            self.assertIsNone(session.read(log, started_at=20))
            self.assertIsNone(session.read(log.with_name("haulmp-runtime-456.log")))

    def test_nearest_players_and_outage(self):
        players = [{"id": k, "name": str(k), "x": k * 10, "z": 0} for k in reversed(range(45))]
        players[0]["ghost"] = True
        players.extend([{"id": 100, "x": float("inf"), "z": 0}, {"id": 101, "x": 4000, "z": 0}])
        self.assertEqual([player["id"] for player in nearby({"online": True, "players": players}, (0, 0))],
                         list(range(1, 33)))
        self.assertEqual(nearby({"online": False, "players": players}, (0, 0)), [])
        with patch("haulmp_players.urlopen", side_effect=URLError("offline")):
            self.assertEqual(fetch("traffic", (0, 0)), [])
