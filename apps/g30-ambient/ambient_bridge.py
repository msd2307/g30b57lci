import socket
import struct
import threading
import time
import json
from http.server import BaseHTTPRequestHandler, HTTPServer

ZGW_IP = "169.254.199.99"
DOIP_PORT = 13400
SRC_ADDR = 0x00F4
ECU_BDC = 0x0040  # Центральный блок кузова BDC_BODY3 (управление LIN Ambient)

# DID управления RGB-контурами салона в BDC_BODY3 (уточняется под CAFD BDC на G30 LCI)
DID_AMBIENT_RGB = 0xD140

M_COLORS = [
    (0, 154, 218),   # M Light Blue
    (0, 51, 141),    # M Dark Blue
    (230, 0, 0),     # M Red
]

state = {
    "dynamic": False,
    "r": 0,
    "g": 154,
    "b": 218,
    "brightness": 100
}

class BDCAmbientController:
    def __init__(self):
        self.sock = None

    def connect(self):
        try:
            self.sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            self.sock.settimeout(0.8)
            self.sock.connect((ZGW_IP, DOIP_PORT))
            req = struct.pack("!BBHLHBBI", 0x02, 0xFD, 0x0005, 7, SRC_ADDR, 0x00, 0x00000000)
            self.sock.sendall(req)
            self.sock.recv(64)
            return True
        except Exception:
            self.sock = None
            return False

    def send_uds(self, payload):
        if not self.sock and not self.connect():
            return
        try:
            header = struct.pack("!BBHLHH", 0x02, 0xFD, 0x8001, 4 + len(payload), SRC_ADDR, ECU_BDC)
            self.sock.sendall(header + payload)
        except Exception:
            self.sock = None

    def set_rgb(self, r, g, b, brightness):
        scale = max(10, min(100, brightness)) / 100.0
        rr = int(r * scale)
        gg = int(g * scale)
        bb = int(b * scale)
        # 0x10 0x03 (Extended Session) -> 0x2F <DID> 0x03 (ShortTermAdjustment) <R> <G> <B> <Dim>
        self.send_uds(b"\x10\x03")
        cmd = struct.pack("!BHBBBBB", 0x2F, DID_AMBIENT_RGB, 0x03, rr, gg, bb, int(brightness))
        self.send_uds(cmd)

    def reset_to_oem(self):
        # 0x2F <DID> 0x00 (ReturnControlToECU — возврат штатной подсветки iDrive)
        cmd = struct.pack("!BHB", 0x2F, DID_AMBIENT_RGB, 0x00)
        self.send_uds(cmd)

ctrl = BDCAmbientController()

def flow_worker():
    idx = 0
    while True:
        if not state["dynamic"]:
            time.sleep(0.1)
            continue
        r, g, b = M_COLORS[idx % len(M_COLORS)]
        ctrl.set_rgb(r, g, b, state["brightness"])
        idx += 1
        time.sleep(1.2)

class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        length = int(self.headers.get("Content-Length", 0))
        body = json.loads(self.rfile.read(length).decode("utf-8"))
        action = body.get("action")

        if action == "reset":
            state["dynamic"] = False
            ctrl.reset_to_oem()
            msg = "Возвращена штатная подсветка iDrive 7"
        else:
            state["r"] = body.get("r", state["r"])
            state["g"] = body.get("g", state["g"])
            state["b"] = body.get("b", state["b"])
            state["brightness"] = body.get("brightness", state["brightness"])

            if body.get("preset") == "m_tricolor":
                state["dynamic"] = True
                msg = f"Запущен M Tricolor Flow • Яркость {state['brightness']}%"
            else:
                if action == "set":
                    state["dynamic"] = False
                ctrl.set_rgb(state["r"], state["g"], state["b"], state["brightness"])
                msg = f"Установлен RGB({state['r']}, {state['g']}, {state['b']}) • {state['brightness']}%"

        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(json.dumps({"status": msg}).encode("utf-8"))

if __name__ == "__main__":
    threading.Thread(target=flow_worker, daemon=True).start()
    HTTPServer(("127.0.0.1", 8768), Handler).serve_forever()
