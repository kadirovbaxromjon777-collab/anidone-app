# Anidone — Premium server

Node.js 18+ kerak, hech qanday paket o'rnatish shart emas.

## 1. Ishga tushirish

```bash
BOT_TOKEN=123456:ABC... \
BOT_USERNAME=Anidone_uz_bot \
WEBAPP_ORIGIN=https://SIZNING-SAYT.uz \
CHANNELS="Anidone Rasmiy|@anidone|https://t.me/anidone" \
node server.js
```

`index.html` dagi `API_URL` ga serveringiz manzilini yozing (oxirida `/` siz), masalan `https://anidone.onrender.com`.

## 2. Muhit o'zgaruvchilari

| O'zgaruvchi | Nima uchun |
|---|---|
| `BOT_TOKEN` | Bot tokeni (majburiy) |
| `BOT_USERNAME` | Bot username (@ siz) |
| `WEBAPP_ORIGIN` | Mini ilova joylashgan sayt manzili (CORS). Bo'sh bo'lsa `*` |
| `CHANNELS` | Majburiy obuna kanallari: `Nom\|@kanal\|https://t.me/kanal`, bir nechtasi vergul bilan |
| `MEDIA_DIR` | Videolar papkasi: `media/<kod>/<qism>.mp4`, sifat uchun `<qism>_720p.mp4` |
| `ANIME_JSON` | `anime.json` yo'li (premium animelarni aniqlash uchun) |
| `CLICK_SERVICE_ID`, `CLICK_MERCHANT_ID`, `CLICK_SECRET` | Click kabinetidan |
| `PAYME_MERCHANT_ID`, `PAYME_KEY` | Payme kabinetidan |
| `BOT_POLLING=1` | Stars to'lovini shu server qabul qilsin (pastga qarang) |
| `UPDATE_SECRET` | Botingiz yangilanishlarni `/tg-update` ga yuborsa, shu maxfiy so'z |

## 3. To'lov tizimlarini ulash

**Click** — kabinetda Shop API manzillarini shunday qo'ying:
- Prepare URL va Complete URL: `https://SERVER/pay/click`

**Payme** — kabinetda Endpoint URL: `https://SERVER/pay/payme`
(Payme sinov kassasida "Paycom" login va test kalit bilan tekshirib ko'ring.)

**Telegram Stars** — ikki yo'l bor:
1. Botingiz boshqa serverda ishlamasa: `BOT_POLLING=1` qo'ying.
2. Botingiz allaqachon ishlayotgan bo'lsa (ikki joyda `getUpdates` ishlatib bo'lmaydi): botingiz `pre_checkout_query` va `successful_payment` yangilanishlarini `POST https://SERVER/tg-update` ga (sarlavha `X-Secret: UPDATE_SECRET`) yuborsin.

## 4. anime.json

Premium anime uchun: `"premium": true`. Fasl, ovoz, sifat:

```json
{"id":6281,"title":"Ragnarok rekordi","eps":12,"ep":12,
 "seasons":[2,10],"voice":"AniDub Uz","quality":"1080p","premium":true}
```

## 5. Muhim

- Narxlar `server.js` ichidagi `PLANS` va `index.html` dagi `PLANS` da bir xil bo'lishi kerak (hozir 4 999 / 12 999 / 44 999 so'm, 25 / 65 / 220 ⭐).
- Premium tekshiruvi serverda (`/stream` va `/check`) bajariladi, ilovadagi 👑 belgisi faqat ko'rinish uchun.
- `/stream` namuna sifatida fayldan beradi. Videolaringiz boshqa joyda bo'lsa, o'sha qismga `isPremium` / `isMember` tekshiruvini qo'shing.
- Ma'lumotlar `data.json` faylida saqlanadi. Hosting qayta ishga tushganda o'chib ketmasligi uchun doimiy disk (volume) ulang.
