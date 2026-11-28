const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');

const app = require('../server');
const User = require('../models/User');
const Journal = require('../models/Journal');
const Recommendation = require('../models/Recommendation');
const MoodWallet = require('../models/MoodWallet');
const MoodTransaction = require('../models/MoodTransaction');
const Reward = require('../models/Reward');
const { ensureDefaultRewards } = require('../services/moodCoinsService');

const JWT_SECRET = process.env.JWT_SECRET || 'moodrx_default_jwt_secret_key_2026';
const MONGO_URI = process.env.TEST_MONGO_URI || process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/moodrx_test';

let server;
let baseUrl;

function signToken(userId) {
  return jwt.sign({ user: { id: userId.toString() } }, JWT_SECRET, { expiresIn: '1h' });
}

async function apiRequest(method, path, { token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }

  return { status: response.status, data };
}

async function createUser(email, streakCount = 0) {
  const user = await User.create({
    name: 'Test User',
    email,
    password: 'password123',
    role: 'student',
    streak: {
      count: streakCount,
      lastCheckIn: streakCount > 0 ? new Date() : null,
      plantLevel: streakCount >= 7 ? 'flower' : streakCount >= 3 ? 'leaf' : 'sprout',
    },
  });
  return { user, token: signToken(user._id) };
}

