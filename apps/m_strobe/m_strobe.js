'use strict';
const mgu = require('./kit/mgu');
const { Diag, replyTo } = require('./kit/diag');

const FLM = [0x43, 0x44];
const BDC = 0x40;
const FOG = [0x0B, 0x0C];
const CH = { high: 8, drl: 6, ch7: 7 };

mgu.run({
    async start(ctx) {
        const ui = ctx.ui, log = ctx.log, settings = ctx.settings;
        let diag = null, running = false, stopping = false;

        function send(target, sid, data) {
            if (!diag || !diag.p) return Promise.resolve(false);
            return diag.physical(target, sid, data, 1500, replyTo(sid, data), { maxRetries: 0 })
                .then((r) => !!(r && r[0] === sid + 0x40), () => false);
        }

        async function loop() {
            if (running || !diag || !diag.p) return;
            running = true; stopping = false;
            await ui.text('BTN_TOGGLE', 'становить строб');
            const mode = settings.get('light');
            const isFog = mode === 'fog';
            const ch = CH[mode] || 8;
            const targets = isFog ? [BDC] : FLM;

            for (const t of targets) await send(t, 0x10, [0x03]);
            await ui.text('STATUS', 'Строб работает');

            while (!stopping) {
                for (let side = 0; side < 2 && !stopping; side++) {
                    for (let i = 0; i < 2 && !stopping; i++) {
                        if (isFog) {
                            await send(BDC, 0x2F, [0xE3, 0xB5, 0x03, FOG[side], 0x01, 0x00]);
                            await send(BDC, 0x2F, [0xE3, 0xB5, 0x03, FOG[side], 0x00, 0x00]);
                        } else {
                            await send(FLM[side], 0x31, [0x01, 0xA5, 0x4B, ch, 0x64, 0x01]);
                            await send(FLM[side], 0x31, [0x02, 0xA5, 0x4B]);
                        }
                    }
                }
            }
            for (const t of targets) {
                if (!isFog) await send(t, 0x31, [0x02, 0xA5, 0x4B]);
                await send(t, 0x10, [0x01]);
            }
            running = false; stopping = false;
            await ui.text('BTN_TOGGLE', 'апустить строб');
            await ui.text('STATUS', 'ыключен');
        }

        ui.onClick('BTN_TOGGLE', () => { if (running) stopping = true; else loop(); });
        ctx.app.on('shutdown', () => { stopping = true; });
        new Diag(ctx.signals, log).init().then((d) => { d.quiet = true; diag = d; ui.text('STATUS', 'TASU готов'); });
    }
});
