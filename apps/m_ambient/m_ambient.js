'use strict';
const mgu = require('./kit/mgu');
const { Diag, replyTo } = require('./kit/diag');

const BDC = 0x40;
const PRESETS = {
    yas_blue: [0x00, 0xA8, 0xFF],
    m_red: [0xE6, 0x00, 0x0F],
    m_purple: [0x9B, 0x00, 0xFF],
    sao_neon: [0xB9, 0xFF, 0x00],
    alpine: [0xDC, 0xF0, 0xFF]
};

mgu.run({
    async start(ctx) {
        const ui = ctx.ui, log = ctx.log, settings = ctx.settings;
        let diag = null;

        async function sendBdc(sid, data) {
            if (!diag || !diag.p) return false;
            const r = await diag.physical(BDC, sid, data, 1500, replyTo(sid, data), { maxRetries: 0 }).catch(() => null);
            return !!(r && r[0] === sid + 0x40);
        }

        ui.onClick('BTN_APPLY', async () => {
            const rgb = PRESETS[settings.get('color')] || PRESETS.yas_blue;
            await sendBdc(0x10, [0x03]);
            const ok = await sendBdc(0x2F, [0xD1, 0x40, 0x03, rgb[0], rgb[1], rgb[2], 0x64]);
            await ui.text('STATUS', ok ? 'M-подсветка применена' : 'BDC отклонил команду');
        });

        ui.onClick('BTN_RESET', async () => {
            await sendBdc(0x2F, [0xD1, 0x40, 0x00]);
            await sendBdc(0x10, [0x01]);
            await ui.text('STATUS', 'Возвращена штатная подсветка');
        });

        new Diag(ctx.signals, log).init().then((d) => { d.quiet = true; diag = d; ui.text('STATUS', 'TASU готов • BDC (0x40)'); });
    }
});
