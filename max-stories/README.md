# Max Stories — постійні файли

## Еталонний 3D-Макс (НЕ ЗМІНЮВАТИ)
- `max/max3d.js` — єдина модель Макса (three.js 0.170.0). Затверджена 2026-12-08. sha256 (перші 16): `8468101dbb87f90d`.
- `max/etalon.png` — як він має виглядати (ракурси + емоції). `max/reference.png` — вихідний референс.
- Правило: у кожному ролику імпортувати `max/max3d.js` як є. Не копіювати з правками, не малювати Макса заново, не міняти кольори, пропорції, обличчя. Перед рендером звіряти sha256.
- API: `createMax(THREE,{outfit:'winter'|'summer'})` → `{group, setEmotion(name), update(t, action), lookAt(x,y)}`.
  Емоції: happy, cheer, surprised, scared, sad, angry, thinking, neutral. Дії: idle, walk, run, wave, point, shiver, panic, cheer, think.
- Перевірка: `cd max && npm i && python3 shot.py turn emo act hero` (headless Chrome + swiftshader).

## Рубрика «Міф чи правда?»
Список тем і статус — `PLAN.md`.
