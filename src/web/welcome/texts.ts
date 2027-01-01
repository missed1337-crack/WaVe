/** The first page has its own few words: the player's texts come only with the player. */
const ru = {
  nav: { features: "Возможности", download: "Скачать", questions: "Вопросы", rights: "Правообладателям" },
  open: "Открыть плеер",
  close: "Закрыть",
  title: ["Музыка", "на своей волне"],
  lead: "YouTube, SoundCloud и ваши файлы в одном плеере. Для Windows, Android и браузера.",
  download: "Скачать",
  account: "Плеер на сайте открывается после входа. Аккаунт бесплатный, почта не нужна.",
  screens: {
    title: "Один плеер на всех экранах",
    text: "Лайки, плейлисты и история общие на компьютере, телефоне и сайте.",
    shot: "Главная WaVe на компьютере",
    phones: "WaVe на телефоне",
    names: ["Главная с Давидом", "Главная с черепом", "Жанры в поиске", "Выбор темы"],
  },
  wave: {
    title: "Волна знает, что дальше",
    text: "«Моя волна» подбирает песни по вашим лайкам и прослушиваниям. Рядом до пяти миксов, которые меняются вместе с вами.",
  },
  figures: {
    title: "Фигуры слышат музыку",
    text: "На главной живёт фигура из точек. Она бьётся под бас и поворачивается за курсором. Нажмите на название.",
    names: {
      columns: "Колонны",
      planet: "Планета",
      hands: "Руки",
      chrome: "Хром",
      statue: "Статуя",
      petals: "Лепестки",
      david: "Давид",
      temple: "Храм",
      amphora: "Амфора",
      helmet: "Шлем",
      wings: "Крылья",
      skull: "Череп",
    },
  },
  sound: {
    title: "Звук под вас",
    text: "Десять полос, готовые пресеты и свои. А ещё скорость, эхо и плавные переходы.",
    presets: "Пресеты",
    names: { flat: "Ровно", bass_boost: "Бас", phonk: "Фонк", vocal: "Голос", nightcore: "Nightcore" },
  },
  karaoke: {
    title: "Караоке по словам",
    text: "Слова загораются вместе с голосом. Можно открыть на весь экран и петь.",
    lines: ["Город гаснет за окном", "и волна несёт домой", "Каждый бас стучит теплом", "если ты поёшь со мной"],
  },
  move: {
    title: "Музыка переезжает с вами",
    text: "Войдите в свой сервис или вставьте ссылку, и WaVe перенесёт лайки и плейлисты.",
    from: "Откуда перенести",
    names: { yandex: "Яндекс Музыка", vk: "VK", soundcloud: "SoundCloud", spotify: "Spotify" },
  },
  more: [
    ["Плавные переходы", "Песни сменяются без тишины, до двенадцати секунд."],
    ["Скорость и объём", "Замедлить, ускорить, добавить эхо."],
    ["Свои файлы", "Добавьте музыку со своего устройства, и она встанет рядом с остальной."],
    ["Распознавание", "Поднесите телефон к колонке, и WaVe назовёт песню."],
  ],
  devices: {
    title: "Поставьте себе",
    text: "Приложения бесплатные.",
    release: "Сейчас версия",
    windows: "Установщик, 64 бита",
    android: "APK для телефона",
    iphone: "Откройте сайт в Safari, нажмите «Поделиться» и выберите «На экран Домой»",
  },
  free: {
    title: "Платить не за что",
    text: "Все функции открыты всем. Подписка осталась только для того, чтобы её разбить.",
    subscription: "Подписка",
    hint: "Нажмите, чтобы убрать",
    button: "Плеер полностью бесплатный",
  },
  questions: {
    title: "Вопросы",
    list: [
      [
        "Нужно ли регистрироваться?",
        "Да. Придумайте логин и пароль, почта и телефон не нужны. Аккаунт делает лайки и плейлисты общими на всех устройствах, без него плеер на сайте не открывается.",
      ],
      ["Откуда берётся музыка?", "С YouTube, SoundCloud и из файлов, которые вы добавите сами. Своего каталога у WaVe нет."],
      ["Можно ли скачивать песни?", "Нет. WaVe только включает их. Скачать можно само приложение."],
      [
        "Можно ли поставить на iPhone?",
        "Отдельного приложения нет. Откройте сайт в Safari, нажмите «Поделиться» и выберите «На экран Домой»: плеер откроется на весь экран.",
      ],
      ["Можно ли перенести свои плейлисты?", "Да. В настройках есть перенос лайков и плейлистов из других сервисов."],
      ["Код открыт?", "Да, WaVe выходит под лицензией GNU AGPL, исходники лежат на GitHub."],
    ],
  },
  rights: {
    title: "Правообладателям",
    text: "WaVe не хранит свой каталог музыки: песни приходят со сторонних сервисов. Если WaVe нарушает ваши права, напишите нам. Укажите материал, ссылку на него и чем подтверждаются ваши права.",
    risk: "Вы пользуетесь WaVe на свой страх и риск. Музыка принадлежит её авторам и правообладателям. WaVe сделан с помощью ИИ, в нём могут быть ошибки.",
  },
  footer: { source: "Исходный код", licence: "Лицензия", agreement: "Соглашение", developers: "Разработчикам", news: "Что нового", author: "Автор" },
};

