import socket
import struct
import time
import json
from http.server import BaseHTTPRequestHandler, HTTPServer

ZGW_IP = "169.254.199.99"
DOIP_PORT = 13400
SRC_ADDR = 0x00F4

ECU_DDE = 0x0012
ECU_EGS = 0x0018

# Основные блоки G30 LCI для чтения и сброса ошибок (без оптики)
DTC_ECUS = {
    "DDE": 0x0012,
    "EGS": 0x0018,
    "DSC": 0x0029,
    "BDC": 0x0040,
    "KOMBI": 0x0060,
    "ATM2": 0x0061,
    "MGU": 0x0063,
}

DID_COOLANT = 0xF405
DID_BOOST = 0xF40B
DID_VOLTAGE = 0xF442
DID_OIL_TEMP = 0x5813
DID_EGT_DPF = 0x5821
DID_SOOT_MASS = 0x5824
DID_ATF_TEMP = 0x4012

class DoIPManager:
    def __init__(self):
        self.sock = None

    def connect(self):
        try:
            self.sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            self.sock.settimeout(0.45)
            self.sock.connect((ZGW_IP, DOIP_PORT))
            req = struct.pack("!BBHLHBBI", 0x02, 0xFD, 0x0005, 7, SRC_ADDR, 0x00, 0x00000000)
            self.sock.sendall(req)
            self.sock.recv(64)
            return True
        except Exception:
            self.sock = None
            return False

    def send_uds(self, target, payload, wait_resp=True):
        if not self.sock and not self.connect():
            return None
        try:
            header = struct.pack("!BBHLHH", 0x02, 0xFD, 0x8001, 4 + len(payload), SRC_ADDR, target)
            self.sock.sendall(header + payload)
            if wait_resp:
                return self.sock.recv(256)
            return b"\x00"
        except Exception:
            self.sock = None
            return None

    def read_did(self, target, did):
        resp = self.send_uds(target, struct.pack("!BH", 0x22, did))
        if not resp:
            return None
        idx = resp.find(struct.pack("!BH", 0x62, did))
        return resp[idx + 3:] if idx != -1 else None

    def scan_all_dtc(self):
        found = []
        for name, addr in DTC_ECUS.items():
            resp = self.send_uds(addr, b"\x19\x02\x09")
            if not resp:
                continue
            idx = resp.find(b"\x59\x02")
            if idx == -1:
                continue
            dtc_bytes = resp[idx + 3:]
            for i in range(0, len(dtc_bytes) - 3, 4):
                code = f"{name}:{dtc_bytes[i]:02X}{dtc_bytes[i+1]:02X}{dtc_bytes[i+2]:02X}"
                found.append(code)
        return found

    def clear_all_dtc(self):
        for addr in DTC_ECUS.values():
            self.send_uds(addr, b"\x10\x03", wait_resp=True)
            time.sleep(0.02)
            self.send_uds(addr, b"\x14\xFF\xFF\xFF", wait_resp=True)
            time.sleep(0.03)
            self.send_uds(addr, b"\x10\x01", wait_resp=False)

    def request_dpf_regen(self):
        r1 = self.send_uds(ECU_DDE, b"\x10\x03")
        r2 = self.send_uds(ECU_DDE, b"\x31\x01\x0F\x08")
        return bool(r1 and r2)

mgr = DoIPManager()

def get_metrics():
    raw_coolant = mgr.read_did(ECU_DDE, DID_COOLANT)
    coolant = (raw_coolant[0] - 40) if raw_coolant else 0

    raw_boost = mgr.read_did(ECU_DDE, DID_BOOST)
    boost = round(raw_boost[0] / 100.0, 2) if raw_boost else 0.0

    raw_volt = mgr.read_did(ECU_DDE, DID_VOLTAGE)
    volt = round(((raw_volt[0] << 8) + raw_volt[1]) / 1000.0, 1) if raw_volt and len(raw_volt) >= 2 else 0.0

    raw_oil = mgr.read_did(ECU_DDE, DID_OIL_TEMP)
    oil = (raw_oil[0] - 40) if raw_oil else 0

    raw_egt = mgr.read_did(ECU_DDE, DID_EGT_DPF)
    egt = (((raw_egt[0] << 8) + raw_egt[1]) // 10 - 40) if raw_egt and len(raw_egt) >= 2 else 0

    raw_soot = mgr.read_did(ECU_DDE, DID_SOOT_MASS)
    soot = round(((raw_soot[0] << 8) + raw_soot[1]) / 100.0, 1) if raw_soot and len(raw_soot) >= 2 else 0.0

    raw_atf = mgr.read_did(ECU_EGS, DID_ATF_TEMP)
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
            self._reply(get_metrics())

    def do_POST(self):
        if self.path == "/scan_dtc":
            codes = mgr.scan_all_dtc()
            msg = f"Проверка завершена • Найдено ошибок: {len(codes)}"
            self._reply({"status": msg, "codes": codes})

        elif self.path == "/clear_dtc":
            mgr.clear_all_dtc()
            time.sleep(0.2)
            codes = mgr.scan_all_dtc()
            msg = f"Очистка выполнена • Осталось ошибок: {len(codes)}"
            self._reply({"status": msg, "codes": codes})

        elif self.path == "/regen":
            ok = mgr.request_dpf_regen()
            msg = "Запрос регенерации DPF отправлен в DDE" if ok else "Нет связи с DDE (0x12)"
            self._reply({"status": msg})

    def _reply(self, payload):
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(json.dumps(payload).encode("utf-8"))

if __name__ == "__main__":
    HTTPServer(("127.0.0.1", 8766), Handler).serve_forever()
