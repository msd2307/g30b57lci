'use strict';
const mgu = require('./kit/mgu');
const { Diag, replyTo } = require('./kit/diag');

const DDE = 0x12, EGS = 0x18;
const ECUS = [
    { key: 'DTC_DDE', name: 'DDE (B57)', addr: 0x12 },
    { key: 'DTC_EGS', name: 'EGS (ZF8HP)', addr: 0x18 },
    { key: 'DTC_DSC', name: 'DSC', addr: 0x29 },
    { key: 'DTC_BDC', name: 'BDC_BODY3', addr: 0x40 },
    { key: 'DTC_KOMBI', name: 'DKOMBI4', addr: 0x60 },
    { key: 'DTC_ATM', name: 'ATM2', addr: 0x61 }
];

mgu.run({
    async start(ctx) {
        const ui = ctx.ui, log = ctx.log;
        let diag = null, visible = true, busy = false;

        async function req(addr, sid, data) {
            if (!diag || !diag.p) return null;
            return diag.physical(addr, sid, data, 1200, replyTo(sid, data), { maxRetries: 0 }).catch(() => null);
        }

        async function poll() {
            if (!visible || busy || !diag || !diag.p) return;
            busy = true;
            try {
                const rCool = await req(DDE, 0x22, [0xF4, 0x05]);
                if (rCool && rCool[0] === 0x62) await ui.text('ROW_COOLANT', `Охлаждающая жидкость: ${rCool[3] - 40} °C`);
                const rOil = await req(DDE, 0x22, [0xF4, 0x5C]);
                if (rOil && rOil[0] === 0x62) await ui.text('ROW_OIL', `Масло двигателя: ${rOil[3] - 40} °C`);
                const rAtf = await req(EGS, 0x22, [0x40, 0x12]);
                if (rAtf && rAtf[0] === 0x62) await ui.text('ROW_ATF', `Масло АКПП ZF8HP: ${rAtf[3] - 40} °C`);
                const rBoost = await req(DDE, 0x22, [0xF4, 0x0B]);
                if (rBoost && rBoost[0] === 0x62) await ui.text('ROW_BOOST', `Давление наддува: ${(rBoost[3] / 100).toFixed(2)} бар`);
                const rVolt = await req(DDE, 0x22, [0xF4, 0x42]);
                if (rVolt && rVolt[0] === 0x62 && rVolt.length >= 5) {
                    await ui.text('ROW_VOLT', `Напряжение бортсети: ${(((rVolt[3] << 8) + rVolt[4]) / 1000).toFixed(1)} В`);
                }
            } finally { busy = false; }
        }

        async function scanDtc() {
            if (busy || !diag || !diag.p) return;
            busy = true;
            try {
                for (const ecu of ECUS) {
                    const r = await req(ecu.addr, 0x19, [0x02, 0x09]);
                    if (!r || r[0] !== 0x59) { await ui.text(ecu.key, `${ecu.name}: нет ответа`); continue; }
                    const codes = [];
                    for (let i = 3; i + 3 < r.length; i += 4) {
                        codes.push(((r[i] << 16) | (r[i + 1] << 8) | r[i + 2]).toString(16).toUpperCase().padStart(6, '0'));
                    }
                    await ui.text(ecu.key, `${ecu.name}: ${codes.length ? 'ошибок ' + codes.length + ': ' + codes.join(', ') : 'чисто (OK)'}`);
                }
            } finally { busy = false; }
        }

        async function clearDtc() {
            if (busy || !diag || !diag.p) return;
            busy = true;
            try {
                for (const ecu of ECUS) {
                    await req(ecu.addr, 0x10, [0x03]);
                    await req(ecu.addr, 0x14, [0xFF, 0xFF, 0xFF]);
                    await req(ecu.addr, 0x10, [0x01]);
                }
            } finally { busy = false; }
            await scanDtc();
        }

        ui.onClick('BTN_GOTO_DTC', () => { ui.show('DTC_SCREEN'); scanDtc(); });
        ui.onClick('BTN_SCAN', () => scanDtc());
        ui.onClick('BTN_CLEAR', () => clearDtc());
        ui.onVisible((n, v) => { visible = v; });

        new Diag(ctx.signals, log).init().then((d) => { d.quiet = true; diag = d; setInterval(poll, 800); });
    }
});
