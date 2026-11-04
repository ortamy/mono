/**
 * Словарь демо-страницы Dental House: грузинский (KA), английский (EN), русский (RU).
 *
 * Это не тексты студии, а макет «сайта клиники», поэтому словарь живёт рядом со
 * страницей: новый язык добавляется правкой одного файла, а не поиском строк по
 * JSX. Грузинский — язык по умолчанию, как `lang: "ka"` в
 * content/demos/dental-house.json и у пилотного клиента в lib/pilot-clients.ts.
 *
 * Цены и названия услуг продублированы здесь осознанно: консьерж отвечает по
 * базе знаний из JSON, а страница показывает те же цифры на трёх языках.
 * Меняете цену — поменяйте в обоих местах: tests/demo-i18n.test.mts сверяет
 * числа в словаре с JSON и падает, если они разъехались.
 */

export type DemoLang = 'ka' | 'en' | 'ru'

export const DEMO_LANGS: readonly DemoLang[] = ['ka', 'en', 'ru']

/** Язык по умолчанию: грузинский. Он же уходит в data-lang виджета. */
export const DEFAULT_DEMO_LANG: DemoLang = 'ka'

/**
 * Названия языков пишутся на самих языках, а не переводятся: посетитель должен
 * узнать свой язык в переключателе, даже если страница сейчас на другом.
 */
export const LANGUAGE_NAMES: Record<DemoLang, string> = {
  ka: 'ქართული',
  en: 'English',
  ru: 'Русский',
}

export type DemoServiceCopy = {
  name: string
  price: string
  duration: string
  description: string
}

export type DemoFaqItemCopy = {
  question: string
  answer: string
}

export type DemoFeatureCopy = {
  title: string
  text: string
}

export type DentalHouseCopy = {
  header: {
    tagline: string
    hours: string
    /** Подпись кнопки записи: максимум два слова (docs/ENGINEERING_RULES.md). */
    bookCta: string
    /** aria-label группы переключателя языка. */
    language: string
  }
  /** Плашка «это демо» над шапкой. Иконка рисуется отдельно, в тексте её нет. */
  banner: string
  hero: {
    city: string
    title: string
    titleAccent: string
    lead: string
    checklist: readonly string[]
  }
  faq: {
    title: string
    items: readonly DemoFaqItemCopy[]
    askCta: string
    note: string
  }
  services: {
    eyebrow: string
    title: string
    note: string
    items: readonly DemoServiceCopy[]
  }
  features: readonly DemoFeatureCopy[]
  footer: {
    /** Нижняя строка футера; название клиники добавляется в JSX. */
    note: string
  }
}

