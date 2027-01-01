import type { Agreement } from "./agreement";

/**
 * The terms for developers. The code itself is given by the AGPL, which allows no further restrictions, so these only
 * explain it and set rules for what the licence does not cover: the server, the name and the changes sent in.
 * CONTRIBUTING.md holds the same text; `developers.test.tsx` keeps the two together.
 */
export type Terms = Pick<Agreement, "title" | "edition" | "intro" | "parts">;

export const DEVELOPERS_RU: Terms = {
  title: "Условия для разработчиков",
  edition: "Редакция 1 от 1 января 2027 года",
  intro: [
    "Эти условия для тех, кто берёт код WaVe, выпускает свою версию, ставит свой сервер или присылает изменения. Их предлагает разработчик WaVe: missed («WaVe от Valhalla»).",
    "Права на код даёт только лицензия GNU AGPL v3 вместе с файлом NOTICE. Условия не добавляют к ней запретов. Если они с ней расходятся, действует лицензия.",
  ],
  parts: [
    {
      title: "Если вы берёте код",
      points: [
        "Код можно изучать, менять и распространять. Свою версию вы выпускаете под той же лицензией и даёте к ней полный исходный код, в том числе тем, кто пользуется ею через сайт или сервер.",
        "Сохраняйте LICENSE, NOTICE и строки об авторах. Строки «WaVe by missed | @devmode_wtf» и «Visual engine by Denys Ziuziuk and contributors · nuvo.quest» остаются в окне «О приложении», как требует NOTICE.",
        "Пишите, что ваша версия изменена, и с какого времени. Нельзя выдавать её за настоящий WaVe.",
        "Имя WaVe, логотип и иконка лицензией не передаются. Дайте своей версии другое имя и другую иконку. Подробности в TRADEMARKS.md.",
        "Замените в своей версии почту для жалоб, ссылки на автора и соглашение на свои: за неё отвечаете вы.",
      ],
    },
    {
      title: "Сервер и сайт WaVe",
      points: [
        "Лицензия даёт права на код, но не на работающий сервер, сайт и аккаунты WaVe. Ими пользуются на условиях пользовательского соглашения.",
        "Не подключайте к ним свои версии, ботов и сторонние программы без письменного согласия разработчика WaVe. Поставьте свой сервер: всё нужное лежит в папке server.",
        "Если у вас свой сервер или сайт, вы сами принимаете жалобы, храните данные своих пользователей по закону своей страны и заключаете с ними своё соглашение.",
      ],
    },
    {
      title: "Кто за что отвечает",
      points: [
        "Код даётся как есть, без гарантий. Насколько это позволяет закон, разработчик WaVe не отвечает за ущерб от кода, от версий на его основе и от чужих серверов. То же сказано в разделах 15 и 16 лицензии.",
        "За свою версию, её пользователей, музыку в ней и соблюдение закона отвечаете вы. Если из-за неё претензию предъявят разработчику WaVe, вы, насколько это позволяет закон, сами её улаживаете.",
        "Лицензия на код не даёт прав на музыку, обложки и тексты песен и не разрешает ничего от имени YouTube, SoundCloud и других сервисов. Их правила, ключи и разрешения вы изучаете и получаете сами.",
        "WaVe не связан с этими сервисами, с правообладателями и с автором Nuvo. Не пишите, что они или разработчик WaVe одобрили вашу версию.",
      ],
    },
    {
      title: "Если вы присылаете изменения",
      points: [
        "Присылая изменение, вы подтверждаете, что написали его сами или имеете право его передать, и отдаёте его под GNU AGPL v3 или более поздней версией. Авторство остаётся за вами.",
        "Подпишите коммит строкой Signed-off-by: она значит, что вы согласны с Developer Certificate of Origin 1.1 (developercertificate.org).",
        "Если внутри есть чужой код, картинки, шрифты или звуки, укажите откуда они и под какой лицензией. Без этого изменение не принимается. Если вам помогал ИИ, проверьте результат и скажите об этом.",
        "Если окажется, что права на присланное принадлежат не вам, отвечаете за это вы, насколько это позволяет закон, а код убирают из WaVe.",
        "Изменения принимаются бесплатно и не делают вас сотрудником или партнёром. Разработчик может их отклонить, переделать или убрать без объяснений.",
      ],
    },
    {
      title: "Что в WaVe не принимается",
      points: [
        "Код, который сохраняет песни со сторонних сервисов в файлы, обходит техническую защиту (DRM), рекламу или платный доступ.",
        "Чужие ключи, пароли, токены, слитый код и материалы без разрешения правообладателя.",
        "Скрытый сбор данных, реклама, майнеры и всё, о чём пользователь не знает.",
      ],
    },
    {
      title: "Уязвимости",
      points: [
        "О найденной уязвимости напишите на missed133777@gmail.com, а не в открытые Issues, и дайте время её исправить.",
        "Проверяйте на своём сервере и своём аккаунте. Чужие данные не открывайте, не копируйте и не публикуйте, работу сервера не нарушайте. Вознаграждения за находки нет.",
      ],
    },
    {
      title: "Остальное",
      points: [
        "Вы соглашаетесь с условиями, когда присылаете изменение, сообщаете об уязвимости или получаете согласие на работу с сервером WaVe. Чтобы пользоваться кодом, достаточно соблюдать лицензию.",
        "Условия могут меняться. К присланному раньше относится та редакция, которая тогда действовала.",
        "Связь: missed133777@gmail.com или Telegram @devmode_wtf. Главной считается редакция на русском языке.",
      ],
    },
  ],
};

