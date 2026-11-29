import bcrypt from 'bcryptjs';
import { sql, eq } from 'drizzle-orm';
import { db } from './client';
import {
  users,
  transactions,
  tasks,
  challenges,
  challengeTasks,
  challengeParticipations,
  wheelPrizes,
  wheelSpins,
  surveys,
  surveyOptions,
  surveyVotes,
  auctions,
  auctionBids,
  products,
  quests,
  questCompletions,
  badges,
  userBadges,
  pomodoroSessions,
  settings,
} from './schema';

const IRIS = '#8b7cf8';
const LILAC = '#c4b5fd';
const AMBER = '#f0b23e';
const DEEP = '#6d5ae0';

function iso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function daysAgo(n: number): string {
  return iso(new Date(Date.now() - n * 86400000));
}

function daysAhead(n: number): string {
  return iso(new Date(Date.now() + n * 86400000));
}

/**
 * Seeds demo data only when the database is empty (first run).
 */
export async function seedIfEmpty(): Promise<void> {
  const res = await db.execute(sql`SELECT count(*)::int AS c FROM users`);
  const count = Number((res.rows?.[0] as { c: number } | undefined)?.c ?? 0);
  if (count > 0) return;

  console.log('[seed] empty database detected — inserting demo data...');

  const demoHash = bcrypt.hashSync('demo123', 10);
  const adminHash = bcrypt.hashSync('admin123', 10);

  /* ---------------------------- users ---------------------------- */
  const insertedUsers = await db
    .insert(users)
    .values([
      {
        email: 'admin@dotify.local',
        passwordHash: adminHash,
        firstName: 'Алиса',
        lastName: 'Админова',
        role: 'admin',
        position: 'Администратор системы',
        department: 'HR',
        telegram: '@alisa_admin',
        bio: 'Слежу за тем, чтобы геймификация приносила пользу и удовольствие.',
        phone: '+7 900 000-00-01',
        birthDate: '1995-04-12',
        hireDate: '2021-02-01',
        balance: 9999,
        totalEarned: 20000,
      },
      {
        email: 'demo@dotify.local',
        passwordHash: demoHash,
        firstName: 'Дём',
        lastName: 'Демидов',
        role: 'employee',
        position: 'Fullstack-разработчик',
        department: 'Разработка',
        telegram: '@demo_employee',
        bio: 'Люблю чистый код, кофе и спонтанные челленджи.',
        phone: '+7 900 000-00-02',
        birthDate: '1998-02-03',
        hireDate: '2023-10-01',
        balance: 2756,
        totalEarned: 9240,
      },
      {
        email: 'alexey@dotify.local',
        passwordHash: demoHash,
        firstName: 'Алексей',
        lastName: 'Максимов',
        role: 'employee',
        position: 'Frontend-разработчик',
        department: 'Разработка',
        hireDate: '2022-05-16',
        balance: 2238,
        totalEarned: 8410,
        bio: 'Пиксель-перфект и анимации — моя стихия.',
      },
      {
        email: 'maria@dotify.local',
        passwordHash: demoHash,
        firstName: 'Мария',
        lastName: 'Соколова',
        role: 'employee',
        position: 'HR-менеджер',
        department: 'HR',
        hireDate: '2020-11-02',
        balance: 3104,
        totalEarned: 11200,
        bio: 'Помогаю людям находить работу мечты (у нас).',
      },
      {
        email: 'olga@dotify.local',
        passwordHash: demoHash,
        firstName: 'Ольга',
        lastName: 'Романова',
        role: 'employee',
        position: 'Product-дизайнер',
        department: 'Дизайн',
        hireDate: '2023-03-20',
        balance: 1892,
        totalEarned: 6730,
      },
      {
        email: 'sergey@dotify.local',
        passwordHash: demoHash,
        firstName: 'Сергей',
        lastName: 'Кузнецов',
        role: 'employee',
        position: 'Менеджер проектов',
        department: 'Продукт',
        hireDate: '2021-08-09',
        balance: 1420,
        totalEarned: 5210,
      },
      {
        email: 'anna@dotify.local',
        passwordHash: demoHash,
        firstName: 'Анна',
        lastName: 'Лебедева',
        role: 'employee',
        position: 'QA-инженер',
        department: 'Разработка',
        hireDate: '2024-01-15',
        balance: 985,
        totalEarned: 3110,
      },
      {
        email: 'pavel@dotify.local',
        passwordHash: demoHash,
        firstName: 'Павел',
        lastName: 'Морозов',
        role: 'employee',
        position: 'DevOps-инженер',
        department: 'Инфраструктура',
        hireDate: '2022-09-05',
        balance: 1740,
        totalEarned: 6480,
      },
    ])
    .returning();

  const [admin, demo, alexey, maria, olga, sergey, anna, pavel] = insertedUsers;

  /* ------------------------ transactions ------------------------- */
  await db.insert(transactions).values([
    { userId: demo.id, amount: 500, type: 'quest', description: 'Квест «Welcome к нам!»: изучение корпоративного портала', createdAt: new Date(Date.now() - 6 * 86400000) },
    { userId: demo.id, amount: 320, type: 'task_reward', description: 'Задача «Цирковые детали» — принятая работа', createdAt: new Date(Date.now() - 5 * 86400000) },
    { userId: demo.id, amount: 120, type: 'wheel', description: 'Колесо фортуны: x2', createdAt: new Date(Date.now() - 4 * 86400000) },
    { userId: demo.id, amount: 300, type: 'challenge', description: 'Челлендж «Кто в цирке главнее» — 2 место', createdAt: new Date(Date.now() - 3 * 86400000) },
    { userId: demo.id, amount: -250, type: 'purchase', description: 'Панама (Размер: M)', createdAt: new Date(Date.now() - 2 * 86400000) },
    { userId: demo.id, amount: 25, type: 'cashback', description: 'Кэшбек за заказ #1', createdAt: new Date(Date.now() - 2 * 86400000 + 3600000) },
    { userId: demo.id, amount: 150, type: 'survey', description: 'Опрос: голосование за тимбилдинг', createdAt: new Date(Date.now() - 1 * 86400000) },
    { userId: demo.id, amount: 100, type: 'task_reward', description: 'Задача «Пятничный опрос»', createdAt: new Date(Date.now() - 86400000 / 2) },
  ]);

  /* ---------------------------- tasks ---------------------------- */
  await db.insert(tasks).values([
    {
      title: 'Цирковые детали',
      description: 'Твоя миссия — разузнать структуру партнёрской комиссии. Оформи цифры в наглядную таблицу и передай Тимуру.',
      reward: 250,
      category: 'Аналитика',
      difficulty: 'medium',
      scope: 'public',
      status: 'open',
      deadline: daysAhead(5),
      createdById: admin.id,
    },
    {
      title: 'Детальные тайм-менеджмент',
      description: 'Проверь коммуникацию своей работы в таблице референсов. Основные выводы опубликуй в общем чате.',
      reward: 180,
      category: 'Организация',
      difficulty: 'easy',
      scope: 'public',
      status: 'open',
      deadline: daysAhead(3),
      createdById: admin.id,
    },
    {
      title: 'Заправить кнопки',
      description: 'Парная работа с Олей из отдела дизейна: перевести разметку писем в актуальный бренд-стиль.',
      reward: 150,
      category: 'Дизайн',
      difficulty: 'easy',
      scope: 'public',
      status: 'open',
      deadline: daysAhead(4),
      createdById: admin.id,
    },
    {
      title: 'Здоровый заряд',
      description: 'Придумай и проведи пятиминутную разминку для команды на планёрке. Фотоотчёт обязателен!',
      reward: 100,
      category: 'Комьюнити',
      difficulty: 'easy',
      scope: 'public',
      status: 'open',
      deadline: daysAhead(7),
      createdById: admin.id,
    },
    {
      title: 'Кофе-брейк с пользой',
      description: 'Запиши короткий лайфхак по продуктивности и поделись им в канале #inspiration.',
      reward: 80,
      category: 'Комьюнити',
      difficulty: 'easy',
      scope: 'public',
      status: 'open',
      deadline: daysAhead(10),
      createdById: admin.id,
    },
    {
      title: 'Перекрестить обзор',
      description: 'Проведи ревью свежей фичи в тестовом окружении и оформи список найденных проблем.',
      reward: 200,
      category: 'Разработка',
      difficulty: 'hard',
      scope: 'public',
      status: 'open',
      deadline: daysAhead(6),
      createdById: admin.id,
    },
    {
      title: 'Собрать обратную связь по онбордингу',
      description: 'Личная задача: собери комментарии 3-х новых сотрудников об адаптационном квесте.',
      reward: 220,
      category: 'HR',
      difficulty: 'medium',
      scope: 'personal',
      assignedToId: demo.id,
      status: 'open',
      deadline: daysAhead(4),
      createdById: admin.id,
    },
    {
      title: 'Обновить регламент маркировки',
      description: 'Личная задача: актуализируй документ и приложи changelog.',
      reward: 260,
      category: 'Документация',
      difficulty: 'medium',
      scope: 'personal',
      assignedToId: demo.id,
      claimedById: demo.id,
      status: 'in_progress',
      deadline: daysAhead(8),
      createdById: admin.id,
    },
  ]);

  /* -------------------------- challenges ------------------------- */
  const [activeChallenge] = await db
    .insert(challenges)
    .values({
      title: 'Соревнование между отделами',
      description:
        'Какой отдел выполнит больше всего заданий и выиграет? Результаты обновляются в реальном времени — следи за прогрессом команды.',
      status: 'active',
      startDate: daysAgo(7),
      endDate: daysAhead(9),
      prizeDescription:
        'Главный приз: 500 коинов каждому участнику победившей команды + обед за счёт компании. Второе место: 250 коинов. Третье: 100 коинов.',
      createdAt: new Date(Date.now() - 7 * 86400000),
    })
    .returning();

  await db.insert(challengeTasks).values([
    { challengeId: activeChallenge.id, title: 'Провести инспекцию кода', reward: 120 },
    { challengeId: activeChallenge.id, title: 'Сделать демо для клиента', reward: 150 },
    { challengeId: activeChallenge.id, title: 'Оформить недавний отчёт', reward: 100 },
    { challengeId: activeChallenge.id, title: 'Придумать идею для блога', reward: 90 },
  ]);

  await db.insert(challengeParticipations).values([
    { challengeId: activeChallenge.id, userId: demo.id, progress: 1 },
    { challengeId: activeChallenge.id, userId: alexey.id, progress: 2 },
    { challengeId: activeChallenge.id, userId: maria.id, progress: 3 },
    { challengeId: activeChallenge.id, userId: olga.id, progress: 1 },
    { challengeId: activeChallenge.id, userId: sergey.id, progress: 0 },
    { challengeId: activeChallenge.id, userId: anna.id, progress: 2 },
    { challengeId: activeChallenge.id, userId: pavel.id, progress: 1 },
  ]);

  await db.insert(challenges).values([
    {
      title: 'Марафон комплиментов',
      description: 'Неделя добрых слов: говори коллегам искренние комплименты и фиксируй их в общем чате.',
      status: 'finished',
      startDate: daysAgo(30),
      endDate: daysAgo(23),
      prizeDescription: 'Самый щедрый получил статус «Голос команды» и 300 коинов.',
      createdAt: new Date(Date.now() - 30 * 86400000),
    },
    {
      title: 'Квиз «Как хорошо вы знаете компанию?»',
      description: 'Завершённый квиз по истории и ценностям компании. Участие приняли 24 сотрудника.',
      status: 'finished',
      startDate: daysAgo(60),
      endDate: daysAgo(53),
      prizeDescription: 'Победители: 1 место — 500 коинов, 2 место — 300, 3 место — 150.',
      createdAt: new Date(Date.now() - 60 * 86400000),
    },
  ]);

  /* -------------------------- wheel ------------------------------ */
  const prizes = await db
    .insert(wheelPrizes)
    .values([
      { label: 'x0', amount: 0, color: '#2e2e33', weight: 30, sortOrder: 0 },
      { label: 'x1', amount: 50, color: '#8b7cf8', weight: 25, sortOrder: 1 },
      { label: 'x2', amount: 100, color: '#c4b5fd', weight: 18, sortOrder: 2 },
      { label: 'x5', amount: 250, color: '#e879f9', weight: 10, sortOrder: 3 },
      { label: 'x10', amount: 500, color: '#f0b23e', weight: 5, sortOrder: 4 },
      { label: '150 коинов', amount: 150, color: '#4ade80', weight: 7, sortOrder: 5 },
      { label: '300 коинов', amount: 300, color: '#fb923c', weight: 4, sortOrder: 6 },
      { label: '1000 коинов', amount: 1000, color: '#6d5ae0', weight: 1, sortOrder: 7 },
    ])
    .returning();

  await db.insert(wheelSpins).values([
    { userId: demo.id, prizeId: prizes[1].id, prizeLabel: 'x1', amount: 50, createdAt: new Date(Date.now() - 4 * 86400000) },
    { userId: demo.id, prizeId: prizes[2].id, prizeLabel: 'x2', amount: 100, createdAt: new Date(Date.now() - 2 * 86400000) },
    { userId: demo.id, prizeId: prizes[0].id, prizeLabel: 'x0', amount: 0, createdAt: new Date(Date.now() - 86400000) },
  ]);

  /* -------------------------- surveys ---------------------------- */
  const [s1] = await db
    .insert(surveys)
    .values({
      title: 'Какой тимбилдинг проводим летом?',
      question: 'Выбери формат, который тебе ближе всего. Победивший вариант организуем в первую пятницу лета.',
      isActive: true,
      createdAt: new Date(Date.now() - 3 * 86400000),
    })
    .returning();

  const s1Options = await db
    .insert(surveyOptions)
    .values([
      { surveyId: s1.id, text: 'Поход в горы на выходные', sortOrder: 0 },
      { surveyId: s1.id, text: 'Кибертурнир в офисе', sortOrder: 1 },
      { surveyId: s1.id, text: 'Пикник у озера', sortOrder: 2 },
      { surveyId: s1.id, text: 'Квест-комната', sortOrder: 3 },
    ])
    .returning();

  await db.insert(surveyVotes).values([
    { surveyId: s1.id, optionId: s1Options[0].id, userId: alexey.id },
    { surveyId: s1.id, optionId: s1Options[0].id, userId: maria.id },
    { surveyId: s1.id, optionId: s1Options[1].id, userId: olga.id },
    { surveyId: s1.id, optionId: s1Options[1].id, userId: sergey.id },
    { surveyId: s1.id, optionId: s1Options[1].id, userId: anna.id },
    { surveyId: s1.id, optionId: s1Options[2].id, userId: pavel.id },
  ]);

  const [s2] = await db
    .insert(surveys)
    .values({
      title: 'Оцените новый дизайн портала',
      question: 'Понравился ли вам обновлённый интерфейс игровой комнаты?',
      isActive: true,
      createdAt: new Date(Date.now() - 86400000),
    })
    .returning();
  const s2Options = await db
    .insert(surveyOptions)
    .values([
      { surveyId: s2.id, text: 'Да, стало удобнее', sortOrder: 0 },
      { surveyId: s2.id, text: 'Пока привыкаю', sortOrder: 1 },
      { surveyId: s2.id, text: 'Хотелось бы вернуть старый', sortOrder: 2 },
    ])
    .returning();
  await db.insert(surveyVotes).values([
    { surveyId: s2.id, optionId: s2Options[0].id, userId: alexey.id },
    { surveyId: s2.id, optionId: s2Options[0].id, userId: pavel.id },
    { surveyId: s2.id, optionId: s2Options[1].id, userId: anna.id },
  ]);

  /* -------------------------- auctions --------------------------- */
  const [a1] = await db
    .insert(auctions)
    .values({
      title: 'Наушники с шумоподавлением',
      description: 'Проводные клфи — идеальны для deep work. Классический чёрный цвет.',
      imageUrl: '/img/auction/headphones.png',
      startPrice: 300,
      currentPrice: 520,
      highestBidderId: alexey.id,
      status: 'active',
      endsAt: daysAhead(3),
      createdAt: new Date(Date.now() - 2 * 86400000),
    })
    .returning();
  const [a2] = await db
    .insert(auctions)
    .values({
      title: 'Премиум-планер',
      description: 'Кожаная обложка, недатированные страницы. Отличный старт для новой привычки ведения дневника.',
      imageUrl: '/img/auction/planner.png',
      startPrice: 150,
      currentPrice: 260,
      highestBidderId: olga.id,
      status: 'active',
      endsAt: daysAhead(5),
      createdAt: new Date(Date.now() - 86400000),
    })
    .returning();
  const [a3] = await db
    .insert(auctions)
    .values({
      title: 'Парк-мэп с Кофе',
      description: 'Сертификат в кофейню у офиса — 10 чашек любого напитка на выбор.',
      imageUrl: '/img/auction/coffee.png',
      startPrice: 200,
      currentPrice: 410,
      highestBidderId: maria.id,
      status: 'active',
      endsAt: daysAhead(1),
      createdAt: new Date(Date.now() - 3 * 86400000),
    })
    .returning();

  await db.insert(auctionBids).values([
    { auctionId: a1.id, userId: demo.id, amount: 380, createdAt: new Date(Date.now() - 86400000) },
    { auctionId: a1.id, userId: alexey.id, amount: 520, createdAt: new Date(Date.now() - 43200000) },
    { auctionId: a2.id, userId: olga.id, amount: 260, createdAt: new Date(Date.now() - 7200000) },
    { auctionId: a3.id, userId: maria.id, amount: 410, createdAt: new Date(Date.now() - 3600000) },
  ]);

  /* -------------------------- products ---------------------------- */
  await db.insert(products).values([
    { title: 'Панама', description: 'Лёгкая летняя панама с вышитым логотипом. Размеры: S/M/L.', price: 250, imageUrl: '/img/products/panama.png', category: 'Мерч', stock: 25 },
    { title: 'Худи Team Black', description: 'Утеплённое худи с крупным принтом на спине. Унисекс.', price: 700, imageUrl: '/img/products/hoodie.png', category: 'Мерч', stock: 12 },
    { title: 'Кружка-термос', description: 'Держит тепло 6 часов. Матовый корпус цвета «мятный туман».', price: 320, imageUrl: '/img/products/mug.png', category: 'Мерч', stock: 30 },
    { title: 'Сертификат Ozon 1000', description: 'Электронный сертификат на 1000 рублей. Приходит в Telegram в течение часа.', price: 900, imageUrl: '/img/products/cert.png', category: 'Сертификаты', stock: 50 },
    { title: 'Обед с директором', description: 'Обед в ресторане с CEO компании. Любые вопросы, любые темы.', price: 1200, imageUrl: '/img/products/lunch.png', category: 'Впечатления', stock: 3 },
    { title: 'Дополнительный выходной', description: 'Один дополнительный день отдыха в удобную дату (согласовать с руководителем).', price: 1500, imageUrl: '/img/products/dayoff.png', category: 'Впечатления', stock: 10 },
    { title: 'Мастер-класс по жонглированию', description: 'Групповое занятие с тренером. 4 места на поток.', price: 500, imageUrl: '/img/products/masterclass.png', category: 'Впечатления', stock: 4 },
    { title: 'Парковка на месяц', description: 'Резервное парковочное место у офиса на 30 дней.', price: 800, imageUrl: '/img/products/parking.png', category: 'Прочее', stock: 6 },
    { title: 'Подарок ребёнку', description: 'Коробка конфет + набор для рисования. Доставка до дома.', price: 450, imageUrl: '/img/products/kids.png', category: 'Прочее', stock: 15 },
  ]);

  /* ---------------------------- quests ---------------------------- */
  const questRows = await db
    .insert(quests)
    .values([
      { title: 'Экскурсия по офису', description: 'Осмотри все зоны: рабочие пространства, переговорки, кухню и зону отдыха.', reward: 100, sortOrder: 0 },
      { title: 'Настройка рабочего места', description: 'Получи технику, настрой доступы и создай учётные записи.', reward: 120, sortOrder: 1 },
      { title: 'Знакомство с HR', description: 'Встреть HR-менеджера и обсуди вопросы по адаптации.', reward: 100, sortOrder: 2 },
      { title: 'Знакомство с руководителем', description: 'Договорись о первой встрече с руководителем и целях на испытательный срок.', reward: 150, sortOrder: 3 },
      { title: 'Первый день в компании', description: 'Расскажи о себе в чате команды — короткое саммари и хобби.', reward: 100, sortOrder: 4 },
      { title: 'Первый фидбек', description: 'Через неделю работы оставь обратную связь о первых впечатлениях.', reward: 120, sortOrder: 5 },
      { title: 'Изучение корпоративного портала', description: 'Зайди в основные разделы портала и найди нужные документы.', reward: 150, sortOrder: 6 },
      { title: 'Знакомство с коллегой из другой команды', description: 'Познакомься с одним коллегой за пределами своей команды.', reward: 200, sortOrder: 7 },
    ])
    .returning();

  await db.insert(questCompletions).values([
    { questId: questRows[0].id, userId: demo.id, completedAt: new Date(Date.now() - 6 * 86400000) },
    { questId: questRows[1].id, userId: demo.id, completedAt: new Date(Date.now() - 6 * 86400000 + 7200000) },
    { questId: questRows[2].id, userId: demo.id, completedAt: new Date(Date.now() - 5 * 86400000) },
    { questId: questRows[3].id, userId: demo.id, completedAt: new Date(Date.now() - 5 * 86400000 + 5400000) },
    { questId: questRows[4].id, userId: demo.id, completedAt: new Date(Date.now() - 4 * 86400000) },
  ]);

  /* ---------------------------- badges ---------------------------- */
  const badgeRows = await db
    .insert(badges)
    .values([
      { code: 'welcome', title: 'Добро пожаловать', description: 'Завершён адаптационный квест', icon: 'rocket', color: IRIS },
      { code: 'tasker', title: 'Мастер задач', description: 'Выполнено 10+ задач с биржи', icon: 'clipboard-check', color: AMBER },
      { code: 'social', title: 'Душа компании', description: 'Активное участие в опросах и челленджах', icon: 'users', color: LILAC },
      { code: 'focus', title: 'Режим фокуса', description: '50+ помодоро-сессий', icon: 'timer', color: DEEP },
      { code: 'rich', title: 'Крупный выигрыш', description: 'Выигрыш 500+ коинов в колесе фортуны', icon: 'gem', color: '#e879f9' },
      { code: 'shopper', title: 'Опытный шоппер', description: 'Первый заказ в каталоге', icon: 'shopping-bag', color: '#4ade80' },
      { code: 'streak', title: 'Марафонец', description: '7 дней активности подряд', icon: 'flame', color: '#fb923c' },
      { code: 'star', title: 'Звезда месяца', description: 'Первое место в лидерборде месяца', icon: 'crown', color: AMBER },
    ])
    .returning();

  await db.insert(userBadges).values([
    { userId: demo.id, badgeId: badgeRows[0].id, awardedAt: new Date(Date.now() - 6 * 86400000) },
    { userId: demo.id, badgeId: badgeRows[1].id, awardedAt: new Date(Date.now() - 5 * 86400000) },
    { userId: demo.id, badgeId: badgeRows[2].id, awardedAt: new Date(Date.now() - 3 * 86400000) },
    { userId: demo.id, badgeId: badgeRows[5].id, awardedAt: new Date(Date.now() - 2 * 86400000) },
    { userId: alexey.id, badgeId: badgeRows[1].id, awardedAt: new Date(Date.now() - 10 * 86400000) },
    { userId: alexey.id, badgeId: badgeRows[3].id, awardedAt: new Date(Date.now() - 9 * 86400000) },
    { userId: maria.id, badgeId: badgeRows[2].id, awardedAt: new Date(Date.now() - 20 * 86400000) },
    { userId: maria.id, badgeId: badgeRows[7].id, awardedAt: new Date(Date.now() - 15 * 86400000) },
    { userId: olga.id, badgeId: badgeRows[0].id, awardedAt: new Date(Date.now() - 30 * 86400000) },
    { userId: pavel.id, badgeId: badgeRows[6].id, awardedAt: new Date(Date.now() - 8 * 86400000) },
  ]);

  /* -------------------------- pomodoro ---------------------------- */
  await db.insert(pomodoroSessions).values([
    { userId: demo.id, minutes: 25, type: 'focus', createdAt: new Date(Date.now() - 5 * 3600000) },
    { userId: demo.id, minutes: 25, type: 'focus', createdAt: new Date(Date.now() - 3 * 3600000) },
    { userId: demo.id, minutes: 5, type: 'break', createdAt: new Date(Date.now() - 3 * 3600000 + 1500000) },
    { userId: demo.id, minutes: 25, type: 'focus', createdAt: new Date(Date.now() - 2 * 86400000) },
    { userId: demo.id, minutes: 25, type: 'focus', createdAt: new Date(Date.now() - 2 * 86400000 + 3600000) },
    { userId: demo.id, minutes: 25, type: 'focus', createdAt: new Date(Date.now() - 2 * 86400000 + 7200000) },
    { userId: alexey.id, minutes: 25, type: 'focus', createdAt: new Date(Date.now() - 3600000) },
  ]);

  /* --------------------------- settings --------------------------- */
  await db.insert(settings).values([
    { key: 'siteName', value: 'Dotify' },
    { key: 'siteTagline', value: 'Корпоративная геймификация' },
    { key: 'heroTitle', value: 'Игровая платформа для твоей команды' },
    { key: 'heroSubtitle', value: 'Выполняй задания, зарабатывай баллы, открывай награды и поднимайся в рейтинге компании.' },
    { key: 'supportTelegram', value: 'https://t.me/dotify_support' },
    { key: 'supportEmail', value: 'support@dotify.fun' },
    { key: 'wheelPerDay', value: '1' },
    { key: 'cashbackPercent', value: '10' },
    { key: 'tickerText', value: 'Свежий дроп мерча в каталоге — успей обменять коины | Челлендж между отделами в самом разгаре | Колесо фортуны обновляется каждый день | Приглашай коллег и получайте бонусы' },
  ]);

  console.log('[seed] demo data inserted');
}
