import {
  pgTable,
  uuid,
  jsonb,
  primaryKey,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  varchar,
} from 'drizzle-orm/pg-core';

/* ------------------------------------------------------------------ */
/* Users & wallet                                                      */
/* ------------------------------------------------------------------ */

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  firstName: varchar('first_name', { length: 100 }).notNull(),
  lastName: varchar('last_name', { length: 100 }).notNull().default(''),
  role: varchar('role', { length: 20 }).notNull().default('employee'), // employee | admin
  position: varchar('position', { length: 120 }).notNull().default(''),
  department: varchar('department', { length: 120 }).notNull().default(''),
  avatarUrl: text('avatar_url').notNull().default(''),
  avatarStyle: varchar('avatar_style', { length: 12 }).notNull().default(''),
  bio: text('bio').notNull().default(''),
  phone: varchar('phone', { length: 40 }).notNull().default(''),
  birthDate: varchar('birth_date', { length: 20 }).notNull().default(''),
  telegram: varchar('telegram', { length: 100 }).notNull().default(''),
  balance: integer('balance').notNull().default(0),
  totalEarned: integer('total_earned').notNull().default(0),
  hireDate: varchar('hire_date', { length: 20 }).notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const transactions = pgTable('transactions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').notNull(),
  amount: integer('amount').notNull(), // positive = earn, negative = spend
  type: varchar('type', { length: 40 }).notNull(), // task_reward | wheel | challenge | quest | survey | purchase | cashback | auction | admin
  description: text('description').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/* ------------------------------------------------------------------ */
/* Task exchange                                                       */
/* ------------------------------------------------------------------ */

