const crypto = require('crypto');
const mongoose = require('mongoose');
const MoodWallet = require('../models/MoodWallet');
const MoodTransaction = require('../models/MoodTransaction');
const Reward = require('../models/Reward');
const User = require('../models/User');

const REWARD_TIMEZONE = process.env.REWARD_TIMEZONE || 'UTC';

const REWARD_RULES = {
  JOURNAL_DAILY: {
    amount: 5,
    source: 'JOURNAL_DAILY',
    description: 'Daily journal entry completed',
  },
  MEDITATION: {
    amount: 5,
    source: 'MEDITATION',
    description: 'Guided meditation activity completed',
  },
  WELLNESS_GAME: {
    amount: 10,
    source: 'WELLNESS_GAME',
    description: 'Wellness game completed',
  },
  STREAK_5_DAY: {
    amount: 25,
    source: 'STREAK_5_DAY',
    description: '5-day consecutive activity streak bonus',
    milestone: 5,
  },
  STREAK_10_DAY: {
    amount: 50,
    source: 'STREAK_10_DAY',
    description: '10-day consecutive activity streak bonus',
    milestone: 10,
  },
  RECOMMENDATION_ACTIVITY: {
    amount: 5,
    source: 'RECOMMENDATION_ACTIVITY',
    description: 'Wellness recommendation activity completed',
  },
};

const VALID_GAME_TYPES = ['breathing', 'memory', 'color'];

const DEFAULT_REWARDS = [
  {
    slug: 'soothing-music-playlist',
    name: 'Soothing music playlist',
    description:
      'Curated calming audio playlist to support relaxation and mindful focus. Demo reward until streaming partner integration is configured.',
    category: 'music',
    coinCost: 30,
    rewardType: 'digital',
    isActive: true,
    stock: null,
    isDemo: true,
  },
  {
    slug: 'guided-meditation',
    name: 'Guided meditation',
    description:
      'Unlock a guided mindfulness meditation audio session for stress relief. Demo reward until audio partner integration is configured.',
    category: 'meditation',
    coinCost: 50,
    rewardType: 'digital',
    isActive: true,
    stock: null,
    isDemo: true,
  },
  {
    slug: 'wellness-ebook',
    name: 'Wellness ebook',
    description:
      'Digital workbook covering evidence-based breathing, sleep hygiene, and emotional resilience practices. Demo reward.',
    category: 'content',
    coinCost: 100,
    rewardType: 'digital',
    isActive: true,
    stock: null,
    isDemo: true,
  },
  {
    slug: 'therapy-session-discount',
    name: 'Therapy session discount',
    description:
      'Demo discount voucher toward a licensed therapy consultation. Third-party booking is unavailable until real clinic partnerships are configured.',
    category: 'therapy',
    coinCost: 200,
    rewardType: 'discount',
    isActive: true,
    stock: 25,
    isDemo: true,
  },
  {
    slug: 'free-introductory-therapy-session',
    name: 'Free introductory therapy session',
    description:
      'Demo voucher for one introductory consultation with a wellness professional. Unavailable for live booking until partner partnerships are configured.',
    category: 'therapy',
    coinCost: 500,
    rewardType: 'session',
    isActive: true,
    stock: 10,
    isDemo: true,
  },
];

