# 🦊 Overfox

Overlay для **Dota 2**, схожий на Porofessor для LoL. Коли ти заходиш у катку, Overfox показує для кожного гравця:

- вінрейт за **7 днів, 30 днів і 6 місяців**;
- улюблених героїв і вінрейт на них;
- вінрейт на герої, якого гравець пікнув **у цій грі**;
- **останні ігри** (перемога чи поразка, герой, KDA);
- ранг.

Панель відкривається кліком по іконці лисиці поверх гри або гарячою клавішею `Alt+Shift+D`.

## Безпека: без інжектів

Overfox **не впроваджується в гру, не читає її пам'ять і не змінює файли гри**. Він використовує тільки:

| Що | Звідки | Що робить |
|---|---|---|
| Стан гри (пік, гра, твій герой) | Офіційний [Game State Integration](https://developer.valvesoftware.com/wiki/Counter-Strike:_Global_Offensive_Game_State_Integration) від Valve | Dota сама шле JSON на `127.0.0.1`. Overfox кладе конфіг у `cfg/gamestate_integration/` |
| Склад лобі | `console.log` (параметр запуску `-condebug`) та/або Steam Web API `GetRealtimeStats` | Читання текстового лог-файлу / офіційний API |
| Статистика | [OpenDota API](https://docs.opendota.com/) | Публічні дані матчів |

Overlay — це окреме прозоре вікно Windows поверх гри (як у Discord чи OBS), а не hook рендера.

## Встановлення

1. Завантаж `Overfox-Setup-x.y.z.exe` з [Releases](../../releases/latest) і запусти.
   Windows може показати «Windows захистив ваш ПК»: інсталятор не підписаний платним сертифікатом. Натисни **Докладніше → Все одно запустити**.
2. У Dota: **Налаштування → Відео → Вікно без рамки (Borderless Window)**.
3. Steam → Dota 2 → Властивості → Параметри запуску: додай `-condebug`.
4. (Рекомендовано) Візьми безкоштовний [Steam Web API ключ](https://steamcommunity.com/dev/apikey) і встав його в налаштуваннях Overfox. Твій профіль Steam має мати публічні «Подробиці ігор».
5. Перезапусти Dota.

Оновлення приходять автоматично: Overfox перевіряє GitHub Releases при запуску й кожні 3 години, завантажує нову версію у фоні та встановлює її при перезапуску.

Гравці з вимкненою опцією *Expose Public Match Data* у Dota показуються як приватні: їхньої статистики немає ні в кого.

## Розробка

```bash
npm install
npm run dev        # запуск з hot reload
npm run dev:web    # тільки UI в браузері з фейковими даними
npm run typecheck
npm run dist       # зібрати інсталятор локально → release/
# тестова копія поруч зі встановленою (порт 53099, не чіпає папку Dota):
#   PowerShell: $env:OVERFOX_TEST=1; npm run dev
```

Структура:

```
src/main/        Electron main: GSI-сервер, читання логів, Steam API, OpenDota, overlay, трей, оновлення
src/preload/     безпечний міст IPC
src/renderer/    React UI: overlay.html (панель поверх гри), index.html (налаштування)
src/shared/      спільні типи
```

### Випуск нової версії

```bash
npm version patch          # 0.1.0 → 0.1.1, створює коміт і тег
git push --follow-tags     # GitHub Actions збирає інсталятор і публікує Release
```

## Ліцензія

MIT. Не пов'язано з Valve Corporation. Dota 2 є торговою маркою Valve.
