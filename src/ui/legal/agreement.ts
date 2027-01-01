/** The user agreement of WaVe. Raise the edition whenever a point changes: everybody is then asked again. */
export const EDITION = 3;

export interface Agreement {
  title: string;
  edition: string;
  intro: readonly string[];
  /** The same in four lines, for the first window. */
  short: readonly string[];
  parts: readonly { title: string; points: readonly string[] }[];
}

/** Any of the papers: see papers.ts. */
export type Terms = Pick<Agreement, "title" | "edition" | "intro" | "parts">;

export const RU: Agreement = {
  title: "Пользовательское соглашение",
  edition: "Редакция 3 от 1 января 2027 года",
  intro: [
    "Здесь описано, на каких условиях можно пользоваться приложением WaVe, его сайтом и аккаунтами WaVe. Соглашение предлагает разработчик WaVe: missed («WaVe от Valhalla»).",
    "Прочитайте его перед началом. Если вы не согласны хотя бы с одним пунктом, не пользуйтесь WaVe и удалите приложение с устройства.",
  ],
  short: [
    "WaVe полностью бесплатный. Платных функций и подписок в нём нет.",
    "Вы пользуетесь WaVe на свой страх и риск и сами отвечаете за то, что в нём включаете.",
    "Музыка принадлежит её авторам и правообладателям. Своего каталога у WaVe нет.",
    "WaVe сделан с помощью ИИ, поэтому в нём могут быть ошибки.",
  ],
  parts: [
    {
      title: "Слова, которые здесь встречаются",
      points: [
        "Разработчик: тот, кто делает и выпускает WaVe. Связь с ним: Telegram @devmode_wtf, почта missed133777@gmail.com.",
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
        "Это действие заменяет подпись: оно значит, что вы прочитали соглашение, поняли его и согласны со всеми пунктами.",
        "WaVe не предназначен для детей младше 14 лет. Если вам от 14 до 18, принимайте соглашение вместе с родителями или опекуном.",
        "Если по закону вашей страны или по правилам сторонних сервисов вам нельзя пользоваться такой программой, не пользуйтесь WaVe.",
        "Разработчик может менять соглашение. Новую редакцию WaVe покажет при запуске и попросит принять ещё раз.",
      ],
    },
    {
      title: "Что можно и чего нельзя",
      points: [
        "WaVe бесплатный и сделан для личного прослушивания. Слушайте его для себя на любом числе устройств. Включать через него музыку для публики, например в кафе, в эфире или на мероприятии, можно, только если у вас есть разрешения правообладателей.",
        "Код WaVe открыт под лицензией GNU AGPL v3: его можно изучать, менять и распространять на её условиях. Соглашение этих прав не отнимает и не сужает. Если оно расходится с лицензией, действует лицензия.",
        "Сервером, сайтом и аккаунтами WaVe нельзя торговать. Нельзя мешать их работе, входить в чужие аккаунты, распространять через них вредоносные программы и нарушать с их помощью закон или права других людей.",
        "Сервером и сайтом WaVe нельзя пользоваться, чтобы массово выкачивать материалы, обходить техническую защиту и платные ограничения сторонних сервисов или давать к этим материалам доступ другим.",
        "То, что вы сами загружаете в WaVe (аватарка, обложки, названия и описания плейлистов), не должно нарушать закон и чужие права. Отвечаете за это вы, а разработчик может это удалить.",
        "Если есть признаки нарушения, жалоба или требование закона, разработчик может ограничить, закрыть или удалить аккаунт, в том числе без предупреждения.",
        "Логин и пароль вы храните сами и сами отвечаете за то, что делается в вашем аккаунте.",
      ],
    },
    {
      title: "Музыка и авторские права",
      points: [
        "WaVe это плеер. Он находит песни на сторонних сервисах и в ваших файлах и передаёт запросы между вашим устройством и этими сервисами. Своего каталога музыки у него нет.",
        "Права на материалы принадлежат авторам, исполнителям и другим правообладателям. Соглашение не даёт вам на них никаких прав.",
        "WaVe не связан со сторонними сервисами, и они его не одобряли.",
        "Их названия и знаки принадлежат их владельцам и упоминаются, только чтобы было понятно, откуда приходит музыка. У этих сервисов свои правила, и соблюдать их должны вы: например, условия YouTube (youtube.com/t/terms) и SoundCloud (soundcloud.com/terms-of-use). Если сервис ограничит или закроет ваш аккаунт, разработчик за это не отвечает.",
        "Вы сами решаете, что слушать и добавлять, и сами отвечаете за то, что у вас есть на это право: по закону вашей страны, по правилам сервиса или с разрешения правообладателя.",
        "WaVe не сохраняет песни со сторонних сервисов в файлы. Чтобы музыка не прерывалась, он держит на устройстве временный кэш. Доставать из него материалы, публиковать их, раздавать и продавать без разрешения правообладателя нельзя.",
        "Если вы правообладатель и считаете, что WaVe нарушает ваши права, напишите на missed133777@gmail.com. Укажите материал, ссылку на него и чем подтверждаются ваши права. Если обращение обосновано, разработчик в разумный срок уберёт то, что зависит от WaVe.",
        "Ответ на жалобу и удаление материала не значат, что разработчик признаёт нарушение. Удалить песню с самого стороннего сервиса он не может: для этого пишите туда.",
        "Аккаунты тех, кто нарушает чужие права повторно, закрываются.",
      ],
    },
    {
      title: "На свой страх и риск",
      points: [
        "WaVe даётся как есть. Разработчик не обещает, что он всегда будет работать, подойдёт именно вам, найдёт и включит любую песню.",
        "WaVe сделан с помощью искусственного интеллекта на основе плеера с открытым кодом. В нём могут быть ошибки.",
        "Вы пользуетесь WaVe на свой страх и риск. Насколько это позволяет закон, разработчик не отвечает за ущерб, потерянные данные и упущенную выгоду, за то, как вы пользуетесь WaVe, и за права, которые вы при этом нарушили.",
        "Вы не платите за WaVe, поэтому разработчик, насколько это позволяет закон, не возмещает и косвенные убытки: простой, испорченные файлы, потерянные плейлисты, расходы на связь. Важное храните ещё где-нибудь.",
        "Если из-за того, что вы сделали с помощью WaVe, претензию предъявят разработчику, вы, насколько это позволяет закон, сами её улаживаете и возмещаете его подтверждённые расходы.",
        "Разработчик не отвечает за сторонние сервисы: они могут измениться, перестать работать или ограничить доступ.",
        "Разработчик отвечает только за WaVe со своего сайта и своей страницы на GitHub. Чужие копии, изменённые версии и чужие серверы на нём не лежат.",
        "Функции WaVe могут меняться и пропадать, а сайт, сервер и само приложение могут прекратить работу в любой день и без предупреждения. Никто не отвечает за то, что вызвано обстоятельствами вне его власти.",
        "Права, которые закон даёт вам без возможности от них отказаться, остаются у вас.",
      ],
    },
    {
      title: "Ваши данные",
      points: [
        "Без аккаунта медиатека, история и настройки приложения лежат на вашем устройстве. Плеер на сайте открывается только после входа в аккаунт.",
        "С аккаунтом на сервере WaVe хранятся логин, пароль в виде хеша, аватарка, лайки, плейлисты с обложками, сохранённые альбомы и исполнители, любимые артисты и время последнего входа. Почту и телефон WaVe не спрашивает.",
        "История прослушиваний уходит на сервер, только если вы это разрешили. Выключить можно в аккаунте, тогда она удаляется с сервера.",
        "Администратор сервера видит список аккаунтов, их лайки и плейлисты, а также историю тех, кто разрешил её отправлять.",
        "Плеер на сайте работает на сервере WaVe. Сервер узнаёт вас по cookie, хранит ваш профиль плеера и сам обращается за вас к сторонним сервисам. Профиль, в который долго не заходят, удаляется.",
        "Чтобы найти и включить песню, показать её текст или распознать её, приложение обращается к сторонним сервисам. Они видят ваш IP-адрес и сам запрос, и дальше действуют их правила.",
        "WaVe не показывает рекламу, не продаёт данные и не передаёт их рекламодателям.",
        "Подробно о том, что хранится, куда и зачем уходит, рассказано в политике конфиденциальности. Она часть этого соглашения и открывается рядом с ним.",
        "Чтобы удалить аккаунт вместе с данными, напишите разработчику. Данные на своём устройстве вы удаляете сами.",
      ],
    },
    {
      title: "Остальное",
      points: [
        "Жалобы правообладателей: missed133777@gmail.com. Остальные вопросы: туда же или в Telegram @devmode_wtf.",
        "Если возник спор, сначала напишите разработчику и попробуйте договориться. Если за 30 дней не получилось, спор решается по закону страны, где живёт разработчик, и в суде по месту его жительства, если закон не даёт вам права выбрать другой.",
        "Если разработчик не сразу потребовал выполнить какой-то пункт, он от него не отказался.",
        "Для тех, кто берёт код WaVe, ставит свой сервер или присылает изменения, есть отдельные условия для разработчиков. Они лежат рядом с исходным кодом и на сайте.",
        "Если какой-то пункт окажется недействительным, остальные продолжают действовать.",
        "Главной считается редакция на русском языке, перевод сделан для удобства.",
      ],
    },
  ],
};

