/** The user agreement of WaVe. Raise the edition whenever a point changes: everybody is then asked again. */
export const EDITION = 1;

export interface Agreement {
  title: string;
  edition: string;
  intro: readonly string[];
  /** The same in four lines, for the first window. */
  short: readonly string[];
  parts: readonly { title: string; points: readonly string[] }[];
}

export const RU: Agreement = {
  title: "Пользовательское соглашение",
  edition: "Редакция 1 от 1 января 2027 года",
  intro: [
    "Здесь описано, на каких условиях можно пользоваться приложением WaVe, его сайтом и аккаунтами WaVe. Соглашение предлагает разработчик WaVe: missed («WaVe от Valhalla»).",
    "Прочитайте его перед началом. Если вы не согласны хотя бы с одним пунктом, не пользуйтесь WaVe и удалите приложение с устройства.",
  ],
  short: [
    "WaVe полностью бесплатный. Платных функций и подписок в нём нет.",
    "Вы пользуетесь WaVe на свой страх и риск.",
    "Музыка принадлежит её авторам и правообладателям. Своего каталога у WaVe нет.",
    "WaVe сделан с помощью ИИ, поэтому в нём могут быть ошибки.",
  ],
  parts: [
    {
      title: "Слова, которые здесь встречаются",
      points: [
        "Разработчик: тот, кто делает и выпускает WaVe. Связь с ним: Telegram @devmode_wtf.",
        "Вы, или пользователь: человек, который установил WaVe, открыл его сайт или создал аккаунт.",
        "WaVe: приложения для Windows и Android, сайт с плеером и сервер, на котором хранятся аккаунты.",
        "Сторонние сервисы: YouTube, SoundCloud, сервисы текстов песен, распознавания музыки и другие площадки, к которым обращается WaVe.",
        "Материалы: музыка, видео, обложки, тексты песен и всё остальное, что приходит со сторонних сервисов или из ваших файлов.",
      ],
    },
    {
      title: "Когда соглашение начинает действовать",
      points: [
        "С момента, когда вы нажали «Принять», создали аккаунт или начали пользоваться WaVe.",
        "Если вам нет 18 лет, принимайте соглашение вместе с родителями или опекуном.",
        "Разработчик может менять соглашение. Новую редакцию WaVe покажет при запуске и попросит принять ещё раз.",
      ],
    },
    {
      title: "Что можно и чего нельзя",
      points: [
        "WaVe бесплатный. Слушайте его для себя на любом числе устройств.",
        "Код WaVe открыт под лицензией GNU AGPL v3: его можно изучать, менять и распространять на её условиях. Соглашение этих прав не отнимает и не сужает. Если оно расходится с лицензией, действует лицензия.",
        "Сервером, сайтом и аккаунтами WaVe нельзя торговать. Нельзя мешать их работе, входить в чужие аккаунты, распространять через них вредоносные программы и нарушать с их помощью закон или права других людей.",
        "Аккаунт, с которого это делают, разработчик может закрыть или удалить.",
        "Логин и пароль вы храните сами и сами отвечаете за то, что делается в вашем аккаунте.",
      ],
    },
    {
      title: "Музыка и авторские права",
      points: [
        "WaVe это плеер. Он находит песни на сторонних сервисах и в ваших файлах и передаёт запросы между вашим устройством и этими сервисами. Своего каталога музыки у него нет.",
        "Права на материалы принадлежат авторам, исполнителям и другим правообладателям. Соглашение не даёт вам на них никаких прав.",
        "WaVe не связан со сторонними сервисами, и они его не одобряли.",
        "Вы сами решаете, что слушать, скачивать и добавлять, и сами отвечаете за то, что у вас есть на это право: по закону вашей страны, по правилам сервиса или с разрешения правообладателя.",
        "Скачанное предназначено только для вас. Без разрешения правообладателя его нельзя публиковать, раздавать и продавать.",
        "Если вы правообладатель и считаете, что WaVe нарушает ваши права, напишите разработчику в Telegram @devmode_wtf. Укажите материал, ссылку на него и чем подтверждаются ваши права. Если обращение обосновано, разработчик уберёт то, что зависит от WaVe.",
      ],
    },
    {
      title: "На свой страх и риск",
      points: [
        "WaVe даётся как есть. Разработчик не обещает, что он всегда будет работать, подойдёт именно вам, найдёт и включит любую песню.",
        "WaVe сделан с помощью искусственного интеллекта на основе плеера с открытым кодом. В нём могут быть ошибки.",
        "Вы пользуетесь WaVe на свой страх и риск. Насколько это позволяет закон, разработчик не отвечает за ущерб, потерянные данные и упущенную выгоду, за то, как вы пользуетесь WaVe, и за права, которые вы при этом нарушили.",
        "Разработчик не отвечает за сторонние сервисы: они могут измениться, перестать работать, ограничить доступ или закрыть ваш аккаунт у них.",
        "Разработчик не отвечает за копии WaVe, скачанные не с его сайта и не с его страницы на GitHub.",
        "Функции WaVe могут меняться и пропадать, а сам он может прекратить работу. Никто не отвечает за то, что вызвано обстоятельствами вне его власти.",
        "Права, которые закон даёт вам без возможности от них отказаться, остаются у вас.",
      ],
    },
    {
      title: "Ваши данные",
      points: [
        "Без аккаунта медиатека, история и настройки приложения лежат на вашем устройстве.",
        "С аккаунтом на сервере WaVe хранятся логин, пароль в виде хеша, аватарка, лайки, плейлисты с обложками, сохранённые альбомы и исполнители, любимые артисты и время последнего входа. Почту и телефон WaVe не спрашивает.",
        "История прослушиваний уходит на сервер, только если вы это разрешили. Выключить можно в аккаунте, тогда она удаляется с сервера.",
        "Администратор сервера видит список аккаунтов, их лайки и плейлисты, а также историю тех, кто разрешил её отправлять.",
        "Плеер на сайте работает на сервере WaVe. Сервер узнаёт вас по cookie, хранит ваш профиль плеера и сам обращается за вас к сторонним сервисам. Профиль, в который долго не заходят, удаляется.",
        "Чтобы найти и включить песню, показать её текст или распознать её, приложение обращается к сторонним сервисам. Они видят ваш IP-адрес и сам запрос, и дальше действуют их правила.",
        "WaVe не показывает рекламу, не продаёт данные и не передаёт их рекламодателям.",
        "Чтобы удалить аккаунт вместе с данными, напишите разработчику. Данные на своём устройстве вы удаляете сами.",
      ],
    },
    {
      title: "Остальное",
      points: [
        "Вопросы и жалобы: Telegram @devmode_wtf.",
        "Если возник спор, сначала напишите разработчику и попробуйте договориться. Если за 30 дней не получилось, спор решается по закону.",
        "Если какой-то пункт окажется недействительным, остальные продолжают действовать.",
        "Главной считается редакция на русском языке, перевод сделан для удобства.",
      ],
    },
  ],
};