export const DEVELOPERS_EN: Terms = {
  title: "Terms for developers",
  edition: "Edition 1 of 1 January 2027",
  intro: [
    "These terms are for those who take the code of WaVe, release a version of their own, run their own server or send changes. They are offered by the developer of WaVe: missed (“WaVe by Valhalla”).",
    "The rights to the code are given only by the GNU AGPL v3 together with the NOTICE file. These terms add no restrictions to it. Where the two differ, the licence applies.",
  ],
  parts: [
    {
      title: "If you take the code",
      points: [
        "You may study, change and distribute the code. You release your version under the same licence and offer its complete source, also to those who use it through a website or a server.",
        "Keep LICENSE, NOTICE and the lines about the authors. The lines “WaVe by missed | @devmode_wtf” and “Visual engine by Denys Ziuziuk and contributors · nuvo.quest” stay in the About screen, as NOTICE requires.",
        "Say that your version is modified, and since when. It may not be presented as the original WaVe.",
        "The name WaVe, its logo and its icon are not covered by the licence. Give your version another name and another icon. See TRADEMARKS.md.",
        "Replace the address for complaints, the links to the author and the agreement in your version with your own: you answer for it.",
      ],
    },
    {
      title: "The server and the website of WaVe",
      points: [
        "The licence gives rights to the code, not to the running server, the website and the accounts of WaVe. Those are used on the terms of the user agreement.",
        "Do not connect your versions, bots and other programs to them without the written consent of the developer of WaVe. Run a server of your own: everything needed is in the server folder.",
        "If you have a server or a website of your own, you take the complaints, keep the data of your users as the law of your country requires and make your own agreement with them.",
      ],
    },
    {
      title: "Who answers for what",
      points: [
        "The code is provided as is, without warranties. As far as the law allows, the developer of WaVe is not liable for damage caused by the code, by versions based on it or by the servers of others. Sections 15 and 16 of the licence say the same.",
        "You answer for your version, its users, the music in it and for keeping to the law. If a claim is made against the developer of WaVe because of it, you settle it yourself as far as the law allows.",
        "The licence of the code gives no rights to music, covers and lyrics and permits nothing on behalf of YouTube, SoundCloud and other services. Their rules, keys and permissions are yours to study and obtain.",
        "WaVe is not connected with those services, with rights holders or with the author of Nuvo. Do not say that they or the developer of WaVe approved your version.",
      ],
    },
    {
      title: "If you send changes",
      points: [
        "By sending a change you confirm that you wrote it yourself or have the right to pass it on, and you give it under the GNU AGPL v3 or any later version. You remain its author.",
        "Sign the commit with a Signed-off-by line: it means that you agree with the Developer Certificate of Origin 1.1 (developercertificate.org).",
        "If there is code, pictures, fonts or sounds of others inside, say where they come from and under which licence. Without that the change is not accepted. If an AI helped you, check the result and say so.",
        "If the rights to what you sent turn out not to be yours, you answer for it as far as the law allows, and the code is removed from WaVe.",
        "Changes are accepted free of charge and do not make you an employee or a partner. The developer may decline, rework or remove them without giving reasons.",
      ],
    },
    {
      title: "What WaVe does not accept",
      points: [
        "Code that saves songs from third-party services as files or gets round technical protection (DRM), advertising or paid access.",
        "Keys, passwords and tokens of others, leaked code and materials without the permission of the rights holder.",
        "Hidden collection of data, advertising, miners and anything the user does not know about.",
      ],
    },
    {
      title: "Vulnerabilities",
      points: [
        "Report a vulnerability to missed133777@gmail.com, not in the open Issues, and give time to fix it.",
        "Test on your own server and your own account. Do not open, copy or publish the data of others and do not disrupt the server. There is no reward for findings.",
      ],
    },
    {
      title: "Other terms",
      points: [
        "You agree to these terms when you send a change, report a vulnerability or receive consent to work with the WaVe server. To use the code, keeping to the licence is enough.",
        "The terms may change. What was sent earlier is covered by the edition in force at that time.",
        "Contact: missed133777@gmail.com or Telegram @devmode_wtf. The Russian edition prevails.",
      ],
    },
  ],
};

export const developersIn = (locale: string): Terms => (locale.startsWith("ru") ? DEVELOPERS_RU : DEVELOPERS_EN);

const written = ({ title, edition, intro, parts }: Terms): string =>
  [
    `# ${title}`,
    edition,
    ...intro,
    ...parts.flatMap((part, index) => [`## ${index + 1}. ${part.title}`, part.points.map((point, row) => `${index + 1}.${row + 1}. ${point}`).join("\n\n")]),
  ].join("\n\n");

/** The text of CONTRIBUTING.md. */
export const developersFile = (): string => `${written(DEVELOPERS_RU)}\n\n---\n\n${written(DEVELOPERS_EN)}\n`;
