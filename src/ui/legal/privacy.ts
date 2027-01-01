import type { Terms } from "./agreement";

/**
 * What WaVe really does with data. Check it against the code whenever something new is sent or kept:
 * core/crates/sync-server (accounts), core/crates/web (the player on the site) and the services the app calls.
 */
export const PRIVACY_RU: Terms = {
  title: "Политика конфиденциальности",
  edition: "Обновлено 1 января 2027 года",
  intro: [
    "Коротко: WaVe не показывает рекламу, не следит за вами и не продаёт данные. Почту, телефон и настоящее имя он не спрашивает. Без аккаунта медиатека остаётся на вашем устройстве.",
    "За данные на сервере WaVe отвечает его разработчик: missed («WaVe от Valhalla»), missed133777@gmail.com.",
  ],
  parts: [
    {
      title: "Что остаётся на вашем устройстве",
      points: [
        "Медиатека, история, настройки, темы, временный кэш песен и ваши файлы. Свои аудиофайлы WaVe никуда не отправляет.",
        "Входы в Google, SoundCloud, Яндекс, VK и другие сервисы. Вы входите на странице самого сервиса, WaVe не видит пароль. Сессия хранится на устройстве и стирается, когда вы выходите.",
        "Исключение только одно: плеер на сайте работает на сервере WaVe, и его профиль лежит там. О нём рассказано ниже.",
      ],
    },
    {
      title: "Что хранится в аккаунте WaVe",
      points: [
        "Логин, хеш пароля (сам пароль по нему не прочитать), аватарка, дата создания и время входов.",
        "Лайки, плейлисты с названиями, описаниями и обложками, сохранённые альбомы и исполнители, любимые артисты. Они нужны, чтобы медиатека была одинаковой на всех ваших устройствах.",
        "История прослушиваний: что, когда и сколько вы слушали. Она уходит на сервер, только если вы это разрешили. Выключите её в аккаунте, и она удалится с сервера.",
        "Сервер помнит IP-адрес до 10 минут и только в оперативной памяти, чтобы никто не подбирал пароли. В базу он не записывается.",
        "Администратор WaVe видит список аккаунтов, их лайки и плейлисты, время последнего входа и историю тех, кто разрешил её отправлять. Паролей он не видит.",
      ],
    },
    {
      title: "Плеер на сайте",
      points: [
        "Начальную страницу можно читать без аккаунта. Cookie она не ставит, а счётчиков посещений и рекламы на ней нет.",
        "Когда вы открываете плеер, сервер ставит одну cookie со случайным ключом. По ней он узнаёт ваш профиль, живёт она до 390 дней. Для рекламы её не используют.",
        "На сервере лежит профиль плеера: медиатека, настройки, входы в сервисы, если вы их сделали на сайте, и временный кэш песен до 256 МБ.",
        "К музыкальным сервисам обращается сервер, поэтому они видят его адрес, а не ваш. Сервер при этом видит, что вы ищете и включаете, но отдельно это не записывает.",
        "Если не заходить 120 дней, профиль плеера удаляется сам. Аккаунт при этом остаётся.",
      ],
    },
    {
      title: "К кому обращается приложение",
      points: [
        "Музыка и обложки: YouTube, YouTube Music и SoundCloud. Они получают поисковый запрос, номер песни и ваш IP-адрес, а если вы вошли, то и ваш аккаунт в них.",
        "Тексты песен: LRCLIB, открытая база AMLL на GitHub и MusicBrainz. Они получают название, исполнителя и длину песни.",
        "Распознавание: Shazam. Когда вы сами его запустили, туда уходит цифровой отпечаток короткой записи, а не сама запись.",
        "Перенос и ссылки: Яндекс Музыка, VK, SoundCloud, Spotify, Deezer, Apple Music или TikTok. Только тот сервис, который вы выбрали или чью ссылку вставили.",
        "Last.fm и ListenBrainz получают прослушанные песни, только если вы их подключили.",
        "Discord на компьютере: название песни, исполнитель и обложка появляются в вашем статусе, если Discord запущен. Выключается в настройках.",
        "GitHub и Hugging Face на компьютере: проверка обновлений и загрузка вспомогательных программ. Сведений о вас и вашей музыке в этих запросах нет.",
        "Сервер WaVe: аккаунт, если он есть, и проверка новой версии на Android.",
        "Любой сервис, к которому обращается приложение, видит ваш IP-адрес. Дальше действует политика этого сервиса.",
      ],
    },
    {
      title: "Чего WaVe не делает",
      points: [
        "Не собирает статистику о том, как вы им пользуетесь, и не отправляет отчёты об ошибках.",
        "Не показывает рекламу, не продаёт данные и не отдаёт их рекламодателям.",
        "Не включает микрофон сам: он нужен только для распознавания, которое запускаете вы.",
        "Не передаёт данные с сервера другим, кроме случаев, когда этого требует закон.",
      ],
    },
    {
      title: "Сколько хранится и как удалить",
      points: [
        "Данные аккаунта хранятся, пока он есть. Лайки и плейлисты вы удаляете сами, и при следующей синхронизации их содержимое исчезает с сервера. Остаётся служебная отметка с номером записи, чтобы удаление дошло до других ваших устройств.",
        "Чтобы удалить аккаунт целиком, получить копию своих данных или исправить их, напишите на missed133777@gmail.com и укажите логин. Мы можем попросить подтвердить, что он ваш.",
        "Данные на устройстве удаляются вместе с приложением или в его настройках.",
        "WaVe не предназначен для детей младше 14 лет. Если ребёнок завёл аккаунт, напишите нам, и мы его удалим.",
      ],
    },
    {
      title: "Защита и изменения",
      points: [
        "Связь с сервером WaVe идёт по защищённому соединению (HTTPS). Полной защиты не бывает, поэтому придумайте для WaVe отдельный пароль.",
        "Если мы начнём хранить или отправлять что-то новое, эта страница изменится, а приложение попросит принять соглашение ещё раз.",
        "Вопросы о данных: missed133777@gmail.com или Telegram @devmode_wtf.",
      ],
    },
  ],
};