export const EN: Agreement = {
  title: "User agreement",
  edition: "Edition 1 of 1 January 2027",
  intro: [
    "These are the terms on which the WaVe app, its website and WaVe accounts may be used. The agreement is offered by the developer of WaVe: missed (“WaVe by Valhalla”).",
    "Read it before you start. If you disagree with any point, do not use WaVe and remove the app from your device.",
  ],
  short: [
    "WaVe is completely free. It has no paid features and no subscriptions.",
    "You use WaVe at your own risk.",
    "Music belongs to its authors and rights holders. WaVe has no catalogue of its own.",
    "WaVe was made with the help of AI, so it may have mistakes.",
  ],
  parts: [
    {
      title: "Words used here",
      points: [
        "Developer: whoever makes and releases WaVe. Contact: Telegram @devmode_wtf.",
        "You, or the user: a person who installed WaVe, opened its website or created an account.",
        "WaVe: the apps for Windows and Android, the website with the player and the server that keeps the accounts.",
        "Third-party services: YouTube, SoundCloud, services for lyrics and music recognition, and other places WaVe turns to.",
        "Materials: music, videos, covers, lyrics and everything else that comes from third-party services or from your files.",
      ],
    },
    {
      title: "When the agreement takes effect",
      points: [
        "From the moment you press “Accept”, create an account or start using WaVe.",
        "If you are under 18, accept the agreement together with a parent or guardian.",
        "The developer may change the agreement. WaVe shows a new edition when it starts and asks you to accept it again.",
      ],
    },
    {
      title: "What you may and may not do",
      points: [
        "WaVe is free. Listen for yourself on as many devices as you like.",
        "The code of WaVe is open under the GNU AGPL v3: you may study, change and distribute it on the terms of that licence. This agreement does not take away or narrow those rights. Where the two differ, the licence applies.",
        "The server, the website and the accounts of WaVe may not be sold. You may not disrupt them, enter other people's accounts, spread malware through them or use them to break the law or the rights of others.",
        "The developer may close or delete an account used for any of this.",
        "You keep your login and password yourself and answer for what is done in your account.",
      ],
    },
    {
      title: "Music and copyright",
      points: [
        "WaVe is a player. It finds songs on third-party services and in your files and passes requests between your device and those services. It has no music catalogue of its own.",
        "The rights to the materials belong to authors, performers and other rights holders. This agreement gives you no rights to them.",
        "WaVe is not connected with the third-party services and is not endorsed by them.",
        "You decide what to listen to, download and add, and you answer for having the right to do so: under the law of your country, the rules of the service or with the permission of the rights holder.",
        "What you download is for you alone. Without the permission of the rights holder it may not be published, shared or sold.",
        "If you are a rights holder and believe WaVe infringes your rights, write to the developer on Telegram: @devmode_wtf. Name the material, give a link to it and say what confirms your rights. If the request is justified, the developer removes what depends on WaVe.",
      ],
    },
    {
      title: "At your own risk",
      points: [
        "WaVe is provided as is. The developer does not promise that it will always work, suit you, or find and play every song.",
        "WaVe was made with the help of artificial intelligence on the basis of an open-source player. It may have mistakes.",
        "You use WaVe at your own risk. As far as the law allows, the developer is not liable for damage, lost data or lost profit, for how you use WaVe, or for rights you infringe while doing so.",
        "The developer is not responsible for third-party services: they may change, stop working, restrict access or close your account with them.",
        "The developer is not responsible for copies of WaVe downloaded from anywhere but the WaVe website and its GitHub page.",
        "Features of WaVe may change or disappear, and WaVe itself may be discontinued. Nobody answers for what is caused by circumstances beyond their control.",
        "Rights that the law gives you and that cannot be waived remain yours.",
      ],
    },
    {
      title: "Your data",
      points: [
        "Without an account, the library, the history and the settings of the app stay on your device.",
        "With an account, the WaVe server keeps your login, a hash of your password, your picture, likes, playlists with their covers, saved albums and artists, favourite artists and the time you were last seen. WaVe does not ask for an e-mail address or a phone number.",
        "Your listening history goes to the server only if you allowed it. You can turn it off in your account, and it is then deleted from the server.",
        "The administrator of the server sees the list of accounts, their likes and playlists, and the history of those who allowed it to be sent.",
        "The player on the website runs on the WaVe server. The server knows you by a cookie, keeps your player profile and turns to third-party services for you. A profile nobody opens for a long time is deleted.",
        "To find and play a song, show its lyrics or recognise it, the app turns to third-party services. They see your IP address and the request itself, and their own rules apply from there.",
        "WaVe shows no advertising, does not sell data and does not pass it to advertisers.",
        "To delete your account together with its data, write to the developer. Data on your own device you delete yourself.",
      ],
    },
    {
      title: "Other terms",
      points: [
        "Questions and complaints: Telegram @devmode_wtf.",
        "If there is a dispute, first write to the developer and try to settle it. If that fails within 30 days, the dispute is resolved under the law.",
        "If one of the points turns out to be invalid, the others remain in force.",
        "The Russian edition prevails; the translation is for convenience.",
      ],
    },
  ],
};

export const agreementIn = (locale: string): Agreement => (locale.startsWith("ru") ? RU : EN);
