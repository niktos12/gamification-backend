import { Router } from 'express';
import { and, desc, eq, lt, ne } from 'drizzle-orm';
import { db } from '../db/client.js';
import { auctionBids, auctions, users } from '../db/schema.js';
import { transactionalHandler, badRequest, notFound, optionalStr, requireInt, requireString } from '../lib/helpers.js';
import { changeBalance } from '../lib/money.js';
import { adminRequired, authRequired, AuthedRequest } from '../lib/auth.js';

const router = Router();

router.use(authRequired);

function parseId(raw: string | string[] | undefined): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) badRequest('Некорректный идентификатор');
  return id;
}

function fullName(u: { firstName: string; lastName: string } | undefined): string {
  if (!u) return '';
  return `${u.firstName} ${u.lastName}`.trim();
}

/**
 * Завершает аукционы, у которых истёк срок (endsAt — строка 'YYYY-MM-DD',
 * лексикографическое сравнение работает корректно).
 * Победитель платит текущую цену; при нехватке коинов ошибка игнорируется.
 */
async function closeExpiredAuctions(): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  const expired = await db
    .select()
    .from(auctions)
    .where(and(eq(auctions.status, 'active'), ne(auctions.endsAt, ''), lt(auctions.endsAt, today)));

  for (const auction of expired) {
    // Parallel GETs on two hosts can see the same expired lot. Only the
    // transaction that actually closes it may charge the winning bidder.
    const [closed] = await db.update(auctions).set({ status: 'finished' })
      .where(and(eq(auctions.id, auction.id), eq(auctions.status, 'active')))
      .returning();
    if (!closed) continue;
    if (auction.highestBidderId != null) {
      try {
        await changeBalance(
          auction.highestBidderId,
          -auction.currentPrice,
          'auction',
          `Победа в аукционе «${auction.title}»`,
        );
      } catch {
        // недостаточно средств или пользователь не найден — пропускаем списание
      }
    }
  }
}

/* GET /api/auctions — все аукционы */
router.get('/', transactionalHandler(async (_req, res) => {
  await closeExpiredAuctions();

  const [rows, userRows] = await Promise.all([
    db.select().from(auctions).orderBy(desc(auctions.createdAt)),
    db.select().from(users),
  ]);
  const byId = new Map(userRows.map((u) => [u.id, u]));

  return ({
    auctions: rows.map((a) => ({
      ...a,
      highestBidderName: a.highestBidderId != null ? fullName(byId.get(a.highestBidderId)) : '',
    })),
  });
}));

/* GET /api/auctions/:id — аукцион со ставками */
router.get('/:id', transactionalHandler(async (req, res) => {
  await closeExpiredAuctions();
  const id = parseId(req.params.id);

  const [auction] = await db.select().from(auctions).where(eq(auctions.id, id)).limit(1);
  if (!auction) notFound('Аукцион не найден');

  const [bidRows, userRows] = await Promise.all([
    db.select().from(auctionBids).where(eq(auctionBids.auctionId, id)).orderBy(desc(auctionBids.createdAt)),
    db.select().from(users),
  ]);
  const byId = new Map(userRows.map((u) => [u.id, u]));

  return ({
    auction: {
      ...auction,
      highestBidderName: auction.highestBidderId != null ? fullName(byId.get(auction.highestBidderId)) : '',
    },
    bids: bidRows.map((b) => ({
      id: b.id,
      amount: b.amount,
      userName: fullName(byId.get(b.userId)),
      createdAt: b.createdAt,
    })),
  });
}));

/* POST /api/auctions/:id/bid — сделать ставку */
router.post('/:id/bid', transactionalHandler(async (req, res) => {
  const meId = (req as AuthedRequest).userId!;
  await closeExpiredAuctions();
  const id = parseId(req.params.id);
  const body = req.body as Record<string, unknown>;

  const [auction] = await db.select().from(auctions).where(eq(auctions.id, id)).limit(1);
  if (!auction) notFound('Аукцион не найден');
  if (auction.status !== 'active') badRequest('Аукцион завершён');

  const amountRaw = body.amount;
  const amount = typeof amountRaw === 'string' ? Number(amountRaw) : amountRaw;
  if (typeof amount !== 'number' || !Number.isInteger(amount)) badRequest('Ставка должна быть целым числом');
  if (amount <= auction.currentPrice) {
    badRequest(`Ставка должна быть выше текущей цены (${auction.currentPrice})`);
  }
  if (auction.highestBidderId === meId) badRequest('Вы уже лидируете в этом аукционе');

  await db.insert(auctionBids).values({ auctionId: id, userId: meId, amount });

  const [updated] = await db
    .update(auctions)
    .set({ currentPrice: amount, highestBidderId: meId })
    .where(eq(auctions.id, id))
    .returning();

  return ({ auction: updated });
}));

/* POST /api/auctions — создание аукциона (только админ) */
router.post('/', adminRequired, transactionalHandler(async (req, res) => {
  const body = req.body as Record<string, unknown>;
  const title = requireString(body, 'title', 'Название', 200);
  const startPrice = requireInt(body, 'startPrice', 'Стартовая цена');

  const [auction] = await db
    .insert(auctions)
    .values({
      title,
      description: optionalStr(body, 'description'),
      imageUrl: optionalStr(body, 'imageUrl'),
      startPrice,
      currentPrice: startPrice,
      status: 'active',
      endsAt: optionalStr(body, 'endsAt').slice(0, 30),
    })
    .returning();

  return ({ auction });
}));

/* PUT /api/auctions/:id — обновление аукциона (только админ) */
router.put('/:id', adminRequired, transactionalHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const body = req.body as Record<string, unknown>;

  const [existing] = await db.select({ id: auctions.id }).from(auctions).where(eq(auctions.id, id)).limit(1);
  if (!existing) notFound('Аукцион не найден');

  const patch: Partial<{ title: string; description: string; endsAt: string; status: string }> = {};
  if (typeof body.title === 'string' && body.title.trim()) patch.title = body.title.trim().slice(0, 200);
  if (typeof body.description === 'string') patch.description = body.description.trim();
  if (typeof body.endsAt === 'string') patch.endsAt = body.endsAt.trim().slice(0, 30);
  if (body.status === 'active' || body.status === 'finished') patch.status = body.status;

  if (Object.keys(patch).length > 0) {
    await db.update(auctions).set(patch).where(eq(auctions.id, id));
  }

  const [updated] = await db.select().from(auctions).where(eq(auctions.id, id)).limit(1);
  return ({ auction: updated });
}));

/* DELETE /api/auctions/:id — удаление аукциона со ставками (только админ) */
router.delete('/:id', adminRequired, transactionalHandler(async (req, res) => {
  const id = parseId(req.params.id);

  const [existing] = await db.select({ id: auctions.id }).from(auctions).where(eq(auctions.id, id)).limit(1);
  if (!existing) notFound('Аукцион не найден');

  await db.delete(auctionBids).where(eq(auctionBids.auctionId, id));
  await db.delete(auctions).where(eq(auctions.id, id));

  return ({ ok: true });
}));

export default router;
