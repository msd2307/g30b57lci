import socket
import struct
import json
from http.server import BaseHTTPRequestHandler, HTTPServer

ZGW_IP = "169.254.199.99"
DOIP_PORT = 13400
SRC_ADDR = 0x00F4

ECU_DDE = 0x0012   # Блок управления дизелем B57 (DDE8)
ECU_EGS = 0x0018   # Блок управления АКПП ZF 8HP

# Стандартные DID UDS (ReadDataByIdentifier 0x22) для B57 / ZF8HP
DID_COOLANT = 0xF405
DID_BOOST = 0xF40B
DID_VOLTAGE = 0xF442
DID_OIL_TEMP = 0x5813      # Температура масла двигателя (уточняется под софт DDE8)
DID_EGT_DPF = 0x5821       # Температура ОГ перед сажевым фильтром
DID_SOOT_MASS = 0x5824     # Расчётная масса сажи в DPF
DID_ATF_TEMP = 0x4012      # Температура масла АКПП ZF 8HP

class DoIPReader:
    def __init__(self):
        self.sock = None

    def connect(self):
        try:
            self.sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            self.sock.settimeout(0.4)
            self.sock.connect((ZGW_IP, DOIP_PORT))
            req = struct.pack("!BBHLHBBI", 0x02, 0xFD, 0x0005, 7, SRC_ADDR, 0x00, 0x00000000)
            self.sock.sendall(req)
            self.sock.recv(64)
            return True
        except Exception:
            self.sock = None
            return False

    def read_did(self, target, did):
        if not self.sock and not self.connect():
            return None
        try:
            payload = struct.pack("!BH", 0x22, did)
            header = struct.pack("!BBHLHH", 0x02, 0xFD, 0x8001, 4 + len(payload), SRC_ADDR, target)
            self.sock.sendall(header + payload)
            resp = self.sock.recv(128)
            # Положительный ответ UDS 0x62 <DID_HI> <DID_LO> <DATA...>
            idx = resp.find(struct.pack("!BH", 0x62, did))
            if idx != -1:
                return resp[idx + 3:]
        except Exception:
            self.sock = None
        return None

    def request_dpf_regen(self):
        if not self.sock and not self.connect():
            return False
        try:
            # Переход в расширенную сессию 0x10 0x03 и запрос сервисной рутины DPF 0x31 0x01
            for cmd in (b"\x10\x03", b"\x31\x01\x0F\x08"):
                header = struct.pack("!BBHLHH", 0x02, 0xFD, 0x8001, 4 + len(cmd), SRC_ADDR, ECU_DDE)
                self.sock.sendall(header + cmd)
            return True
        except Exception:
            self.sock = None
            return False

reader = DoIPReader()

def get_metrics():
    raw_coolant = reader.read_did(ECU_DDE, DID_COOLANT)
    coolant = (raw_coolant[0] - 40) if raw_coolant else 0

    raw_boost = reader.read_did(ECU_DDE, DID_BOOST)
    boost = round(raw_boost[0] / 100.0, 2) if raw_boost else 0.0

    raw_volt = reader.read_did(ECU_DDE, DID_VOLTAGE)
    volt = round(((raw_volt[0] << 8) + raw_volt[1]) / 1000.0, 1) if raw_volt and len(raw_volt) >= 2 else 0.0

    raw_oil = reader.read_did(ECU_DDE, DID_OIL_TEMP)
    oil = (raw_oil[0] - 40) if raw_oil else 0

    raw_egt = reader.read_did(ECU_DDE, DID_EGT_DPF)
    egt = (((raw_egt[0] << 8) + raw_egt[1]) // 10 - 40) if raw_egt and len(raw_egt) >= 2 else 0

    raw_soot = reader.read_did(ECU_DDE, DID_SOOT_MASS)
    soot = round(((raw_soot[0] << 8) + raw_soot[1]) / 100.0, 1) if raw_soot and len(raw_soot) >= 2 else 0.0

    raw_atf = reader.read_did(ECU_EGS, DID_ATF_TEMP)
    atf = (raw_atf[0] - 40) if raw_atf else 0

    return {
        "oil_temp": oil,
        "atf_temp": atf,
        "egt_temp": egt,
        "soot_mass": soot,
        "boost_bar": boost,
        "coolant_temp": coolant,
        "voltage": volt,
        "regen_active": egt > 540
    }

class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/telemetry":
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            self.wfile.write(json.dumps(get_metrics()).encode("utf-8"))

    def do_POST(self):
        if self.path == "/regen":
            ok = reader.request_dpf_regen()
            msg = "Запрос регенерации DPF отправлен в DDE (0x12)" if ok else "Нет связи с DDE (0x12)"
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            self.wfile.write(json.dumps({"status": msg}).encode("utf-8"))

if __name__ == "__main__":
    HTTPServer(("127.0.0.1", 8766), Handler).serve_forever()
