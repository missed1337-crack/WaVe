<div align="center">

<img src="build/icons/nuvo.svg" width="96" alt="WaVe">

# WaVe

Музыкальный плеер для Windows, Android и браузера

A music player for Windows, Android and the browser

[Скачать / Download](https://github.com/missed1337-crack/WaVe/releases/latest) · [Что нового / What's new](CHANGELOG.md) · [Сообщить о проблеме / Issues](https://github.com/missed1337-crack/WaVe/issues)

WaVe от Valhalla. Модифицированная версия [Nuvo](https://nuvo.quest), изменения вносятся с декабря 2026 года.

WaVe by Valhalla. A modified version of [Nuvo](https://nuvo.quest), changed since December 2026.

</div>

## Что умеет

- Играет музыку из YouTube, SoundCloud и ваших файлов.
- «Моя волна» подбирает песни по вашим лайкам и прослушиваниям, на главной до пяти миксов.
- Показывает синхронный текст песен, есть караоке.
- Эквалайзер, плавные переходы, скорость, объёмный звук.
- Переносит лайки и плейлисты из других сервисов.
- Общая медиатека на компьютере, телефоне и сайте через ваш собственный сервер.

## Сборка

Нужны Node 22 с pnpm и Rust. Для Android ещё JDK, Android SDK и NDK.

```sh
pnpm install
pnpm electron:build:win      # установщик для Windows, папка release/
sh scripts/android-build.sh  # APK; ffmpeg один раз собирает scripts/android-ffmpeg.sh
```

Перед сборкой можно создать файл `.env.local` с адресом своего сервера. Тогда вводить его в приложении не придётся:

```
VITE_NUVO_SYNC_SERVER=https://music.example.com
```

- Сервер синхронизации: [server/README.md](server/README.md).
- Сайт: страница собирается из `vite.web.config.ts`, программа сайта лежит в `core/crates/web`, публикация в `server/site`.

## Устройство

| Папка | Что внутри |
| --- | --- |
| `src` | интерфейс на React, общий для всех версий |
| `electron` | окно для компьютера |
| `android` | приложение для Android |
| `core` | ядро на Rust: медиатека, загрузка, рекомендации, сервер синхронизации, сайт |
| `server` | установка серверов |

Идентификаторы свои: `app.wave.desktop` на компьютере и `app.wave.player` на телефоне. Часть внутренних имён, например `nuvo-core` и папка с медиатекой, осталась от Nuvo: по ним WaVe находит уже сохранённые данные.

## Правообладателям

WaVe не хранит свой каталог музыки: он находит песни на сторонних сервисах. Если WaVe нарушает ваши права, напишите на [missed133777@gmail.com](mailto:missed133777@gmail.com). Укажите материал, ссылку на него и чем подтверждаются ваши права.

Rights holders: write to the same address. Name the material, give a link to it and say what confirms your rights.

Подробнее: [правовая информация](LEGAL.md) и [политика конфиденциальности](PRIVACY.md). The [legal information](LEGAL.md) and the [privacy policy](PRIVACY.md) are also in English.

## Разработчикам

Берёте код, ставите свой сервер или хотите прислать изменение? Прочитайте [условия для разработчиков](CONTRIBUTING.md).

Taking the code, running a server or sending a change? Read the [terms for developers](CONTRIBUTING.md).

## Лицензия

[GNU AGPL v3 или новее](LICENSE) и условия из [NOTICE](NOTICE).

WaVe — изменённая версия [Nuvo](https://github.com/Ziuziuk-Denys/Nuvo) 0.5.3, изменения вносятся с декабря 2026 года. Автор Nuvo не участвует в WaVe и не отвечает за неё.

**Что нельзя делать с этим кодом:**

- выпускать свою версию под именем WaVe, с её логотипом или иконкой;
- убирать имена авторов и лицензию;
- делать из кода закрытую программу: исходники своей версии нужно открыть под той же лицензией;
- выдавать изменённую версию за настоящую WaVe.

Подробнее: [TRADEMARKS.md](TRADEMARKS.md) и [NOTICE](NOTICE). Хотите использовать код? Напишите автору: [@devmode_wtf](https://t.me/devmode_wtf).

© 2026 Denys Ziuziuk (Nuvo) · © 2026 missed (WaVe)

WaVe is a modified version of Nuvo 0.5.3, changed since December 2026. It is not made or endorsed by the author of Nuvo.
