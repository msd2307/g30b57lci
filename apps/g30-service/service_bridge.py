import socket
import struct
import json
from http.server import BaseHTTPRequestHandler, HTTPServer

ZGW_IP = "169.254.199.99"
DOIP_PORT = 13400
SRC_ADDR = 0x00F4

ECUS = {
    "0012": 0x0012,  # DDE
    "0018": 0x0018,  # EGS
    "0040": 0x0040,  # BDC_BODY3
    "0043": 0x0043,  # FLM2_L
    "0044": 0x0044,  # FLM2_R
    "0061": 0x0061,  # ATM2
}

class DoIPDiagnostics:
    def __init__(self):
        self.sock = None

    def connect(self):
        try:
            self.sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            self.sock.settimeout(0.5)
            self.sock.connect((ZGW_IP, DOIP_PORT))
            req = struct.pack("!BBHLHBBI", 0x02, 0xFD, 0x0005, 7, SRC_ADDR, 0x00, 0x00000000)
            self.sock.sendall(req)
            self.sock.recv(64)
            return True
        except Exception:
            self.sock = None
            return False

    def send_uds(self, target, payload):
        if not self.sock and not self.connect():
            return None
        try:
            header = struct.pack("!BBHLHH", 0x02, 0xFD, 0x8001, 4 + len(payload), SRC_ADDR, target)
            self.sock.sendall(header + payload)
            return self.sock.recv(512)
        except Exception:
            self.sock = None
            return None

    def read_dtc(self, target):
        # UDS ReadDTCInformation (0x19 0x02 0x09 -> подтверждённые/активные ошибки)
        resp = self.send_uds(target, b"\x19\x02\x09")
        if not resp:
            return {"online": False, "codes": []}
        idx = resp.find(b"\x59\x02")
        if idx == -1:
            return {"online": True, "codes": []}
        # После 0x59 0x02 <StatusAvailabilityMask> идут записи по 4 байта (3 байта DTC + 1 байт статуса)
        dtc_bytes = resp[idx + 3:]
        codes = []
        for i in range(0, len(dtc_bytes) - 3, 4):
            code_hex = f"{dtc_bytes[i]:02X}{dtc_bytes[i+1]:02X}{dtc_bytes[i+2]:02X}"
            codes.append(code_hex)
        return {"online": True, "codes": codes}

    def clear_dtc(self, target):
        # UDS ClearDiagnosticInformation (0x14 FF FF FF -> сброс всех групп ошибок)
        self.send_uds(target, b"\x14\xFF\xFF\xFF")

diag = DoIPDiagnostics()

class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        if self.path == "/scan":
            results = {key: diag.read_dtc(addr) for key, addr in ECUS.items()}
            total = sum(len(v["codes"]) for v in results.values())
            msg = f"Сканирование завершено • Найдено ошибок: {total}"
            self._reply({"status": msg, "results": results})

        elif self.path == "/clear":
            for addr in ECUS.values():
                diag.clear_dtc(addr)
            results = {key: diag.read_dtc(addr) for key, addr in ECUS.items()}
            self._reply({"status": "Команда сброса DTC отправлена во все блоки", "results": results})

    def _reply(self, payload):
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(json.dumps(payload).encode("utf-8"))

if __name__ == "__main__":
    HTTPServer(("127.0.0.1", 8767), Handler).serve_forever()
