import socket
import struct
import threading
import time
import json
from http.server import BaseHTTPRequestHandler, HTTPServer

ZGW_IP = "169.254.199.99"
DOIP_PORT = 13400

SRC_ADDR = 0x00F4
FLM2_LEFT = 0x0043
FLM2_RIGHT = 0x0044

DID_HIGH_BEAM = 0xD011
DID_DRL = 0xD012

state = {
    "running": False,
    "mode": None,
    "interval": 0.09
}

def build_doip_uds(target_addr, uds_payload):
    length = 4 + len(uds_payload)
    header = struct.pack("!BBHLHH", 0x02, 0xFD, 0x8001, length, SRC_ADDR, target_addr)
    return header + uds_payload

class FLM2Controller:
    def __init__(self):
        self.sock = None

    def connect(self):
        try:
            self.sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            self.sock.settimeout(1.0)
            self.sock.connect((ZGW_IP, DOIP_PORT))
            routing_req = struct.pack("!BBHLHBBI", 0x02, 0xFD, 0x0005, 7, SRC_ADDR, 0x00, 0x00000000)
            self.sock.sendall(routing_req)
            self.sock.recv(64)
            return True
        except Exception:
            self.sock = None
            return False

    def send_uds(self, target, payload):
        if not self.sock and not self.connect():
            return
        try:
            self.sock.sendall(build_doip_uds(target, payload))
        except Exception:
            self.sock = None

    def set_light(self, target, did, on):
        self.send_uds(target, b"\x10\x03")
        val = b"\x01" if on else b"\x00"
        cmd = struct.pack("!BHB", 0x2F, did, 0x03) + val
        self.send_uds(target, cmd)

    def release_control(self, target, did):
        cmd = struct.pack("!BHB", 0x2F, did, 0x00)
        self.send_uds(target, cmd)

ctrl = FLM2Controller()

def worker():
    while True:
        if not state["running"]:
            time.sleep(0.05)
            continue

        mode = state["mode"]
        dt = max(0.06, state["interval"])

        if mode == "alt_hb":
            ctrl.set_light(FLM2_LEFT, DID_HIGH_BEAM, True)
            time.sleep(dt)
            ctrl.set_light(FLM2_LEFT, DID_HIGH_BEAM, False)
            ctrl.set_light(FLM2_RIGHT, DID_HIGH_BEAM, True)
            time.sleep(dt)
            ctrl.set_light(FLM2_RIGHT, DID_HIGH_BEAM, False)

        elif mode == "double_alt":
            for side in (FLM2_LEFT, FLM2_RIGHT):
                for _ in range(2):
                    if not state["running"]:
                        break
                    ctrl.set_light(side, DID_HIGH_BEAM, True)
                    time.sleep(dt * 0.7)
                    ctrl.set_light(side, DID_HIGH_BEAM, False)
                    time.sleep(dt * 0.7)

        elif mode == "sync_hb":
            ctrl.set_light(FLM2_LEFT, DID_HIGH_BEAM, True)
            ctrl.set_light(FLM2_RIGHT, DID_HIGH_BEAM, True)
            time.sleep(dt)
            ctrl.set_light(FLM2_LEFT, DID_HIGH_BEAM, False)
            ctrl.set_light(FLM2_RIGHT, DID_HIGH_BEAM, False)
            time.sleep(dt)

        elif mode == "drl_alt":
            ctrl.set_light(FLM2_LEFT, DID_DRL, True)
            time.sleep(dt)
            ctrl.set_light(FLM2_LEFT, DID_DRL, False)
            ctrl.set_light(FLM2_RIGHT, DID_DRL, True)
            time.sleep(dt)
            ctrl.set_light(FLM2_RIGHT, DID_DRL, False)

        elif mode == "pulse_3":
            for side in (FLM2_LEFT, FLM2_RIGHT):
                for _ in range(3):
                    if not state["running"]:
                        break
                    ctrl.set_light(side, DID_HIGH_BEAM, True)
                    time.sleep(dt * 0.55)
                    ctrl.set_light(side, DID_HIGH_BEAM, False)
                    time.sleep(dt * 0.55)

        elif mode == "test_once":
            ctrl.set_light(FLM2_LEFT, DID_HIGH_BEAM, True)
            time.sleep(0.25)
            ctrl.set_light(FLM2_LEFT, DID_HIGH_BEAM, False)
            ctrl.set_light(FLM2_RIGHT, DID_HIGH_BEAM, True)
            time.sleep(0.25)
            ctrl.set_light(FLM2_RIGHT, DID_HIGH_BEAM, False)
            state["running"] = False

class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        length = int(self.headers.get("Content-Length", 0))
        body = json.loads(self.rfile.read(length).decode("utf-8"))
        action = body.get("action")

        if action in ("start", "update"):
            state["mode"] = body.get("mode", state["mode"])
            state["interval"] = body.get("interval_ms", 90) / 1000.0
            state["running"] = True
            msg = f"Активен режим: {state['mode']} ({int(state['interval']*1000)} мс)"
        else:
            state["running"] = False
            for side in (FLM2_LEFT, FLM2_RIGHT):
                ctrl.release_control(side, DID_HIGH_BEAM)
                ctrl.release_control(side, DID_DRL)
            msg = "Остановлено • Управление возвращено блокам FLM2"

        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(json.dumps({"status": msg}).encode("utf-8"))

if __name__ == "__main__":
    threading.Thread(target=worker, daemon=True).start()
    HTTPServer(("127.0.0.1", 8765), Handler).serve_forever()
