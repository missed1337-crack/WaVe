/** Texts that speak of a computer, its window or its mouse, reworded for the Android app. */
type Reworded = Readonly<Record<string, string>>;

export const PHONE_TEXTS: { en: Reworded; ru: Reworded } = {
  en: {
    "ui.home.bring.files": "add files from this phone",
    "ui.home.offline.message": "Songs you save or add from this phone play here without a connection.",
    "ui.home.look.performance_note": "The sky moves, less smoothly. Lighter on this phone.",
    "ui.home.look.title": "What suits this phone?",
    "ui.island.cached": "Saved on this phone",
    "ui.library.tab_local": "On this phone",
    "ui.library.kind_local": "Songs from this phone",
    "ui.error.line": "WaVe ran into a problem it can't fix by itself. Your library is safe. Reload to carry on.",
    "ui.karaoke.word_timing.no_audio": "The song is not saved on this phone yet",
    "ui.local.added": "Added to On this phone",
    "ui.local.empty_message": "Pick songs or a whole folder. WaVe reads the tags and plays them.",
    "ui.settings.key.file": "WaVe found no system key store, so the key to your library sits in the app's own private storage on this phone.",
    "ui.settings.key.warning": "There is no system key store on this phone. Set a passphrase to seal the key file.",
    "ui.recognize.idle": "Listen through the microphone, pick an audio or video file, or paste a link to a video or post.",
    "ui.recognize.no_access_microphone": "Allow WaVe to use the microphone in the phone's settings, then try again.",
    "ui.recognize.error.tool_missing": "This file cannot be read on this phone.",
    "ui.recognize.error_link.tool_missing": "On a phone only TikTok links work. For others, let the video play and listen through the microphone.",
    "appearance.fonts.licence": "Fonts stay on this phone and are not shared with themes.",
    "settings.karaoke_controls.description": "Fade hides the player buttons while a song plays. A touch brings them back.",
    "settings.track_double_click.title": "Tap on a song",
    "settings.track_double_click.description": "What a tap does in a list",
    "settings.customization.upload_hint": "Pictures up to 30 MB, MP4 or WebM videos up to 200 MB",
    "settings.sections.startup.title": "Startup",
    "settings.word_timing.description":
      "Times every word of the synced lyrics right on this phone, for any song. The first run downloads the lyrics model; the result is kept.",
    "settings.lyrics_model.description":
      "The model that times words and writes lyrics down right on this phone. Auto takes the full one on a fast network and a processor with 8 threads or more.",
    "ui.settings.save_format.description": "Original keeps the file as it streams. MP3 converts each song.",
    "core.phrase_body":
      "WaVe encrypts the library on this phone. If the key is lost, for example after a reinstall or a move to another phone, only these 24 words can bring it back.",
    "appearance.roles.tint.hint": "Rows and buttons under a finger",
    "visual.studio.import_hint": "It stays on this phone and plays behind the scene.",
    "visual.done.tiktok_hint": "TikTok opens in your browser; pick the saved file on its upload page.",
    "settings.sections.playback.description": "Taps on songs and the starting speed",
    "settings.look_quality.title": "Look on this phone",
    "settings.look_quality.description":
      "Auto picks by this phone's hardware. Best visuals: Home's sky and the karaoke scene run as smoothly as they can. Best performance: they run less smoothly. Everything else looks the same.",
  },
  ru: {
    "ui.home.bring.files": "добавьте файлы с телефона",
    "ui.home.offline.message": "Сохранённые песни и файлы с телефона играют здесь и без сети.",
    "ui.home.look.performance_note": "Небо движется, но менее плавно. Телефону легче.",
    "ui.home.look.title": "Что подходит этому телефону?",
    "ui.island.cached": "Сохранён на этом телефоне",
    "ui.library.tab_local": "На этом телефоне",
    "ui.library.kind_local": "Песни с этого телефона",
    "ui.error.line": "WaVe столкнулся с ошибкой, которую не может исправить сам. Медиатека в порядке. Перезагрузите экран, чтобы продолжить.",
    "ui.karaoke.word_timing.no_audio": "Песня ещё не сохранилась на телефоне",
    "ui.local.added": "Добавлено в «На этом телефоне»",
    "ui.local.empty_message": "Выберите песни или целую папку. WaVe прочитает теги и сыграет их.",
    "ui.settings.key.file": "В системе нет хранилища ключей, поэтому ключ от библиотеки лежит в закрытой папке приложения на этом телефоне.",
    "ui.settings.key.warning": "На этом телефоне нет системного хранилища ключей. Задайте парольную фразу, чтобы защитить файл ключа.",
    "ui.recognize.idle": "Слушайте через микрофон, выберите аудио или видео или вставьте ссылку на видео или пост.",
    "ui.recognize.no_access_microphone": "Разрешите WaVe микрофон в настройках телефона и попробуйте снова.",
    "ui.recognize.error.tool_missing": "Этот файл на телефоне прочитать не получилось.",
    "ui.recognize.error_link.tool_missing": "На телефоне работают только ссылки TikTok. С другими включите видео и слушайте через микрофон.",
    "appearance.fonts.licence": "Шрифты остаются на этом телефоне и не попадают в темы.",
    "settings.karaoke_controls.description": "Кнопки плеера исчезают, пока играет песня. Касание возвращает их.",
    "settings.track_double_click.title": "Нажатие на песню",
    "settings.track_double_click.description": "Что делает нажатие в списке",
    "settings.customization.upload_hint": "Картинки до 30 МБ, видео MP4 или WebM до 200 МБ",
    "settings.sections.startup.title": "Запуск",
    "settings.word_timing.description":
      "Расставляет тайминг каждого слова в синхронизированном тексте прямо на телефоне, для любой песни. В первый раз скачивает модель для текста, результат сохраняется.",
    "settings.lyrics_model.description":
      "Модель, которая расставляет тайминг слов и записывает текст прямо на телефоне. «Авто» выбирает полную при быстрой сети и процессоре от 8 потоков.",
    "ui.settings.save_format.description": "Оригинал сохраняет файл таким, каким он пришёл. MP3 конвертирует каждую песню.",
    "core.phrase_body":
      "WaVe шифрует медиатеку на этом телефоне. Если ключ потеряется, например после переустановки или при переезде на другой телефон, вернуть доступ можно будет только по этим 24 словам.",
    "appearance.roles.tint.hint": "Строки и кнопки под пальцем",
    "visual.studio.import_hint": "Остаётся на этом телефоне и играет позади сцены.",
    "visual.done.tiktok_hint": "TikTok откроется в браузере: выберите сохранённый файл на странице загрузки.",
    "settings.sections.playback.description": "Нажатие на песню и скорость по умолчанию",
    "settings.look_quality.title": "Внешний вид на этом телефоне",
    "settings.look_quality.description":
      "Авто выбирает по железу телефона. Лучшая картинка: небо на главной и сцена караоке идут максимально плавно. Лучшая производительность: они идут менее плавно. Всё остальное выглядит так же.",
  },
};

/** On the website the listener's own songs lie on the server, whatever they listen on. */
export const WEB_TEXTS: { en: Reworded; ru: Reworded } = {
  en: { "ui.library.tab_local": "My files", "ui.library.kind_local": "Your files", "ui.local.added": "Added to My files" },
  ru: { "ui.library.tab_local": "Мои файлы", "ui.library.kind_local": "Ваши файлы", "ui.local.added": "Добавлено в «Мои файлы»" },
};