export const tasks = pgTable('tasks', {
  id: serial('id').primaryKey(),
  title: varchar('title', { length: 200 }).notNull(),
  description: text('description').notNull().default(''),
  reward: integer('reward').notNull().default(0),
  category: varchar('category', { length: 60 }).notNull().default('Общее'),
  difficulty: varchar('difficulty', { length: 20 }).notNull().default('easy'), // easy | medium | hard
  scope: varchar('scope', { length: 20 }).notNull().default('public'), // public | personal
  assignedToId: integer('assigned_to_id'), // for personal tasks
  claimedById: integer('claimed_by_id'),
  status: varchar('status', { length: 20 }).notNull().default('open'), // open | in_progress | submitted | completed | cancelled
  deadline: varchar('deadline', { length: 30 }).notNull().default(''),
  createdById: integer('created_by_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
});

/* ------------------------------------------------------------------ */
/* Challenges                                                          */
/* ------------------------------------------------------------------ */

export const challenges = pgTable('challenges', {
  id: serial('id').primaryKey(),
  title: varchar('title', { length: 200 }).notNull(),
  description: text('description').notNull().default(''),
  status: varchar('status', { length: 20 }).notNull().default('active'), // active | finished
  startDate: varchar('start_date', { length: 30 }).notNull().default(''),
  endDate: varchar('end_date', { length: 30 }).notNull().default(''),
  prizeDescription: text('prize_description').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const challengeTasks = pgTable('challenge_tasks', {
  id: serial('id').primaryKey(),
  challengeId: integer('challenge_id').notNull(),
  title: varchar('title', { length: 200 }).notNull(),
  reward: integer('reward').notNull().default(0),
});

export const challengeParticipations = pgTable('challenge_participations', {
  id: serial('id').primaryKey(),
  challengeId: integer('challenge_id').notNull(),
  userId: integer('user_id').notNull(),
  progress: integer('progress').notNull().default(0), // completed task count
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/* ------------------------------------------------------------------ */
/* Wheel of fortune                                                    */
/* ------------------------------------------------------------------ */

export const wheelPrizes = pgTable('wheel_prizes', {
  id: serial('id').primaryKey(),
  label: varchar('label', { length: 60 }).notNull(),
  amount: integer('amount').notNull().default(0),
  color: varchar('color', { length: 20 }).notNull().default('#54d4c3'),
  weight: integer('weight').notNull().default(10),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const wheelSpins = pgTable('wheel_spins', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').notNull(),
  prizeId: integer('prize_id'),
  prizeLabel: varchar('prize_label', { length: 60 }).notNull().default(''),
  amount: integer('amount').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/* ------------------------------------------------------------------ */
/* Surveys                                                             */
/* ------------------------------------------------------------------ */

export const surveys = pgTable('surveys', {
  id: serial('id').primaryKey(),
  title: varchar('title', { length: 200 }).notNull(),
  question: text('question').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const surveyOptions = pgTable('survey_options', {
  id: serial('id').primaryKey(),
  surveyId: integer('survey_id').notNull(),
  text: varchar('text', { length: 300 }).notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const surveyVotes = pgTable('survey_votes', {
  id: serial('id').primaryKey(),
  surveyId: integer('survey_id').notNull(),
  optionId: integer('option_id').notNull(),
  userId: integer('user_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/* ------------------------------------------------------------------ */
/* Auctions                                                            */
/* ------------------------------------------------------------------ */

export const auctions = pgTable('auctions', {
  id: serial('id').primaryKey(),
  title: varchar('title', { length: 200 }).notNull(),
  description: text('description').notNull().default(''),
  imageUrl: text('image_url').notNull().default(''),
  startPrice: integer('start_price').notNull().default(0),
  currentPrice: integer('current_price').notNull().default(0),
  highestBidderId: integer('highest_bidder_id'),
  status: varchar('status', { length: 20 }).notNull().default('active'), // active | finished
  endsAt: varchar('ends_at', { length: 30 }).notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const auctionBids = pgTable('auction_bids', {
  id: serial('id').primaryKey(),
  auctionId: integer('auction_id').notNull(),
  userId: integer('user_id').notNull(),
  amount: integer('amount').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/* ------------------------------------------------------------------ */
/* Catalog / cart / orders                                             */
/* ------------------------------------------------------------------ */

export const products = pgTable('products', {
  id: serial('id').primaryKey(),
  title: varchar('title', { length: 200 }).notNull(),
  description: text('description').notNull().default(''),
  price: integer('price').notNull().default(0),
  imageUrl: text('image_url').notNull().default(''),
  category: varchar('category', { length: 60 }).notNull().default('Прочее'),
  stock: integer('stock').notNull().default(10),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const cartItems = pgTable('cart_items', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').notNull(),
  productId: integer('product_id').notNull(),
  quantity: integer('quantity').notNull().default(1),
});

export const orders = pgTable('orders', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').notNull(),
  total: integer('total').notNull().default(0),
  comment: text('comment').notNull().default(''),
  status: varchar('status', { length: 20 }).notNull().default('new'), // new | processing | completed | cancelled
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const orderItems = pgTable('order_items', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id').notNull(),
  productId: integer('product_id').notNull(),
  title: varchar('title', { length: 200 }).notNull(),
  price: integer('price').notNull(),
  quantity: integer('quantity').notNull().default(1),
});

/* ------------------------------------------------------------------ */
/* Onboarding quest                                                    */
/* ------------------------------------------------------------------ */

export const quests = pgTable('quests', {
  id: serial('id').primaryKey(),
  title: varchar('title', { length: 200 }).notNull(),
  description: text('description').notNull().default(''),
  reward: integer('reward').notNull().default(0),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const questCompletions = pgTable('quest_completions', {
  id: serial('id').primaryKey(),
  questId: integer('quest_id').notNull(),
  userId: integer('user_id').notNull(),
  completedAt: timestamp('completed_at', { withTimezone: true }).notNull().defaultNow(),
});

/* ------------------------------------------------------------------ */
/* Badges                                                              */
/* ------------------------------------------------------------------ */

export const badges = pgTable('badges', {
  id: serial('id').primaryKey(),
  code: varchar('code', { length: 60 }).notNull().unique(),
  title: varchar('title', { length: 100 }).notNull(),
  description: text('description').notNull().default(''),
  icon: varchar('icon', { length: 60 }).notNull().default('star'), // lucide icon name
  color: varchar('color', { length: 20 }).notNull().default('#54d4c3'),
});

export const userBadges = pgTable('user_badges', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').notNull(),
  badgeId: integer('badge_id').notNull(),
  awardedAt: timestamp('awarded_at', { withTimezone: true }).notNull().defaultNow(),
});

/* ------------------------------------------------------------------ */
/* Pomodoro                                                            */
/* ------------------------------------------------------------------ */

export const pomodoroSessions = pgTable('pomodoro_sessions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').notNull(),
  minutes: integer('minutes').notNull().default(25),
  type: varchar('type', { length: 20 }).notNull().default('focus'), // focus | break
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/* ------------------------------------------------------------------ */
/* Site settings (editable from admin panel)                           */
/* ------------------------------------------------------------------ */

export const settings = pgTable('settings', {
  key: varchar('key', { length: 100 }).primaryKey(),
  value: text('value').notNull().default(''),
});

/* ------------------------------------------------------------------ */
/* Inferred types                                                      */
/* ------------------------------------------------------------------ */

export type User = typeof users.$inferSelect;
export type Task = typeof tasks.$inferSelect;
export type Challenge = typeof challenges.$inferSelect;
export type ChallengeTask = typeof challengeTasks.$inferSelect;
export type WheelPrize = typeof wheelPrizes.$inferSelect;
export type Survey = typeof surveys.$inferSelect;
export type SurveyOption = typeof surveyOptions.$inferSelect;
export type Auction = typeof auctions.$inferSelect;
export type Product = typeof products.$inferSelect;
export type Order = typeof orders.$inferSelect;
export type OrderItem = typeof orderItems.$inferSelect;
export type Quest = typeof quests.$inferSelect;
export type Badge = typeof badges.$inferSelect;
export type Transaction = typeof transactions.$inferSelect;

export const challengeStepClaims = pgTable('challenge_step_claims', {
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  taskId: integer('task_id').notNull().references(() => challengeTasks.id, { onDelete: 'cascade' }),
}, table => [primaryKey({ columns: [table.userId, table.taskId] })]);

export const checkoutReceipts = pgTable('checkout_receipts', {
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  requestKey: uuid('request_key').notNull(),
  receipt: jsonb('receipt').notNull(),
}, table => [primaryKey({ columns: [table.userId, table.requestKey] })]);
export const appMigrations = pgTable('app_migrations', { name: text('name').primaryKey() });