describe('MoodCoins Reward & Redemption System', () => {
  before(async () => {
    await mongoose.connect(MONGO_URI);
    await Promise.all([
      User.syncIndexes(),
      MoodWallet.syncIndexes(),
      MoodTransaction.syncIndexes(),
      Reward.syncIndexes(),
    ]);
    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      Journal.deleteMany({}),
      Recommendation.deleteMany({}),
      MoodWallet.deleteMany({}),
      MoodTransaction.deleteMany({}),
      Reward.deleteMany({}),
    ]);
    await ensureDefaultRewards();
  });

  it('1. creates a new user wallet automatically with zero balances', async () => {
    const { user, token } = await createUser('wallet1@example.com');

    const res = await apiRequest('GET', '/api/rewards/wallet', { token });
    assert.equal(res.status, 200);
    assert.equal(String(res.data.userId), String(user._id));
    assert.equal(res.data.balance, 0);
    assert.equal(res.data.lifetimeEarned, 0);
    assert.equal(res.data.lifetimeRedeemed, 0);
  });

  it('2 & 3. awards 5 MC on daily journal creation, prevents duplicate same-day reward, and keeps journal content out of transaction logs', async () => {
    const { user, token } = await createUser('journal@example.com');

    const secretText = 'Very private anxiety disclosure that must never appear in transactions';
    const first = await apiRequest('POST', '/api/journal', {
      token,
      body: { title: 'Private Reflection', content: secretText },
    });

    assert.equal(first.status, 200);
    assert.equal(first.data.moodCoins.awarded, true);
    assert.equal(first.data.moodCoins.amount, 5);
    assert.equal(first.data.moodCoins.balance, 5);

    const second = await apiRequest('POST', '/api/journal', {
      token,
      body: { title: 'Second Entry Same Day', content: 'Another reflection' },
    });

    assert.equal(second.status, 200);
    assert.equal(second.data.moodCoins.awarded, false);
    assert.equal(second.data.moodCoins.duplicate, true);
    assert.equal(second.data.moodCoins.balance, 5);

    // Also test POST /api/rewards/earn duplicate prevention & client amount rejection
    const spoofRes = await apiRequest('POST', '/api/rewards/earn', {
      token,
      body: { activityType: 'JOURNAL_DAILY', amount: 500 },
    });
    assert.equal(spoofRes.status, 400);

    const dupEarn = await apiRequest('POST', '/api/rewards/earn', {
      token,
      body: { activityType: 'JOURNAL_DAILY' },
    });
    assert.equal(dupEarn.status, 200);
    assert.equal(dupEarn.data.awarded, false);

    const txs = await MoodTransaction.find({ userId: user._id }).lean();
    assert.equal(txs.length, 1);
    assert.equal(txs[0].amount, 5);
    assert.equal(txs[0].source, 'JOURNAL_DAILY');
    assert.ok(!JSON.stringify(txs[0]).includes(secretText));
    assert.ok(!JSON.stringify(txs[0]).includes('Private Reflection'));
  });

  it('4 & 5. awards 25 MC at 5-day streak and 50 MC at 10-day streak once, never removing coins on broken streaks', async () => {
    const { user, token } = await createUser('streak@example.com', 4);
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    user.streak.lastCheckIn = yesterday;
    await user.save();

    // Check-in #5 -> streak becomes 5 -> +25 MC
    const day5 = await apiRequest('POST', '/api/mood/check-in', {
      token,
      body: {
        mood: 'neutral',
        moodScore: 6,
        energyLevel: 6,
        emotionalState: 'calm',
        detectedEmotions: ['calm'],
        sentimentScore: 0.2,
        method: 'text',
        text: 'Feeling steady today',
      },
    });
    assert.equal(day5.status, 200);
    assert.equal(day5.data.streak.count, 5);
    assert.equal(day5.data.moodCoinsAwarded.amount, 25);
    assert.equal(day5.data.moodCoinsAwarded.newBalance, 25);

    // Break streak (simulate gap of 3 days), coins must remain 25 MC
    await User.findByIdAndUpdate(user._id, {
      $set: { 'streak.lastCheckIn': new Date(Date.now() - 3 * 24 * 60 * 60 * 1000) },
    });
    const broken = await apiRequest('POST', '/api/mood/check-in', {
      token,
      body: {
        mood: 'neutral',
        moodScore: 5,
        energyLevel: 5,
        emotionalState: 'neutral',
        detectedEmotions: ['neutral'],
        sentimentScore: 0,
        method: 'text',
        text: 'Back again',
      },
    });
    assert.equal(broken.status, 200);
    assert.equal(broken.data.streak.count, 1);
    assert.equal(broken.data.moodCoinsAwarded, null);

    // Reach streak 5 again -> should NOT re-award 25 MC
    await User.findByIdAndUpdate(user._id, {
      $set: {
        'streak.count': 4,
        'streak.lastCheckIn': new Date(Date.now() - 24 * 60 * 60 * 1000),
      },
    });
    const secondDay5 = await apiRequest('POST', '/api/mood/check-in', {
      token,
      body: {
        mood: 'happy',
        moodScore: 8,
        energyLevel: 7,
        emotionalState: 'joy',
        detectedEmotions: ['joy'],
        sentimentScore: 0.8,
        method: 'text',
        text: 'Day 5 again',
      },
    });
    assert.equal(secondDay5.status, 200);
    assert.equal(secondDay5.data.streak.count, 5);
    assert.equal(secondDay5.data.moodCoinsAwarded, null);

    // Reach streak 10 -> +50 MC
    await User.findByIdAndUpdate(user._id, {
      $set: {
        'streak.count': 9,
        'streak.lastCheckIn': new Date(Date.now() - 24 * 60 * 60 * 1000),
      },
    });
    const day10 = await apiRequest('POST', '/api/mood/check-in', {
      token,
      body: {
        mood: 'happy',
        moodScore: 9,
        energyLevel: 8,
        emotionalState: 'joy',
        detectedEmotions: ['joy'],
        sentimentScore: 0.9,
        method: 'text',
        text: 'Day 10!',
      },
    });
    assert.equal(day10.status, 200);
    assert.equal(day10.data.streak.count, 10);
    assert.equal(day10.data.moodCoinsAwarded.amount, 50);
    assert.equal(day10.data.moodCoinsAwarded.newBalance, 75);
  });

  it('6. awards 10 MC for wellness game completion once per day and blocks legacy /api/tokens minting', async () => {
    const { token } = await createUser('game@example.com');

    const legacySpoof = await apiRequest('POST', '/api/tokens', {
      token,
      body: { amount: 999, type: 'earned', source: 'admin', description: 'Hack' },
    });
    assert.equal(legacySpoof.status, 403);

    const game1 = await apiRequest('POST', '/api/rewards/earn', {
      token,
      body: { activityType: 'WELLNESS_GAME', gameType: 'breathing', completed: true },
    });
    assert.equal(game1.status, 200);
    assert.equal(game1.data.awarded, true);
    assert.equal(game1.data.amount, 10);
    assert.equal(game1.data.wallet.balance, 10);

    const game2 = await apiRequest('POST', '/api/rewards/earn', {
      token,
      body: { activityType: 'WELLNESS_GAME', gameType: 'memory', completed: true },
    });
    assert.equal(game2.status, 200);
    assert.equal(game2.data.awarded, false);
    assert.equal(game2.data.wallet.balance, 10);
  });

  it('7, 8, 9 & 12. enforces insufficient balance, performs successful redemption, prevents duplicate redemption, and keeps ledger consistent', async () => {
    const { user, token } = await createUser('redeem@example.com', 9);
    user.streak.lastCheckIn = new Date(Date.now() - 24 * 60 * 60 * 1000);
    await user.save();

    // Reach 10-day streak -> earns 25 + 50 = 75 MC
    await apiRequest('POST', '/api/mood/check-in', {
      token,
      body: {
        mood: 'happy',
        moodScore: 8,
        energyLevel: 8,
        emotionalState: 'joy',
        detectedEmotions: ['joy'],
        sentimentScore: 0.7,
        method: 'text',
        text: 'Ten days!',
      },
    });

    const catalogRes = await apiRequest('GET', '/api/rewards/catalog', { token });
    assert.equal(catalogRes.status, 200);
    assert.equal(catalogRes.data.rewards.length, 5);

    const playlist = catalogRes.data.rewards.find((r) => r.coinCost === 30);
    const therapyDiscount = catalogRes.data.rewards.find((r) => r.coinCost === 200);

    // 7. Insufficient balance (75 < 200)
    const insufficient = await apiRequest('POST', '/api/rewards/redeem', {
      token,
      body: { rewardId: therapyDiscount._id },
    });
    assert.equal(insufficient.status, 400);
    assert.equal(insufficient.data.code, 'INSUFFICIENT_BALANCE');

    // 8. Successful redemption (30 MC)
    const redeemOk = await apiRequest('POST', '/api/rewards/redeem', {
      token,
      body: { rewardId: playlist._id, idempotencyKey: 'req-1' },
    });
    assert.equal(redeemOk.status, 200);
    assert.equal(redeemOk.data.wallet.balance, 45);
    assert.equal(redeemOk.data.wallet.lifetimeEarned, 75);
    assert.equal(redeemOk.data.wallet.lifetimeRedeemed, 30);

    // 9. Duplicate redemption prevention
    const redeemDup = await apiRequest('POST', '/api/rewards/redeem', {
      token,
      body: { rewardId: playlist._id, idempotencyKey: 'req-2' },
    });
    assert.equal(redeemDup.status, 409);

    const redemptionsRes = await apiRequest('GET', '/api/rewards/redemptions', { token });
    assert.equal(redemptionsRes.status, 200);
    assert.equal(redemptionsRes.data.redemptions.length, 1);

    // 12. Ledger consistency check
    const txRes = await apiRequest('GET', '/api/rewards/transactions', { token });
    const walletRes = await apiRequest('GET', '/api/rewards/wallet', { token });
    const earnedSum = txRes.data.transactions
      .filter((t) => t.type === 'EARN')
      .reduce((acc, t) => acc + t.amount, 0);
    const redeemedSum = txRes.data.transactions
      .filter((t) => t.type === 'REDEEM')
      .reduce((acc, t) => acc + t.amount, 0);

    assert.equal(earnedSum, walletRes.data.lifetimeEarned);
    assert.equal(redeemedSum, walletRes.data.lifetimeRedeemed);
    assert.equal(earnedSum - redeemedSum, walletRes.data.balance);
  });

  it('10. prevents unauthorized wallet access', async () => {
    const noToken = await apiRequest('GET', '/api/rewards/wallet');
    assert.equal(noToken.status, 401);

    const invalidToken = await apiRequest('GET', '/api/rewards/transactions', {
      token: 'invalid.jwt.token',
    });
    assert.equal(invalidToken.status, 401);
  });

  it('11. handles concurrent redemption requests atomically without negative balance or double spend', async () => {
    const { user, token } = await createUser('concurrent@example.com');
    await MoodWallet.create({
      userId: user._id,
      balance: 50,
      lifetimeEarned: 50,
      lifetimeRedeemed: 0,
    });

    const catalogRes = await apiRequest('GET', '/api/rewards/catalog', { token });
    const reward30 = catalogRes.data.rewards.find((r) => r.coinCost === 30);
    const reward50 = catalogRes.data.rewards.find((r) => r.coinCost === 50);

    // Two concurrent redemptions: balance is 50, costs are 30 and 50 -> at most 1 can succeed!
    const [resA, resB] = await Promise.all([
      apiRequest('POST', '/api/rewards/redeem', {
        token,
        body: { rewardId: reward30._id, idempotencyKey: 'conc-a' },
      }),
      apiRequest('POST', '/api/rewards/redeem', {
        token,
        body: { rewardId: reward50._id, idempotencyKey: 'conc-b' },
      }),
    ]);

    const successes = [resA, resB].filter((r) => r.status === 200);
    assert.equal(successes.length, 1);

    const walletRes = await apiRequest('GET', '/api/rewards/wallet', { token });
    assert.ok(walletRes.data.balance >= 0);

    const txRes = await apiRequest('GET', '/api/rewards/transactions', { token });
    assert.equal(txRes.data.transactions.length, 1);
    assert.equal(walletRes.data.lifetimeRedeemed, txRes.data.transactions[0].amount);
  });

  it('rewards only eligible wellness recommendation completions and blocks duplicate completion', async () => {
    const { user, token } = await createUser('recs@example.com');

    const videoRec = await Recommendation.create({
      user: user._id,
      type: 'video',
      title: 'Funny Animal Compilations',
      description: 'Cute and funny animal videos to keep you smiling',
    });

    const activityRec = await Recommendation.create({
      user: user._id,
      type: 'activity',
      title: '5-4-3-2-1 Grounding Exercise',
      description: 'Mindful grounding practice to reduce stress',
    });

    const nonEligible = await apiRequest('PUT', `/api/recommendations/${videoRec._id}/complete`, { token });
    assert.equal(nonEligible.status, 200);
    assert.equal(nonEligible.data.moodCoins.awarded, false);

    const eligible = await apiRequest('PUT', `/api/recommendations/${activityRec._id}/complete`, { token });
    assert.equal(eligible.status, 200);
    assert.equal(eligible.data.moodCoins.awarded, true);
    assert.equal(eligible.data.moodCoins.amount, 5);

    const dupComplete = await apiRequest('PUT', `/api/recommendations/${activityRec._id}/complete`, { token });
    assert.equal(dupComplete.status, 200);
    assert.equal(dupComplete.data.moodCoins.awarded, false);
  });
});
