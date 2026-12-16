export const tracks = {
  coding: 'Coding',
  ml: 'Machine Learning',
  design: 'System Design',
  behavior: 'Behavioral',
  language: 'Языковой экзамен',
}
export type Track = keyof typeof tracks
// Versioned IDs. A recorded question is always read from the transcript, not regenerated.
type Round = { label: string; questions: string[]; hint: string; criterion: string }
const round = (
  label: string,
  question: string,
  hint: string,
  criterion: string,
  ...other: string[]
): Round => ({ label, questions: [question, ...other], hint, criterion })
export type Scenario = {
  track: Track
  name: string
  language: string
  minutes: number
  context: string
  facts: string
  rounds: Round[]
  links?: [string, string][]
}
const codingEnd = round(
  'Проверка',
  'Проведи решение по двум крайним случаям. Какова сложность по времени и дополнительной памяти?',
  'Попробуй пустой ввод, одинаковые элементы и пример на границе ограничения.',
  'Проверь инвариант на каждом шаге и отдели память ответа от рабочей памяти.',
  'Найди минимальный контрпример для неверной реализации. Объясни время и дополнительную память своей версии.',
)
const designEnd = round(
  'Отказы',
  'Один регион недоступен 20 минут. Что увидит пользователь и как проверить восстановление?',
  'Раздели доступность чтения и записи.',
  'Укажи поведение при деградации, допустимые потери, метрику и проверку восстановления.',
  'Клиент повторяет запрос после тайм-аута. Какие гарантии сохраняются при отказе хранилища и как их проверить?',
)
const mlEnd = round(
  'После запуска',
  'Качество в продакшене упало через месяц. Как это обнаружить и что делать?',
  'Подумай, какие сигналы доступны раньше истинных меток.',
  'Нужны базовый уровень, измеримый порог, задержка обратной связи, безопасное действие.',
  'Офлайн-метрика выросла, а бизнес-показатель упал. Как локализовать причину и принять решение об откате?',
)
export const cases: Record<string, Scenario> = {
  pair1: {
    track: 'coding',
    name: 'Два индекса',
    language: 'RU',
    minutes: 30,
    context:
      'Дан неотсортированный массив целых чисел и цель. Верни два разных индекса, сумма значений на которых равна цели.',
    facts:
      'От 0 до 100 000 чисел, возможны повторы и отрицательные значения. Индексы с нуля, порядок любой. Если пары нет, верни пустой список.',
    rounds: [
      round(
        'Уточнения',
        'Что нужно уточнить до написания кода? Приведи пример ввода и ожидаемый результат.',
        'Одинаковые значения не обязательно обозначают один индекс.',
        'Различай повтор значения и повтор позиции; оговори отсутствие решения.',
      ),
      round(
        'Код',
        'Напиши решение на удобном языке. Объясни, почему один индекс не используется дважды.',
        'Какие данные о ранее просмотренных числах стоит сохранить?',
        'Можно искать дополнение среди уже просмотренных значений, а текущее добавлять после проверки.',
        'Реализуй предложенную идею. Как она работает на [3, 3] при цели 6?',
      ),
      codingEnd,
    ],
    links: [
      ['LeetCode · Two Sum', 'https://leetcode.com/problems/two-sum/'],
      ['NeetCode · Two Sum', 'https://neetcode.io/problems/two-integer-sum/question'],
    ],
  },
  intervals1: {
    track: 'coding',
    name: 'Календарь встреч',
    language: 'RU',
    minutes: 35,
    context:
      'Сервис хранит интервалы занятости. Верни минимальный список интервалов, покрывающий те же моменты времени.',
    facts:
      'Вход не отсортирован. Интервалы замкнуты, касание в одной точке считается пересечением. Вход менять нельзя. До 100 000 пар.',
    rounds: [
      round(
        'Контракт',
        'Какие вопросы задашь о границах и порядке? Предложи два теста.',
        'Рассмотри [1,2] и [2,3].',
        'Проверь касание, вложение и пустой список.',
      ),
      round(
        'Код',
        'Напиши реализацию и обоснуй корректность.',
        'Можно ли упорядочить интервалы, чтобы не возвращаться назад?',
        'При сортировке по началу правая граница последнего интервала не должна уменьшаться.',
        'Покажи код и объясни на примере вложенных интервалов, что сохраняется после каждого шага.',
      ),
      codingEnd,
    ],
    links: [['LeetCode · Merge Intervals', 'https://leetcode.com/problems/merge-intervals/']],
  },
  churn1: {
    track: 'ml',
    name: 'Отток клиентов',
    language: 'RU',
    minutes: 35,
    context:
      'Раз в неделю сервис предлагает скидку клиентам с риском ухода в следующие 30 дней. Связаться можно только с 5% базы.',
    facts:
      'Прогноз по понедельникам. История событий — 18 месяцев. Метка известна только через 30 дней. Клиенты встречаются повторно.',
    rounds: [
      round(
        'Цель',
        'Что предсказываем, с чем сравниваем и чем измеряем пользу?',
        'Отдели вероятность ухода от эффекта скидки.',
        'Определи объект, горизонт, наивную стратегию и метрику с учётом бюджета.',
      ),
      round(
        'Валидация',
        'Спроектируй валидацию и назови два возможных источника утечки.',
        'Что было известно в момент принятия решения?',
        'Разделяй данные по времени, учитывай созревание метки и доступность признаков.',
        'Как оценишь пользу именно скидки, а не только точность прогноза? Что исключишь из обучения?',
      ),
      mlEnd,
    ],
  },
  demand1: {
    track: 'ml',
    name: 'Прогноз спроса',
    language: 'RU',
    minutes: 35,
    context: 'Сеть велопроката хочет заранее расставлять велосипеды на станциях на следующий день.',
    facts:
      'Доступны почасовые поездки за два года. Фактическая погода следующего дня заранее неизвестна. Дефицит дороже избытка.',
    rounds: [
      round(
        'Базовый прогноз',
        'Предложи наивный прогноз и функцию потерь. Как проверишь результат?',
        'Сравни одинаковые часы разных недель.',
        'Отрази асимметрию стоимости и сравни с сезонным ориентиром.',
      ),
      round(
        'Данные',
        'Как построить признаки и разбиение для честной оценки завтрашнего прогноза?',
        'Проследи момент доступности каждого поля.',
        'Не включай части прогнозируемого итога, фактическое будущее и статистики, вычисленные по тесту.',
        'На станции закончились велосипеды. Что отражают нулевые поездки и как это влияет на проверку?',
      ),
      mlEnd,
    ],
    links: [['UCI · Bike Sharing', 'https://archive.ics.uci.edu/dataset/275/bike+sharing+dataset']],
  },
  short1: {
    track: 'design',
    name: 'Короткие ссылки',
    language: 'RU',
    minutes: 45,
    context: 'Спроектируй сервис коротких ссылок с возможностью удаления и истечением срока действия.',
    facts:
      '10 млн новых ссылок и 1 млрд переходов в день. Пик в 10 раз выше среднего. Целевой p99 чтения — 100 мс. Срок жизни до года.',
    rounds: [
      round(
        'Требования',
        'Какие требования уточнишь? Оцени нагрузку и размер данных.',
        'Начни с запросов в секунду и размера записи.',
        'Покажи единицы измерения, пики, срок хранения и допущения.',
      ),
      round(
        'Архитектура',
        'Опиши API, модель данных и путь записи и чтения. Что произойдёт при коллизии?',
        'Раздели создание кода и обработку перехода.',
        'Назови гарантию уникальности, узкое место чтения и задержку отзыва ссылки.',
        'Переходы по одной ссылке составили половину трафика. Опиши путь чтения и удаления этой ссылки.',
      ),
      designEnd,
    ],
  },
  notices1: {
    track: 'design',
    name: 'Уведомления',
    language: 'RU',
    minutes: 45,
    context: 'Сервис отправляет пользователям напоминания. Время и канал можно менять вплоть до отправки.',
    facts:
      '30 млн напоминаний в день, у пользователей разные часовые пояса. Провайдер иногда отвечает через минуту и может повторять события.',
    rounds: [
      round(
        'Гарантии',
        'Уточни требования к срокам доставки, дублям и отмене. Оцени нагрузку.',
        'Сформулируй, какой исход опаснее: пропуск или дубль.',
        'Различай постановку, отправку и подтверждение доставки.',
      ),
      round(
        'Архитектура',
        'Опиши API и жизненный цикл напоминания. Как обработаешь изменение времени?',
        'Подумай о конкуренции между отправкой и отменой.',
        'Сопоставь версию задачи с актуальным состоянием перед отправкой.',
        'Напоминание перенесли, когда оно уже ожидало отправки. Как обработать гонку и не потерять историю?',
      ),
      designEnd,
    ],
  },
  behavior1: {
    track: 'behavior',
    name: 'Несогласие в команде',
    language: 'RU',
    minutes: 20,
    context: 'Расскажи о реальном техническом разногласии. Не называй людей и компании.',
    facts: 'Можно взять учебный проект. Не раскрывай рабочие данные. Нужен один конкретный эпизод.',
    rounds: [
      round(
        'Ситуация',
        'Какие были варианты, ставки и твоя роль?',
        'Назови ограничение и цель каждой стороны.',
        'Отдели контекст от собственных действий.',
      ),
      round(
        'Действия',
        'Что сделал именно ты и какую альтернативу рассматривал?',
        'Приведи пример аргумента другой стороны.',
        'Опиши решение, критерий и компромисс.',
        'Что из сказанного коллегой изменило твоё мнение? Что ты сделал после этого?',
      ),
      round(
        'Результат',
        'Как ты понял, что решение сработало? Что изменишь сейчас?',
        'Не придумывай метрику, если её не измеряли.',
        'Назови проверяемый результат или честно опиши неопределённость.',
      ),
    ],
  },
  impact1: {
    track: 'behavior',
    name: 'Owning a mistake',
    language: 'EN',
    minutes: 20,
    context: 'Tell me about a time you made a mistake that affected your team. Use anonymised details.',
    facts: 'A personal project is fine. Please avoid names and confidential information.',
    rounds: [
      round(
        'Situation',
        'What was at stake and what was your responsibility?',
        'Set the scene in two sentences.',
        'Give a specific example and clarify your role.',
      ),
      round(
        'Actions',
        'What did you do when you first noticed the issue?',
        'Separate what you did from what the team did.',
        'Describe how you communicated and limited the impact.',
        'What alternatives did you consider before taking action?',
      ),
      round(
        'Outcome',
        'What changed afterwards, and how do you know?',
        'Name something observable.',
        'Distinguish measured impact from your impression.',
      ),
    ],
  },
  polish1: {
    track: 'language',
    name: 'Zmiana terminu',
    language: 'PL',
    minutes: 15,
    context: 'Masz wizytę u lekarza w piątek, ale musisz zmienić termin. Ja pracuję w recepcji.',
    facts: 'Recepcja jest czynna od 8 do 18. Chcesz przyjść po pracy, najlepiej w środę.',
    rounds: [
      round(
        'Prośba',
        'Dzień dobry, w czym mogę pomóc?',
        'Zacznij od „Chciałbym…” lub „Chciałabym…”.',
        'Poproś uprzejmie o zmianę i podaj obecny termin.',
      ),
      round(
        'Negocjacje',
        'W środę mamy wolne tylko o ósmej rano. Czy pasuje?',
        'Zaproponuj inny dzień i porę.',
        'Odpowiedz na propozycję i wyjaśnij ograniczenie.',
        'W najbliższym tygodniu nie ma już wolnych terminów po południu. Co proponuje Pan lub Pani?',
      ),
      round(
        'Podsumowanie',
        'Mogę zaproponować następny czwartek o 17.30. Proszę potwierdzić termin i zapytać o dokumenty.',
        'Powtórz dzień i godzinę.',
        'Sprawdź liczebniki, przypadki, pisownię i formę grzecznościową.',
      ),
    ],
  },
  english1: {
    track: 'language',
    name: 'A missed connection',
    language: 'EN',
    minutes: 15,
    context: 'Your train was delayed and you missed your connection. I work at the ticket office.',
    facts:
      'You need to arrive before 6 pm. Your ticket is for a specific train. You have a meeting that evening.',
    rounds: [
      round(
        'Explain',
        'Hello, how can I help you today?',
        'Explain what happened, then make a request.',
        'Connect the delay to its consequence and ask for help.',
      ),
      round(
        'Respond',
        'The next direct train arrives at 7 pm. Would that work?',
        'Mention your deadline and ask for alternatives.',
        'Respond to the offer, justify your decision and ask a relevant question.',
        'There is a faster route with two changes. What would you like to know?',
      ),
      round(
        'Confirm',
        'I can rebook you on a train arriving at 5:45 pm. Please confirm and ask about any extra fees.',
        'Check both the time and the cost.',
        'Use a polite question form and confirm the proposed arrangement.',
      ),
    ],
  },
}