const en: typeof ru = {
  nav: { features: "Features", download: "Download", questions: "Questions", rights: "Rights holders" },
  open: "Open the player",
  close: "Close",
  title: ["Music", "on your own wave"],
  lead: "YouTube, SoundCloud and your own files in one player. For Windows, Android and the browser.",
  download: "Download",
  account: "The player on the site opens once you sign in. An account is free and needs no e-mail.",
  screens: {
    title: "One player on every screen",
    text: "Likes, playlists and history are shared by the computer, the phone and the site.",
    shot: "The WaVe home screen on a computer",
    phones: "WaVe on a phone",
    names: ["Home with David", "Home with the skull", "Genres in the search", "Choosing a theme"],
  },
  wave: {
    title: "The wave knows what comes next",
    text: "My Wave picks songs from what you like and play. Up to five mixes sit next to it and change along with you.",
  },
  figures: {
    title: "Figures that hear the music",
    text: "A figure made of dots lives on the home screen. It beats with the bass and turns after your pointer. Press a name.",
    names: {
      columns: "Columns",
      planet: "Planet",
      hands: "Hands",
      chrome: "Chrome",
      statue: "Statue",
      petals: "Petals",
      david: "David",
      temple: "Temple",
      amphora: "Amphora",
      helmet: "Helmet",
      wings: "Wings",
      skull: "Skull",
    },
  },
  sound: {
    title: "Sound that fits you",
    text: "Ten bands, presets and your own ones. Speed, echo and crossfade too.",
    presets: "Presets",
    names: { flat: "Flat", bass_boost: "Bass", phonk: "Phonk", vocal: "Voice", nightcore: "Nightcore" },
  },
  karaoke: {
    title: "Karaoke, word by word",
    text: "The words light up with the voice. Open them full screen and sing.",
    lines: ["City lights are going low", "and the wave will take me home", "Every beat begins to glow", "if you sing the song along"],
  },
  move: {
    title: "Your music moves with you",
    text: "Sign in to your service or paste a link, and WaVe brings the likes and playlists over.",
    from: "Move from",
    names: { yandex: "Yandex Music", vk: "VK", soundcloud: "SoundCloud", spotify: "Spotify" },
  },
  more: [
    ["Crossfade", "Songs change without silence, up to twelve seconds."],
    ["Speed and space", "Slow down, speed up, add some echo."],
    ["Your files", "Add music from your device, and it stands next to the rest."],
    ["Recognition", "Hold the phone to a speaker and WaVe names the song."],
  ],
  devices: {
    title: "Get it",
    text: "The apps are free.",
    release: "The version now is",
    windows: "Installer, 64-bit",
    android: "APK for a phone",
    iphone: "Open the site in Safari, press Share and choose Add to Home Screen",
  },
  free: {
    title: "Nothing to pay for",
    text: "All features are open to everyone. The subscription is only here to be broken.",
    subscription: "Subscription",
    hint: "Press to get rid of it",
    button: "The player is completely free",
  },
  questions: {
    title: "Questions",
    list: [
      [
        "Do I have to sign up?",
        "Yes. Pick a login and a password, no e-mail or phone number is needed. The account keeps your likes and playlists the same on every device, and the player on the site does not open without it.",
      ],
      ["Where does the music come from?", "From YouTube, SoundCloud and the files you add yourself. WaVe has no catalogue of its own."],
      ["Can I download songs?", "No. WaVe only plays them. What you can download is the app itself."],
      [
        "Can I have it on an iPhone?",
        "There is no separate app. Open the site in Safari, press Share and choose Add to Home Screen: the player then opens full screen.",
      ],
      ["Can I bring my playlists?", "Yes. The settings can move likes and playlists over from other services."],
      ["Is the code open?", "Yes, WaVe is released under the GNU AGPL and its source is on GitHub."],
    ],
  },
  rights: {
    title: "Rights holders",
    text: "WaVe keeps no music catalogue of its own: songs come from third-party services. If WaVe infringes your rights, write to us. Name the material, give a link to it and say what confirms your rights.",
    risk: "You use WaVe at your own risk. Music belongs to its authors and rights holders. WaVe was made with the help of AI and may have mistakes.",
  },
  footer: { source: "Source code", licence: "Licence", agreement: "User agreement", developers: "Developers", news: "What's new", author: "Author" },
};

export type Texts = typeof ru;
export const russian = (): boolean => navigator.language.toLowerCase().startsWith("ru");
export const texts = (): Texts => (russian() ? ru : en);
