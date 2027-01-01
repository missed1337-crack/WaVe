import type { Terms } from "./agreement";

/**
 * What a rights holder, a service or a court looks for first. Started from the legal page of Nuvo, with its developer's
 * permission; unlike there, a part of WaVe (the player on the site) works on a server, and the text says so.
 */
export const INFO_RU: Terms = {
  title: "Правовая информация",
  edition: "Обновлено 1 января 2027 года",
  intro: [
    "WaVe это бесплатный плеер с открытым исходным кодом. Его делает и выпускает частное лицо: missed («WaVe от Valhalla»). Компании за ним нет.",
    "Страница объясняет, что такое WaVe, чего он не делает и куда писать, если он задевает ваши права.",
  ],
  parts: [
    {
      title: "Что такое WaVe",
      points: [
        "WaVe это модифицированная версия Nuvo (nuvo.quest), изменения вносятся с декабря 2026 года. Разработчик Nuvo не выпускает WaVe и не отвечает за него.",
        "Мы распространяем программу, а не музыку. WaVe не продаёт песни, не ведёт свой каталог и не показывает рекламу рядом с ними.",
        "WaVe бесплатный. В нём нет подписок, платных функций и платного доступа к чужим материалам.",
      ],
    },
    {
      title: "Лицензия",
      points: [
        "WaVe выходит под лицензией GNU AGPL v3 или более поздней версии вместе с условиями из файла NOTICE. Исходный код открыт: github.com/missed1337-crack/WaVe.",
        "Лицензия даёт права на код WaVe. Прав на музыку, обложки, тексты песен и чужие товарные знаки она не даёт.",
      ],
    },
    {
      title: "Откуда приходит музыка",
      points: [
        "Песни, обложки и тексты приходят со сторонних сервисов, например YouTube и SoundCloud, или из ваших файлов. Права на них принадлежат их авторам и правообладателям.",
        "В приложениях для Windows и Android запросы к сервисам и обработка звука идут на вашем устройстве. Через сервер WaVe звук при этом не проходит.",
        "Плеер на сайте устроен иначе: к сервисам обращается сервер WaVe, и звук идёт через него к вам. Чтобы музыка не прерывалась, сервер держит небольшой временный кэш вашего профиля. Раздела с файлами, общей фонотеки и скачивания там нет, а войти можно только в свой аккаунт.",
        "Скачивания песен в WaVe нет ни в приложениях, ни на сайте.",
      ],
    },
    {
      title: "Правила YouTube, SoundCloud и других сервисов",
      points: [
        "У каждого сервиса свои условия, и WaVe их не отменяет. Условия YouTube: youtube.com/t/terms. Условия SoundCloud: soundcloud.com/terms-of-use. Прочитайте их и решите, подходит ли вам WaVe.",
        "Эти условия разрешают слушать для себя, но запрещают копировать и раздавать материалы, обходить ограничения и включать их для публики. Сервисы также ограничивают доступ к ним через посторонние программы.",
        "За нарушение сервис может ограничить доступ или закрыть ваш аккаунт в нём. Вы решаете сами, пользоваться ли WaVe с этим сервисом, и сами за это отвечаете.",
        "WaVe не взламывает защиту от копирования (DRM). Песни, которые так защищены, он не включает.",
      ],
    },
    {
      title: "Товарные знаки",
      points: [
        "YouTube, YouTube Music, SoundCloud, Spotify, Яндекс Музыка, VK, Apple Music, Deezer, TikTok, Shazam, Last.fm, Discord, Windows, Android и другие названия принадлежат их владельцам. Здесь они нужны, только чтобы объяснить, с чем работает WaVe.",
        "WaVe не связан с этими компаниями. Они его не создавали, не проверяли и не одобряли.",
      ],
    },
    {
      title: "Если нарушены ваши права",
      points: [
        "Напишите на missed133777@gmail.com. Укажите, что именно нарушено, дайте ссылку на материал или место в WaVe, объясните, какие права вам принадлежат, и оставьте свой контакт.",
        "Если обращение обосновано, мы в разумный срок уберём то, что зависит от WaVe: материал на нашем сервере, обложку, аккаунт или способ, которым WaVe его открывает.",
        "Удалить песню с YouTube, SoundCloud или другой площадки мы не можем. Для этого пишите на саму площадку.",
        "На тот же адрес можно сообщить о спаме, вредоносных программах, чужих аккаунтах и других нарушениях.",
      ],
    },
    {
      title: "Без гарантий",
      points: [
        "WaVe даётся как есть, и вы пользуетесь им на свой страх и риск. Он может не найти песню, перестать работать с сервисом или закрыться.",
        "Полные условия описаны в пользовательском соглашении, а работа с данными в политике конфиденциальности.",
        "Страница объясняет, как устроен WaVe. Это не юридическая консультация.",
      ],
    },
    {
      title: "Связь",
      points: ["Почта для жалоб и юридических вопросов: missed133777@gmail.com. Для остального подойдёт и Telegram: @devmode_wtf."],
    },
  ],
};

