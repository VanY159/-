# Мобільна Оптика — 3D гра

Відкрийте `index.html` у браузері (комп'ютер або телефон) — гра в одному файлі, інтернет не потрібен.

**Суть:** бус «Мобільна оптика» їздить містом і селами, запрошує людей на безкоштовну перевірку зору,
підбирає лінзу й оправу, «виготовляє за 1 день» і доставляє окуляри в руки.

**Кооператив:** один гравець натискає «Створити гру й отримати код», другий вводить цей код і натискає «Приєднатися».
Два буси в одному місті, спільні гроші, замовлення й план дня. Потрібен інтернет (з'єднання WebRTC через сервер PeerJS).

Керування: WASD / стрілки, Пробіл — ручник, E — запросити / помити бус, H — гучномовець, C — камера, M — звук.
На телефоні — кнопки на екрані.

3D-моделі (бус, легкові авто, пішоходи) зроблено в Blender скриптом `blender/models.py`:
`pip install bpy && python blender/models.py src/assets/models.glb`.

Збірка з вихідників: `npm install && npm run build` (код у `src/main.js`, оболонка — `src/template.html`).

## Публічна версія (посилання для iPhone)

`node build.mjs` створює ще й `index-public.html` — ту саму гру під назвою «Виїзна оптика», без реальних телефонів, сайту й номера авто. Її можна опублікувати як посилання. Кооператив там працює через «кімнату» сторінки claude.ai (WebRTC на таких сторінках заблоковано): друга треба запросити до сторінки за e-mail, і обидва мають бути в акаунті claude.ai.

### Гра без реєстрації (GitHub Pages)

`index-public.html` поза claude.ai з'єднує гравців напряму (PeerJS), акаунти не потрібні.
Увімкніть GitHub Pages для гілки з грою (Settings → Pages → Deploy from a branch → гілка, папка `/ (root)`),
і гра буде за адресою `https://<користувач>.github.io/<репозиторій>/mobile-optics-game/index-public.html`.
Кнопка «📋 Посилання для друга» дає посилання з кодом (`#join-КОД`) — другу лишається натиснути «Приєднатися».

### Cloudflare Pages

`node build.mjs` кладе публічну версію ще й у `site/index.html`, а `vyizna-optyka-cloudflare.zip` — той самий файл в архіві.
- Без Git: Cloudflare → Workers & Pages → Create → Pages → **Upload assets** → перетягнути `vyizna-optyka-cloudflare.zip` → Deploy.
- Скриптом: `./deploy-cloudflare.sh` (гра на https://vyizna-optyka.pages.dev).
- Через Git: Pages → **Connect to Git** → цей репозиторій і гілка, Build command — порожньо, Build output directory — `mobile-optics-game/site`.

## Мультиплеєр (до 8 гравців)

Хост створює гру й отримує код; до 7 друзів приєднуються за кодом або посиланням `#join-КОД`.
Кожен керує своїм бусом і бачить буси інших (кольорові таблички «Гравець N»); хост веде спільний світ, гроші й замовлення.

- **Поза claude.ai** (https://vyizna-optyka.pages.dev): ретранслятор на Cloudflare — `relay/relay.js` (Durable Object, воркер `vo-relay`),
  підключений до проєкту Pages як `ROOMS`; сайт передає йому `wss://…/room/КОД`. Публікація: `cd relay && npx wrangler deploy`, потім `./deploy-cloudflare.sh`.
  Локальна перевірка: `cd relay && npx wrangler dev` і `window.__RELAY = 'ws://127.0.0.1:8787/room/'` у сторінці.
- **На claude.ai**: «кімната» сторінки (можливість `room`), реєстрація в claude.ai потрібна всім гравцям.