class MoodCoinsError extends Error {
  constructor(message, statusCode = 400, code = 'MOODCOINS_ERROR') {
    super(message);
    this.name = 'MoodCoinsError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

/**
 * Returns YYYY-MM-DD in the configured server-side timezone (default UTC).
 */
function getServerDateKey(date = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: REWARD_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch (_) {
    return date.toISOString().slice(0, 10);
  }
}

/**
 * Returns approximate start/end Date bounds for querying records created on the current server date.
 */
function getServerDayRange(date = new Date()) {
  const dateKey = getServerDateKey(date);
  const start = new Date(`${dateKey}T00:00:00.000Z`);
  const end = new Date(`${dateKey}T23:59:59.999Z`);
  return { dateKey, start, end };
}

function isTransactionUnsupportedError(err) {
  if (!err) return false;
  const msg = String(err.message || '');
  return (
    err.code === 20 ||
    err.codeName === 'IllegalOperation' ||
    msg.includes('Transaction numbers are only allowed on a replica set member or mongos') ||
    msg.includes('does not support transactions')
  );
}

/**
 * Executes work inside a MongoDB transaction when supported, falling back to
 * safe atomic operations on standalone MongoDB instances.
 */
async function runWithOptionalTransaction(workFn) {
  let session = null;
  try {
    session = await mongoose.startSession();
  } catch (_) {
    return workFn(null);
  }

  try {
    let result;
    await session.withTransaction(async () => {
      result = await workFn(session);
    });
    return result;
  } catch (err) {
    if (isTransactionUnsupportedError(err)) {
      return workFn(null);
    }
    throw err;
  } finally {
    await session.endSession();
  }
}

async function ensureWallet(userId, session = null) {
  const options = {
    upsert: true,
    new: true,
    setDefaultsOnInsert: true,
  };
  if (session) options.session = session;

  return MoodWallet.findOneAndUpdate(
    { userId },
    {
      $setOnInsert: {
        userId,
        balance: 0,
        lifetimeEarned: 0,
        lifetimeRedeemed: 0,
        claimedStreakMilestones: [],
      },
    },
    options
  );
}

async function syncUserTokenSummary(userId, wallet, session = null) {
  if (!wallet) return;
  const options = session ? { session } : {};
  await User.findByIdAndUpdate(
    userId,
    {
      $set: {
        'tokens.balance': wallet.balance,
        'tokens.lifetime': wallet.lifetimeEarned,
        'tokens.lastUpdated': new Date(),
      },
    },
    options
  );
}

async function ensureDefaultRewards() {
  for (const rewardData of DEFAULT_REWARDS) {
    await Reward.findOneAndUpdate(
      { slug: rewardData.slug },
      { $setOnInsert: rewardData },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  }
}

/**
 * Credits MoodCoins atomically with idempotency protection so the transaction
 * ledger remains the source of truth and duplicate credits cannot occur.
 */
async function creditCoins({
  userId,
  source,
  amount,
  description,
  referenceId,
  idempotencyKey,
  milestone = null,
  metadata = {},
}) {
  if (!Number.isInteger(amount) || amount <= 0) {
    throw new MoodCoinsError('Reward amount must be a positive integer', 400, 'INVALID_AMOUNT');
  }

  return runWithOptionalTransaction(async (session) => {
    const existingWallet = await ensureWallet(userId, session);

    let transaction;
    try {
      const txDoc = {
        userId,
        type: 'EARN',
        source,
        amount,
        description,
        referenceId,
        idempotencyKey,
        metadata,
      };
      if (session) {
        const [created] = await MoodTransaction.create([txDoc], { session });
        transaction = created;
      } else {
        transaction = await MoodTransaction.create(txDoc);
      }
    } catch (err) {
      if (err && err.code === 11000) {
        return {
          awarded: false,
          duplicate: true,
          amount: 0,
          wallet: existingWallet,
          transaction: null,
        };
      }
      throw err;
    }

    const walletUpdate = {
      $inc: {
        balance: amount,
        lifetimeEarned: amount,
      },
    };
    if (milestone !== null) {
      walletUpdate.$addToSet = { claimedStreakMilestones: milestone };
    }

    let updatedWallet;
    try {
      const options = { new: true };
      if (session) options.session = session;
      updatedWallet = await MoodWallet.findOneAndUpdate({ userId }, walletUpdate, options);
      await syncUserTokenSummary(userId, updatedWallet, session);
    } catch (err) {
      if (!session && transaction?._id) {
        await MoodTransaction.deleteOne({ _id: transaction._id }).catch(() => {});
      }
      throw err;
    }

    return {
      awarded: true,
      duplicate: false,
      amount,
      wallet: updatedWallet,
      transaction,
    };
  });
}

async function awardDailyJournal(userId) {
  const dateKey = getServerDateKey();
  const rule = REWARD_RULES.JOURNAL_DAILY;

  return creditCoins({
    userId,
    source: rule.source,
    amount: rule.amount,
    description: rule.description,
    referenceId: `journal:${dateKey}`,
    idempotencyKey: `earn:journal:${dateKey}`,
    metadata: { activityDate: dateKey },
  });
}

async function awardWellnessGame(userId, gameType) {
  if (!VALID_GAME_TYPES.includes(gameType)) {
    throw new MoodCoinsError('Invalid wellness game type', 400, 'INVALID_GAME_TYPE');
  }

  const dateKey = getServerDateKey();
  const rule = REWARD_RULES.WELLNESS_GAME;

  return creditCoins({
    userId,
    source: rule.source,
    amount: rule.amount,
    description: `${rule.description} (${gameType})`,
    referenceId: `game:${gameType}:${dateKey}`,
    idempotencyKey: `earn:game:${dateKey}`,
    metadata: { activityDate: dateKey, gameType },
  });
}

async function awardMeditation(userId, referenceSuffix = null) {
  const dateKey = getServerDateKey();
  const rule = REWARD_RULES.MEDITATION;

  return creditCoins({
    userId,
    source: rule.source,
    amount: rule.amount,
    description: rule.description,
    referenceId: referenceSuffix ? `meditation:${referenceSuffix}` : `meditation:${dateKey}`,
    idempotencyKey: `earn:meditation:${dateKey}`,
    metadata: { activityDate: dateKey },
  });
}

async function awardRecommendationActivity(userId, recommendation) {
  const dateKey = getServerDateKey();
  const text = `${recommendation.title || ''} ${recommendation.description || ''}`.toLowerCase();
  const isMeditation = /\b(meditation|mindful|breathing)\b/i.test(text);

  if (isMeditation) {
    return awardMeditation(userId, `recommendation:${recommendation._id.toString()}`);
  }

  const rule = REWARD_RULES.RECOMMENDATION_ACTIVITY;
  return creditCoins({
    userId,
    source: rule.source,
    amount: rule.amount,
    description: rule.description,
    referenceId: `recommendation:${recommendation._id.toString()}`,
    idempotencyKey: `earn:recommendation_activity:${dateKey}`,
    metadata: { activityDate: dateKey, recommendationType: recommendation.type },
  });
}

function isRecommendationEligibleForReward(recommendation) {
  if (!recommendation) return false;
  if (recommendation.type === 'activity') return true;
  if (recommendation.type === 'journal') return false;

  const text = `${recommendation.title || ''} ${recommendation.description || ''}`;
  return /\b(meditation|mindful|breathing|yoga|grounding|relaxation)\b/i.test(text);
}

/**
 * Evaluates and credits one-time 5-day (25 MC) and 10-day (50 MC) streak bonuses.
 * Breaking a streak never removes earned coins, and milestones are never credited twice.
 */
async function evaluateStreakMilestones(userId, streakCount) {
  const awardedMilestones = [];

  if (streakCount >= 5) {
    const rule5 = REWARD_RULES.STREAK_5_DAY;
    const res5 = await creditCoins({
      userId,
      source: rule5.source,
      amount: rule5.amount,
      description: rule5.description,
      referenceId: 'streak:milestone:5',
      idempotencyKey: 'earn:streak:5',
      milestone: 5,
      metadata: { streakCount, milestone: 5 },
    });
    if (res5.awarded) {
      awardedMilestones.push({
        milestone: 5,
        amount: rule5.amount,
        description: rule5.description,
      });
    }
  }

  if (streakCount >= 10) {
    const rule10 = REWARD_RULES.STREAK_10_DAY;
    const res10 = await creditCoins({
      userId,
      source: rule10.source,
      amount: rule10.amount,
      description: rule10.description,
      referenceId: 'streak:milestone:10',
      idempotencyKey: 'earn:streak:10',
      milestone: 10,
      metadata: { streakCount, milestone: 10 },
    });
    if (res10.awarded) {
      awardedMilestones.push({
        milestone: 10,
        amount: rule10.amount,
        description: rule10.description,
      });
    }
  }

  const wallet = await ensureWallet(userId);
  return { awardedMilestones, wallet };
}

function computeNextStreakMilestone(streakCount, claimedMilestones = []) {
  const claimed = new Set(claimedMilestones);
  if (!claimed.has(5) && streakCount < 5) {
    return { nextMilestone: 5, rewardCoins: 25, daysRemaining: 5 - streakCount };
  }
  if (!claimed.has(10) && streakCount < 10) {
    return { nextMilestone: 10, rewardCoins: 50, daysRemaining: 10 - streakCount };
  }
  if (!claimed.has(5)) {
    return { nextMilestone: 5, rewardCoins: 25, daysRemaining: 0 };
  }
  if (!claimed.has(10)) {
    return { nextMilestone: 10, rewardCoins: 50, daysRemaining: 0 };
  }
  return { nextMilestone: null, rewardCoins: 0, daysRemaining: 0 };
}

async function redeemReward({ userId, rewardId, clientIdempotencyKey = null }) {
  if (!mongoose.Types.ObjectId.isValid(rewardId)) {
    throw new MoodCoinsError('Invalid reward ID', 400, 'INVALID_REWARD_ID');
  }

  return runWithOptionalTransaction(async (session) => {
    const rewardQuery = Reward.findOne({ _id: rewardId, isActive: true });
    if (session) rewardQuery.session(session);
    const reward = await rewardQuery;

    if (!reward) {
      throw new MoodCoinsError('Reward not found or inactive', 404, 'REWARD_NOT_FOUND');
    }

    const existingRedeemQuery = MoodTransaction.findOne({
      userId,
      type: 'REDEEM',
      rewardId: reward._id,
    });
    if (session) existingRedeemQuery.session(session);
    const existingRedemption = await existingRedeemQuery;
    if (existingRedemption) {
      throw new MoodCoinsError('You have already redeemed this reward', 409, 'DUPLICATE_REDEMPTION');
    }

    const idempotencyKey = clientIdempotencyKey
      ? `redeem:${String(clientIdempotencyKey).trim()}`
      : `redeem:reward:${reward._id.toString()}`;

    if (clientIdempotencyKey) {
      const dupKeyQuery = MoodTransaction.findOne({ userId, idempotencyKey });
      if (session) dupKeyQuery.session(session);
      const dupKeyTx = await dupKeyQuery;
      if (dupKeyTx) {
        throw new MoodCoinsError('Duplicate redemption request', 409, 'DUPLICATE_REDEMPTION');
      }
    }

    await ensureWallet(userId, session);

    let decrementedStock = false;
    if (reward.stock !== null && reward.stock !== undefined) {
      const stockOpts = { new: true };
      if (session) stockOpts.session = session;
      const updatedReward = await Reward.findOneAndUpdate(
        { _id: reward._id, isActive: true, stock: { $gt: 0 } },
        { $inc: { stock: -1 } },
        stockOpts
      );
      if (!updatedReward) {
        throw new MoodCoinsError('This reward is currently out of stock', 409, 'OUT_OF_STOCK');
      }
      decrementedStock = true;
    }

    const walletOpts = { new: true };
    if (session) walletOpts.session = session;
    const updatedWallet = await MoodWallet.findOneAndUpdate(
      { userId, balance: { $gte: reward.coinCost } },
      {
        $inc: {
          balance: -reward.coinCost,
          lifetimeRedeemed: reward.coinCost,
        },
      },
      walletOpts
    );

    if (!updatedWallet) {
      if (!session && decrementedStock) {
        await Reward.findByIdAndUpdate(reward._id, { $inc: { stock: 1 } }).catch(() => {});
      }
      throw new MoodCoinsError(
        `Insufficient MoodCoins balance. Need ${reward.coinCost} MC.`,
        400,
        'INSUFFICIENT_BALANCE'
      );
    }

    const redemptionCode = `MC-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const txDoc = {
      userId,
      type: 'REDEEM',
      source: 'REWARD_REDEMPTION',
      amount: reward.coinCost,
      description: `Redeemed reward: ${reward.name}`,
      referenceId: `reward:${reward._id.toString()}`,
      idempotencyKey,
      rewardId: reward._id,
      metadata: {
        rewardName: reward.name,
        category: reward.category,
        rewardType: reward.rewardType,
        isDemo: reward.isDemo,
        redemptionCode,
      },
    };

    let transaction;
    try {
      if (session) {
        const [created] = await MoodTransaction.create([txDoc], { session });
        transaction = created;
      } else {
        transaction = await MoodTransaction.create(txDoc);
      }
    } catch (err) {
      if (!session) {
        await MoodWallet.findOneAndUpdate(
          { userId },
          {
            $inc: {
              balance: reward.coinCost,
              lifetimeRedeemed: -reward.coinCost,
            },
          }
        ).catch(() => {});
        if (decrementedStock) {
          await Reward.findByIdAndUpdate(reward._id, { $inc: { stock: 1 } }).catch(() => {});
        }
      }

      if (err && err.code === 11000) {
        throw new MoodCoinsError('Duplicate redemption prevented', 409, 'DUPLICATE_REDEMPTION');
      }
      throw err;
    }

    await syncUserTokenSummary(userId, updatedWallet, session);

    return {
      message: reward.isDemo
        ? `Demo reward "${reward.name}" redeemed (${redemptionCode}).`
        : `Reward "${reward.name}" redeemed successfully (${redemptionCode}).`,
      transaction,
      wallet: updatedWallet,
      reward,
    };
  });
}

module.exports = {
  REWARD_TIMEZONE,
  REWARD_RULES,
  VALID_GAME_TYPES,
  DEFAULT_REWARDS,
  MoodCoinsError,
  getServerDateKey,
  getServerDayRange,
  ensureWallet,
  ensureDefaultRewards,
  creditCoins,
  awardDailyJournal,
  awardWellnessGame,
  awardMeditation,
  awardRecommendationActivity,
  isRecommendationEligibleForReward,
  evaluateStreakMilestones,
  computeNextStreakMilestone,
  redeemReward,
};
