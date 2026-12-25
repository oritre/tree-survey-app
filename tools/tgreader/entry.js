// מקור החבילה vendor/mtcute/tgreader.js (ספריית mtcute, MIT): קריאת תמונות מהצ'אט של הבוט ישר מהדפדפן ב-WebSocket.
// ה-Bot API לא מתאים: הכתובת להורדת קובץ (api.telegram.org/file) לא מחזירה כותרת CORS, והדפדפן חוסם אותה.
// בנייה מחדש: node tools/tgreader/build.js
import { TelegramClient } from '@mtcute/web';

// opts: { apiId, apiHash, token, store (שם מסד הנתונים של החיבור במכשיר) }
export async function connect(opts) {
  const tg = new TelegramClient({
    apiId: +opts.apiId, apiHash: opts.apiHash, storage: opts.store, disableUpdates: true,
    initConnectionOptions: { deviceModel: 'tree-survey-app', appVersion: '1' },
  });
  tg.log.level = 1;
  try { await tg.start({ botToken: opts.token }); }
  catch (e) { await tg.destroy().catch(() => {}); throw e; }
  return {
    // ids: מספרי הודעות (כמו ב-Bot API, צ'אט פרטי). מחזיר Map: מספר -> { chat, date (ms), sizes: [{ type, w, h, size }], photo } רק להודעות עם תמונה
    async messages(ids) {
      const r = await tg.call({ _: 'messages.getMessages', id: ids.map(id => ({ _: 'inputMessageID', id })) });
      const out = new Map();
      for (const m of r.messages || []) {
        const p = m._ === 'message' && m.media && m.media._ === 'messageMediaPhoto' && m.media.photo;
        if (!p || p._ !== 'photo') continue;
        const sizes = p.sizes.filter(s => s._ === 'photoSize' || s._ === 'photoSizeProgressive')
          .map(s => ({ type: s.type, w: s.w, h: s.h, size: s.size || s.sizes[s.sizes.length - 1] })).sort((a, b) => a.w * a.h - b.w * b.h);
        out.set(m.id, { chat: m.peerId.userId || -(m.peerId.chatId || m.peerId.channelId), date: m.date * 1000, sizes, photo: p });
      }
      return out;
    },
    // הבתים של גודל אחד. stall: כמה זמן בלי שום התקדמות עד שמוותרים (קליטה חלשה)
    file(msg, size, stall) {
      const p = msg.photo;
      return tg.downloadAsBuffer({ _: 'inputPhotoFileLocation', id: p.id, accessHash: p.accessHash, fileReference: p.fileReference, thumbSize: size.type },
        { dcId: p.dcId, fileSize: size.size, stallTimeout: stall });
    },
    close: () => tg.destroy(),
  };
}