export const INFO_EN: Terms = {
  title: "Legal information",
  edition: "Updated 1 January 2027",
  intro: [
    "WaVe is a free player with open source code. It is made and released by a private person: missed (“WaVe by Valhalla”). There is no company behind it.",
    "This page explains what WaVe is, what it does not do and where to write if it affects your rights.",
  ],
  parts: [
    {
      title: "What WaVe is",
      points: [
        "WaVe is a modified version of Nuvo (nuvo.quest), changed since December 2026. The developer of Nuvo does not release WaVe and does not answer for it.",
        "We distribute a program, not music. WaVe sells no songs, keeps no catalogue of its own and shows no advertising next to them.",
        "WaVe is free. It has no subscriptions, no paid features and no paid access to other people's materials.",
      ],
    },
    {
      title: "Licence",
      points: [
        "WaVe is released under the GNU AGPL v3 or later together with the terms in the NOTICE file. The source code is public: github.com/missed1337-crack/WaVe.",
        "The licence gives rights to the code of WaVe. It gives none to music, covers, lyrics or other people's trademarks.",
      ],
    },
    {
      title: "Where the music comes from",
      points: [
        "Songs, covers and lyrics come from third-party services, such as YouTube and SoundCloud, or from your own files. The rights to them belong to their authors and rights holders.",
        "In the apps for Windows and Android the requests to services are made and the sound is processed on your device. The sound does not pass through the WaVe server.",
        "The player on the site works differently: the WaVe server turns to the services, and the sound goes through it to you. To keep the music from stopping, the server holds a small temporary cache for your profile. There is no file section, shared music library or download there, and you can only sign in to your own account.",
        "WaVe has no song downloads, neither in the apps nor on the site.",
      ],
    },
    {
      title: "The rules of YouTube, SoundCloud and other services",
      points: [
        "Every service has terms of its own, and WaVe does not replace them. YouTube: youtube.com/t/terms. SoundCloud: soundcloud.com/terms-of-use. Read them and decide whether WaVe suits you.",
        "Those terms let you listen for yourself but forbid copying and passing materials on, getting around restrictions and playing them to the public. The services also limit access through outside programs.",
        "For a breach a service may limit your access or close your account with it. You decide for yourself whether to use WaVe with that service, and you answer for it.",
        "WaVe does not break copy protection (DRM). It does not play songs that are protected this way.",
      ],
    },
    {
      title: "Trademarks",
      points: [
        "YouTube, YouTube Music, SoundCloud, Spotify, Yandex Music, VK, Apple Music, Deezer, TikTok, Shazam, Last.fm, Discord, Windows, Android and other names belong to their owners. They are used here only to explain what WaVe works with.",
        "WaVe is not affiliated with these companies. They did not make, check or approve it.",
      ],
    },
    {
      title: "If your rights are infringed",
      points: [
        "Write to missed133777@gmail.com. Say what exactly is infringed, give a link to the material or the place in WaVe, explain which rights you hold and leave a way to reach you.",
        "If the request is justified, we will within a reasonable time remove what depends on WaVe: material on our server, a cover, an account or the way WaVe opens it.",
        "We cannot remove a song from YouTube, SoundCloud or another service. For that, write to the service itself.",
        "The same address takes reports of spam, malware, stolen accounts and other abuse.",
      ],
    },
    {
      title: "No warranty",
      points: [
        "WaVe is provided as is, and you use it at your own risk. It may fail to find a song, stop working with a service or close.",
        "The full terms are in the user agreement, and the handling of data is in the privacy policy.",
        "This page explains how WaVe works. It is not legal advice.",
      ],
    },
    {
      title: "Contact",
      points: ["For complaints and legal questions: missed133777@gmail.com. For anything else Telegram works too: @devmode_wtf."],
    },
  ],
};