export const PRIVACY_EN: Terms = {
  title: "Privacy policy",
  edition: "Updated 1 January 2027",
  intro: [
    "In short: WaVe shows no advertising, does not track you and does not sell data. It does not ask for your e-mail, phone number or real name. Without an account your library stays on your device.",
    "The data on the WaVe server is the responsibility of its developer: missed (“WaVe by Valhalla”), missed133777@gmail.com.",
  ],
  parts: [
    {
      title: "What stays on your device",
      points: [
        "The library, history, settings, themes, a temporary cache of songs and your files. WaVe never sends your own audio files anywhere.",
        "Sign-ins to Google, SoundCloud, Yandex, VK and other services. You sign in on the page of the service itself, WaVe does not see the password. The session is kept on the device and erased when you sign out.",
        "There is one exception: the player on the site works on the WaVe server, and its profile is kept there. It is described below.",
      ],
    },
    {
      title: "What a WaVe account keeps",
      points: [
        "The login, a hash of the password (the password cannot be read from it), the avatar, the date of creation and the times of sign-ins.",
        "Likes, playlists with their titles, descriptions and covers, saved albums and artists, favourite artists. They keep your library the same on all your devices.",
        "Listening history: what you played, when and for how long. It goes to the server only if you allowed it. Turn it off in the account and it is deleted from the server.",
        "The server remembers an IP address for up to 10 minutes and only in memory, so that nobody can guess passwords. It is not written to the database.",
        "The administrator of WaVe sees the list of accounts, their likes and playlists, the time of the last sign-in and the history of those who allowed it to be sent. Passwords cannot be seen.",
      ],
    },
    {
      title: "The player on the site",
      points: [
        "The start page can be read without an account. It sets no cookies and has no visit counters or advertising.",
        "When you open the player, the server sets one cookie with a random key. It is how the server knows your profile, and it lives for up to 390 days. It is not used for advertising.",
        "The server keeps the player's profile: the library, settings, sign-ins to services if you made them on the site, and a temporary cache of songs of up to 256 MB.",
        "The server turns to the music services, so they see its address and not yours. The server sees what you search for and play, but does not write it down separately.",
        "After 120 days without a visit the player's profile is deleted by itself. The account remains.",
      ],
    },
    {
      title: "Whom the app contacts",
      points: [
        "Music and covers: YouTube, YouTube Music and SoundCloud. They receive the search, the number of the song and your IP address, and your account with them if you signed in.",
        "Lyrics: LRCLIB, the open AMLL database on GitHub and MusicBrainz. They receive the title, the artist and the length of the song.",
        "Recognition: Shazam. When you start it yourself, a digital fingerprint of a short recording is sent, not the recording.",
        "Transfers and links: Yandex Music, VK, SoundCloud, Spotify, Deezer, Apple Music or TikTok. Only the service you chose or whose link you pasted.",
        "Last.fm and ListenBrainz receive the songs you played only if you connected them.",
        "Discord on a computer: the title, artist and cover appear in your status while Discord is running. It can be turned off in the settings.",
        "GitHub and Hugging Face on a computer: a check for updates and the download of helper programs. These requests hold nothing about you or your music.",
        "The WaVe server: your account, if you have one, and the check for a new version on Android.",
        "Every service the app contacts sees your IP address. From there on the policy of that service applies.",
      ],
    },
    {
      title: "What WaVe does not do",
      points: [
        "It collects no statistics about how you use it and sends no error reports.",
        "It shows no advertising, does not sell data and does not give it to advertisers.",
        "It does not turn the microphone on by itself: it is needed only for recognition, which you start.",
        "It does not pass data from the server to others, except where the law requires it.",
      ],
    },
    {
      title: "How long it is kept and how to delete it",
      points: [
        "Account data is kept while the account exists. You delete likes and playlists yourself, and their contents leave the server with the next sync. A service mark with the number of the record remains, so that the deletion reaches your other devices.",
        "To delete the whole account, get a copy of your data or correct it, write to missed133777@gmail.com and name your login. We may ask you to confirm that it is yours.",
        "Data on the device is deleted together with the app or in its settings.",
        "WaVe is not meant for children under 14. If a child has made an account, write to us and we will delete it.",
      ],
    },
    {
      title: "Protection and changes",
      points: [
        "The connection to the WaVe server is protected (HTTPS). No protection is complete, so choose a separate password for WaVe.",
        "If we start to keep or send something new, this page changes and the app asks you to accept the agreement again.",
        "Questions about data: missed133777@gmail.com or Telegram @devmode_wtf.",
      ],
    },
  ],
};