export const EN: Agreement = {
  title: "User agreement",
  edition: "Edition 3 of 1 January 2027",
  intro: [
    "These are the terms on which the WaVe app, its website and WaVe accounts may be used. The agreement is offered by the developer of WaVe: missed (“WaVe by Valhalla”).",
    "Read it before you start. If you disagree with any point, do not use WaVe and remove the app from your device.",
  ],
  short: [
    "WaVe is completely free. It has no paid features and no subscriptions.",
    "You use WaVe at your own risk and answer for what you play in it.",
    "Music belongs to its authors and rights holders. WaVe has no catalogue of its own.",
    "WaVe was made with the help of AI, so it may have mistakes.",
  ],
  parts: [
    {
      title: "Words used here",
      points: [
        "Developer: whoever makes and releases WaVe. Contact: Telegram @devmode_wtf, e-mail missed133777@gmail.com.",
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
        "Doing so takes the place of a signature: it means you have read the agreement, understood it and agree with every point.",
        "WaVe is not meant for children under 14. If you are between 14 and 18, accept the agreement together with a parent or guardian.",
        "If the law of your country or the rules of third-party services do not let you use such a program, do not use WaVe.",
        "The developer may change the agreement. WaVe shows a new edition when it starts and asks you to accept it again.",
      ],
    },
    {
      title: "What you may and may not do",
      points: [
        "WaVe is free and made for personal listening. Listen for yourself on as many devices as you like. Playing music to the public through it, for example in a café, on air or at an event, is allowed only if you have the permissions of the rights holders.",
        "The code of WaVe is open under the GNU AGPL v3: you may study, change and distribute it on the terms of that licence. This agreement does not take away or narrow those rights. Where the two differ, the licence applies.",
        "The server, the website and the accounts of WaVe may not be sold. You may not disrupt them, enter other people's accounts, spread malware through them or use them to break the law or the rights of others.",
        "The server and the website of WaVe may not be used to take materials out in bulk, to get round technical protection or paid limits of third-party services, or to give others access to such materials.",
        "What you upload to WaVe yourself (your picture, covers, names and descriptions of playlists) must not break the law or the rights of others. You answer for it, and the developer may remove it.",
        "If there are signs of a breach, a complaint or a demand of the law, the developer may limit, close or delete an account, also without notice.",
        "You keep your login and password yourself and answer for what is done in your account.",
      ],
    },
    {
      title: "Music and copyright",
      points: [
        "WaVe is a player. It finds songs on third-party services and in your files and passes requests between your device and those services. It has no music catalogue of its own.",
        "The rights to the materials belong to authors, performers and other rights holders. This agreement gives you no rights to them.",
        "WaVe is not connected with the third-party services and is not endorsed by them.",
        "Their names and marks belong to their owners and are mentioned only to show where the music comes from. Those services have rules of their own, and keeping to them is up to you: for example, the terms of YouTube (youtube.com/t/terms) and SoundCloud (soundcloud.com/terms-of-use). If a service limits or closes your account, the developer is not responsible.",
        "You decide what to listen to and add, and you answer for having the right to do so: under the law of your country, the rules of the service or with the permission of the rights holder.",
        "WaVe does not save songs from third-party services as files. It keeps a temporary cache on the device so that the music does not break off. Without the permission of the rights holder, materials may not be taken out of it, published, shared or sold.",
        "If you are a rights holder and believe WaVe infringes your rights, write to missed133777@gmail.com. Name the material, give a link to it and say what confirms your rights. If the request is justified, the developer removes what depends on WaVe within a reasonable time.",
        "An answer to a complaint or the removal of a material does not mean that the developer admits an infringement. The developer cannot remove a song from the third-party service itself: write to that service for this.",
        "Accounts of those who infringe the rights of others repeatedly are closed.",
      ],
    },
    {
      title: "At your own risk",
      points: [
        "WaVe is provided as is. The developer does not promise that it will always work, suit you, or find and play every song.",
        "WaVe was made with the help of artificial intelligence on the basis of an open-source player. It may have mistakes.",
        "You use WaVe at your own risk. As far as the law allows, the developer is not liable for damage, lost data or lost profit, for how you use WaVe, or for rights you infringe while doing so.",
        "You do not pay for WaVe, so as far as the law allows the developer does not make good indirect losses either: downtime, damaged files, lost playlists, the cost of your connection. Keep what matters somewhere else as well.",
        "If a claim is made against the developer because of what you did with WaVe, you settle it yourself as far as the law allows and make good the proven costs of the developer.",
        "The developer is not responsible for third-party services: they may change, stop working or restrict access.",
        "The developer answers only for WaVe from the WaVe website and its GitHub page, not for copies, modified versions and servers of other people.",
        "Features of WaVe may change or disappear, and the website, the server and the app itself may be discontinued on any day and without notice. Nobody answers for what is caused by circumstances beyond their control.",
        "Rights that the law gives you and that cannot be waived remain yours.",
      ],
    },
    {
      title: "Your data",
      points: [
        "Without an account, the library, the history and the settings of the app stay on your device. The player on the website opens only after you sign in to an account.",
        "With an account, the WaVe server keeps your login, a hash of your password, your picture, likes, playlists with their covers, saved albums and artists, favourite artists and the time you were last seen. WaVe does not ask for an e-mail address or a phone number.",
        "Your listening history goes to the server only if you allowed it. You can turn it off in your account, and it is then deleted from the server.",
        "The administrator of the server sees the list of accounts, their likes and playlists, and the history of those who allowed it to be sent.",
        "The player on the website runs on the WaVe server. The server knows you by a cookie, keeps your player profile and turns to third-party services for you. A profile nobody opens for a long time is deleted.",
        "To find and play a song, show its lyrics or recognise it, the app turns to third-party services. They see your IP address and the request itself, and their own rules apply from there.",
        "WaVe shows no advertising, does not sell data and does not pass it to advertisers.",
        "What is kept and what is sent, where and why, is described in detail in the privacy policy. It is part of this agreement and opens next to it.",
        "To delete your account together with its data, write to the developer. Data on your own device you delete yourself.",
      ],
    },
    {
      title: "Other terms",
      points: [
        "Complaints from rights holders: missed133777@gmail.com. Other questions: the same address or Telegram @devmode_wtf.",
        "If there is a dispute, first write to the developer and try to settle it. If that fails within 30 days, the dispute is resolved under the law of the country where the developer lives and by the court of their place of residence, unless the law lets you choose another.",
        "If the developer does not insist on a point at once, the point is not waived.",
        "There are separate terms for developers: for those who take the code of WaVe, run a server of their own or send changes. They are kept with the source code and on the website.",
        "If one of the points turns out to be invalid, the others remain in force.",
        "The Russian edition prevails; the translation is for convenience.",
      ],
    },
  ],
};

export const agreementIn = (locale: string): Agreement => (locale.startsWith("ru") ? RU : EN);