export const COPY: Record<DemoLang, DentalHouseCopy> = {
  ka: {
    header: {
      tagline: 'სტომატოლოგია თბილისში',
      hours: 'ორშ–შაბ, 10:00–20:00',
      bookCta: 'დაჯავშნე',
      language: 'ენა',
    },
    banner:
      'დემო-გვერდი · ასე გამოიყურება კლინიკის საიტი AI-კონსიერჟით. გახსენით ჩატი ქვედა მარჯვენა კუთხის ღილაკით. უთხარით კონსიერჟს „მინდა ადამიანთან“ — ის ჩაგწერთ ვიზიტზე ან გადაგიყვანს მენეჯერთან.',
    hero: {
      city: 'თბილისი',
      title: 'სტომატოლოგია',
      titleAccent: 'შიშისა და რიგების გარეშე',
      lead: 'ვმკურნალობთ ფრთხილად და გიხსნით ყველა ნაბიჯს. ჩაეწერეთ ონლაინ ერთ წუთში — კონსიერჟი უპასუხებს კითხვებს ფასებზე და შეარჩევს მოსახერხებელ დროს, თუნდაც კლინიკა უკვე დახურული იყოს.',
      checklist: ['კონსულტაცია — უფასო', 'იმპლანტებზე 5-წლიანი გარანტია', 'ვმუშაობთ ორშ–შაბ'],
    },
    faq: {
      title: 'რას ხშირად კითხულობენ',
      items: [
        {
          question: 'შეიძლება დღეს საღამოს ჩაწერა?',
          answer: 'დიახ, გვაქვს თავისუფალი დრო 20:00-მდე. გეტყვით თავისუფალ დროს და ჩაგწერთ.',
        },
        {
          question: 'რა ღირს პროფესიონალური გაწმენდა?',
          answer: 'პროფესიონალური გაწმენდა — 100 ლარიდან, გრძელდება 45 წუთი.',
        },
      ],
      askCta: 'კონსიერჟს ჰკითხე',
      note: 'პასუხობს 24/7 · ლოდინის გარეშე',
    },
    services: {
      eyebrow: 'მომსახურება',
      title: 'გამჭვირვალე ფასები',
      note: 'ზუსტ ღირებულებას ვასახელებთ გასინჯვის შემდეგ და ვაფიქსირებთ ხარჯთაღრიცხვაში მკურნალობის დაწყებამდე.',
      items: [
        {
          name: 'კონსულტაცია',
          price: 'უფასო',
          duration: '20 წუთი',
          description: 'გასინჯვა, მკურნალობის გეგმა და ხარჯთაღრიცხვა სამუშაოს დაწყებამდე.',
        },
        {
          name: 'პროფესიონალური გაწმენდა',
          price: '100 ლარიდან',
          duration: '45 წუთი',
          description: 'ულტრაბგერა და პოლირება: ვაშორებთ ნადებსა და კამს.',
        },
        {
          name: 'კარიესის მკურნალობა',
          price: '150 ლარიდან',
          duration: '60 წუთი',
          description: 'შუქურკომპოზიტური პლომბა, ემალის ფერის შერჩევით.',
        },
        {
          name: 'იმპლანტაცია',
          price: '800 ლარიდან',
          duration: '2 ვიზიტი',
          description: 'იმპლანტი დაყენებით, 5 წლიანი გარანტია.',
        },
        {
          name: 'Zoom-გაუფერულება',
          price: '300 ლარიდან',
          duration: '60 წუთი',
          description: 'კაბინეტური გაუფერულება, შედეგი ერთი ვიზიტის შემდეგ.',
        },
      ],
    },
    features: [
      {
        title: 'გარანტია 5 წელი',
        text: 'იმპლანტებსა და გვირგვინებზე — წერილობითი გარანტია, არა ზეპირი დაპირება.',
      },
      {
        title: 'ლოდინის გარეშე',
        text: 'მიღება ჩაწერით: მოდიხართ თქვენს დროზე და არ ზიხართ რიგში.',
      },
      {
        title: 'პასუხი 24/7',
        text: 'საიტის კონსიერჟი გეტყვით ფასებს და ჩაგწერთ ვიზიტზე ნებისმიერ დროს.',
      },
    ],
    footer: {
      note: 'დემო-მაკეტი AI-კონსიერჟის საჩვენებლად',
    },
  },

  en: {
    header: {
      tagline: 'Dental clinic in Tbilisi',
      hours: 'Mon–Sat, 10:00–20:00',
      bookCta: 'Book visit',
      language: 'Language',
    },
    banner:
      'Demo page · this is how the clinic site looks with an AI concierge. Open the chat with the button in the bottom-right corner. Tell the concierge “I want a human” — it will book a visit or hand you over to a manager.',
    hero: {
      city: 'Tbilisi',
      title: 'Dentistry',
      titleAccent: 'without fear or queues',
      lead: 'We treat carefully and explain every step. Book online in a minute — the concierge will answer your questions about prices and pick a convenient time, even if the clinic is already closed.',
      checklist: ['Consultation is free', '5-year implant warranty', 'Open Mon–Sat'],
    },
    faq: {
      title: 'What patients ask',
      items: [
        {
          question: 'Can I book an appointment this evening?',
          answer: 'Yes, we have openings until 20:00. I will suggest a free time and book you in.',
        },
        {
          question: 'How much is a professional cleaning?',
          answer: 'Professional cleaning starts at 100 GEL and takes 45 minutes.',
        },
      ],
      askCta: 'Ask concierge',
      note: 'Answers 24/7 · no waiting on hold',
    },
    services: {
      eyebrow: 'Services',
      title: 'Transparent pricing',
      note: 'We name the exact price after the examination and fix it in the estimate before treatment starts.',
      items: [
        {
          name: 'Consultation',
          price: 'Free',
          duration: '20 minutes',
          description: 'Examination, treatment plan and estimate before any work starts.',
        },
        {
          name: 'Professional cleaning',
          price: 'from 100 GEL',
          duration: '45 minutes',
          description: 'Ultrasound and polishing: we remove plaque and tartar.',
        },
        {
          name: 'Caries treatment',
          price: 'from 150 GEL',
          duration: '60 minutes',
          description: 'Light-cured composite filling, matched to your enamel shade.',
        },
        {
          name: 'Implantation',
          price: 'from 800 GEL',
          duration: '2 visits',
          description: 'Implant and placement, 5-year warranty.',
        },
        {
          name: 'Zoom whitening',
          price: 'from 300 GEL',
          duration: '60 minutes',
          description: 'In-office whitening, results in a single visit.',
        },
      ],
    },
    features: [
      {
        title: '5-year warranty',
        text: 'Implants and crowns come with a written warranty, not a verbal promise.',
      },
      {
        title: 'No waiting',
        text: 'Appointments run on schedule: come at your time instead of sitting in a queue.',
      },
      {
        title: 'Answers 24/7',
        text: 'The site concierge gives prices and books a visit at any hour.',
      },
    ],
    footer: {
      note: 'Demo mockup for showcasing the AI concierge',
    },
  },

  ru: {
    header: {
      tagline: 'Стоматология в Тбилиси',
      hours: 'Пн–Сб, 10:00–20:00',
      bookCta: 'Записаться',
      language: 'Язык',
    },
    banner:
      'Демо-страница · так сайт клиники выглядит с AI-консьержем. Откройте чат кнопкой в правом нижнем углу. Скажите консьержу «Хочу к человеку» — он запишет на приём или переведёт на живого менеджера.',
    hero: {
      city: 'Тбилиси',
      title: 'Стоматология',
      titleAccent: 'без страха и очередей',
      lead: 'Лечим бережно и объясняем каждый шаг. Запишитесь онлайн за минуту — консьерж ответит на вопросы о ценах и подберёт удобное время, даже если клиника уже закрыта.',
      checklist: ['Консультация — бесплатно', 'Гарантия на импланты 5 лет', 'Работаем Пн–Сб'],
    },
    faq: {
      title: 'Что часто спрашивают',
      items: [
        {
          question: 'Можно ли записаться сегодня вечером?',
          answer: 'Да, есть окна до 20:00. Подскажу свободное время и запишу вас.',
        },
        {
          question: 'Сколько стоит чистка?',
          answer: 'Профессиональная чистка — от 100 GEL, занимает 45 минут.',
        },
      ],
      askCta: 'Спросить консьержа',
      note: 'Отвечает 24/7 · без ожидания на линии',
    },
    services: {
      eyebrow: 'Услуги',
      title: 'Прозрачные цены',
      note: 'Точную стоимость называем после осмотра — и фиксируем в смете до начала лечения.',
      items: [
        {
          name: 'Консультация',
          price: 'Бесплатно',
          duration: '20 минут',
          description: 'Осмотр, план лечения и смета до начала работ.',
        },
        {
          name: 'Профессиональная чистка',
          price: 'от 100 GEL',
          duration: '45 минут',
          description: 'Ультразвук и полировка: снимаем налёт и камень.',
        },
        {
          name: 'Лечение кариеса',
          price: 'от 150 GEL',
          duration: '60 минут',
          description: 'Пломба из светового композита, подбор по цвету эмали.',
        },
        {
          name: 'Имплантация',
          price: 'от 800 GEL',
          duration: '2 визита',
          description: 'Имплант с установкой, гарантия 5 лет.',
        },
        {
          name: 'Отбеливание Zoom',
          price: 'от 300 GEL',
          duration: '60 минут',
          description: 'Кабинетное отбеливание, результат за один визит.',
        },
      ],
    },
    features: [
      {
        title: 'Гарантия 5 лет',
        text: 'На импланты и коронки — письменная гарантия, а не обещание на словах.',
      },
      {
        title: 'Без ожидания',
        text: 'Приём по записи: приходите к своему времени, а не сидите в очереди.',
      },
      {
        title: 'Ответы 24/7',
        text: 'Консьерж на сайте подскажет цены и запишет на приём в любое время.',
      },
    ],
    footer: {
      note: 'Демо-макет для показа AI-консьержа',
    },
  },
}
