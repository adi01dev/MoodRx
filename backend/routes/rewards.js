const express = require('express');
const mongoose = require('mongoose');
const { body, query, validationResult } = require('express-validator');
const auth = require('../middleware/auth');
const Journal = require('../models/Journal');
const Recommendation = require('../models/Recommendation');
const User = require('../models/User');
const MoodTransaction = require('../models/MoodTransaction');
const Reward = require('../models/Reward');
const {
  REWARD_TIMEZONE,
  VALID_GAME_TYPES,
  MoodCoinsError,
  getServerDayRange,
  ensureWallet,
  ensureDefaultRewards,
  awardDailyJournal,
  awardWellnessGame,
  awardRecommendationActivity,
  isRecommendationEligibleForReward,
  evaluateStreakMilestones,
  computeNextStreakMilestone,
  redeemReward,
} = require('../services/moodCoinsService');

const router = express.Router();

function handleError(res, err, fallbackMessage) {
  if (err instanceof MoodCoinsError) {
    return res.status(err.statusCode).json({
      message: err.message,
      code: err.code,
    });
  }
  console.error(fallbackMessage, err);
  return res.status(500).json({ message: fallbackMessage });
}

// @route   GET /api/rewards/wallet
// @desc    Get authenticated user's MoodCoins wallet balance and streak milestone progress
// @access  Private
router.get('/wallet', auth, async (req, res) => {
  try {
    const [wallet, user] = await Promise.all([
      ensureWallet(req.user.id),
      User.findById(req.user.id).select('streak'),
    ]);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const streakCount = user.streak?.count || 0;
    const claimedStreakMilestones = wallet.claimedStreakMilestones || [];
    const milestoneInfo = computeNextStreakMilestone(streakCount, claimedStreakMilestones);

    return res.json({
      userId: wallet.userId,
      balance: wallet.balance,
      lifetimeEarned: wallet.lifetimeEarned,
      lifetimeRedeemed: wallet.lifetimeRedeemed,
      claimedStreakMilestones,
      createdAt: wallet.createdAt,
      updatedAt: wallet.updatedAt,
      timezone: REWARD_TIMEZONE,
      streak: {
        count: streakCount,
        plantLevel: user.streak?.plantLevel || 'none',
        lastCheckIn: user.streak?.lastCheckIn || null,
        ...milestoneInfo,
      },
      wallet: {
        userId: wallet.userId,
        balance: wallet.balance,
        lifetimeEarned: wallet.lifetimeEarned,
        lifetimeRedeemed: wallet.lifetimeRedeemed,
        claimedStreakMilestones,
        createdAt: wallet.createdAt,
        updatedAt: wallet.updatedAt,
      },
    });
  } catch (err) {
    return handleError(res, err, 'Error fetching MoodCoins wallet');
  }
});

// @route   GET /api/rewards/transactions
// @desc    Get authenticated user's MoodCoins transaction history
// @access  Private
router.get(
  '/transactions',
  auth,
  [
    query('type').optional().isIn(['EARN', 'REDEEM']),
    query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
    query('page').optional().isInt({ min: 1 }).toInt(),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ message: 'Invalid query parameters', errors: errors.array() });
    }

    try {
      const limit = req.query.limit || 50;
      const page = req.query.page || 1;
      const skip = (page - 1) * limit;

      const filter = { userId: req.user.id };
      if (req.query.type) {
        filter.type = req.query.type;
      }

      const [transactions, total] = await Promise.all([
        MoodTransaction.find(filter)
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .lean(),
        MoodTransaction.countDocuments(filter),
      ]);

      return res.json({
        transactions,
        total,
        page,
        limit,
      });
    } catch (err) {
      return handleError(res, err, 'Error fetching reward transactions');
    }
  }
);

// @route   GET /api/rewards/catalog
// @desc    Get available MoodCoins rewards catalog
// @access  Private
router.get('/catalog', auth, async (req, res) => {
  try {
    await ensureDefaultRewards();

    const [rewards, userRedemptions] = await Promise.all([
      Reward.find({ isActive: true }).sort({ coinCost: 1 }),
      MoodTransaction.find({
        userId: req.user.id,
        type: 'REDEEM',
        rewardId: { $exists: true },
      })
        .select('rewardId createdAt metadata')
        .lean(),
    ]);

    const redemptionMap = new Map(
      userRedemptions.map((r) => [String(r.rewardId), r])
    );

    const enrichedRewards = rewards.map((reward) => {
      const obj = reward.toJSON();
      const existing = redemptionMap.get(String(reward._id));
      return {
        ...obj,
        alreadyRedeemed: Boolean(existing),
        redeemedAt: existing ? existing.createdAt : null,
        redemptionCode: existing?.metadata?.redemptionCode || null,
      };
    });

    return res.json({ rewards: enrichedRewards });
  } catch (err) {
    return handleError(res, err, 'Error fetching rewards catalog');
  }
});

// @route   POST /api/rewards/earn
// @desc    Server-verified MoodCoins earning endpoint
// @access  Private
router.post(
  '/earn',
  auth,
  [
    body('activityType')
      .isIn([
        'JOURNAL_DAILY',
        'WELLNESS_GAME',
        'MEDITATION',
        'RECOMMENDATION_ACTIVITY',
        'STREAK_CHECK',
      ])
      .withMessage('Valid activityType is required'),
    body('gameType').optional().isIn(VALID_GAME_TYPES).withMessage('Invalid gameType'),
    body('recommendationId')
      .optional()
      .custom((val) => mongoose.Types.ObjectId.isValid(val))
      .withMessage('Invalid recommendationId'),
  ],
  async (req, res) => {
    if (
      req.body.amount !== undefined ||
      req.body.coins !== undefined ||
      req.body.balance !== undefined ||
      req.body.userId !== undefined
    ) {
      return res.status(400).json({
        message: 'Coin amounts, balances, and userId cannot be supplied by the client',
        code: 'CLIENT_AMOUNT_FORBIDDEN',
      });
    }

    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ message: 'Validation failed', errors: errors.array() });
    }

    const { activityType, gameType, recommendationId, completed } = req.body;

    try {
      if (activityType === 'JOURNAL_DAILY') {
        const { start, end } = getServerDayRange();
        const todaysJournal = await Journal.findOne({
          user: req.user.id,
          createdAt: { $gte: start, $lte: end },
        }).select('_id createdAt');

        if (!todaysJournal) {
          return res.status(400).json({
            message: 'No journal entry verified for today',
            code: 'ACTIVITY_NOT_VERIFIED',
          });
        }

        const result = await awardDailyJournal(req.user.id);
        return res.json({
          awarded: result.awarded,
          duplicate: result.duplicate,
          amount: result.amount,
          transaction: result.transaction,
          wallet: result.wallet,
          message: result.awarded
            ? 'Earned 5 MC for daily journal completion'
            : 'Daily journal reward already claimed today',
        });
      }

      if (activityType === 'WELLNESS_GAME') {
        if (!gameType || completed !== true) {
          return res.status(400).json({
            message: 'Completed gameType is required to verify wellness game completion',
            code: 'GAME_COMPLETION_NOT_VERIFIED',
          });
        }

        const result = await awardWellnessGame(req.user.id, gameType);
        return res.json({
          awarded: result.awarded,
          duplicate: result.duplicate,
          amount: result.amount,
          transaction: result.transaction,
          wallet: result.wallet,
          message: result.awarded
            ? `Earned 10 MC for completing the ${gameType} wellness game`
            : 'Daily wellness game reward already claimed today',
        });
      }

      if (activityType === 'MEDITATION' || activityType === 'RECOMMENDATION_ACTIVITY') {
        if (!recommendationId) {
          return res.status(400).json({
            message: 'Verified completed meditation/activity recommendationId is required',
            code: 'ACTIVITY_NOT_VERIFIED',
          });
        }

        const recommendation = await Recommendation.findOne({
          _id: recommendationId,
          user: req.user.id,
        });

        if (!recommendation || !recommendation.isCompleted) {
          return res.status(400).json({
            message: 'Completed activity recommendation not found',
            code: 'ACTIVITY_NOT_VERIFIED',
          });
        }

        if (!isRecommendationEligibleForReward(recommendation)) {
          return res.status(400).json({
            message: 'This recommendation is not an eligible wellness activity for MoodCoins',
            code: 'INELIGIBLE_ACTIVITY',
          });
        }

        const result = await awardRecommendationActivity(req.user.id, recommendation);
        return res.json({
          awarded: result.awarded,
          duplicate: result.duplicate,
          amount: result.amount,
          transaction: result.transaction,
          wallet: result.wallet,
          message: result.awarded
            ? `Earned ${result.amount} MC for completing your wellness activity`
            : 'Daily activity reward already claimed today',
        });
      }

      if (activityType === 'STREAK_CHECK') {
        const user = await User.findById(req.user.id).select('streak');
        if (!user) {
          return res.status(404).json({ message: 'User not found' });
        }

        const streakCount = user.streak?.count || 0;
        const { awardedMilestones, wallet } = await evaluateStreakMilestones(
          req.user.id,
          streakCount
        );

        const totalAwarded = awardedMilestones.reduce((sum, item) => sum + item.amount, 0);
        return res.json({
          awarded: awardedMilestones.length > 0,
          duplicate: awardedMilestones.length === 0,
          amount: totalAwarded,
          awardedMilestones,
          wallet,
          message:
            awardedMilestones.length > 0
              ? `Earned ${totalAwarded} bonus MC for your streak milestone`
              : 'No new streak milestones eligible right now',
        });
      }

      return res.status(400).json({ message: 'Unsupported activityType' });
    } catch (err) {
      return handleError(res, err, 'Error processing activity reward');
    }
  }
);

// @route   POST /api/rewards/redeem
// @desc    Redeem an eligible reward using MoodCoins atomically
// @access  Private
router.post(
  '/redeem',
  auth,
  [
    body('rewardId')
      .notEmpty()
      .withMessage('rewardId is required')
      .custom((val) => mongoose.Types.ObjectId.isValid(val))
      .withMessage('Valid rewardId is required'),
    body('idempotencyKey').optional().isString().isLength({ min: 1, max: 120 }),
  ],
  async (req, res) => {
    if (
      req.body.coinCost !== undefined ||
      req.body.amount !== undefined ||
      req.body.balance !== undefined ||
      req.body.userId !== undefined
    ) {
      return res.status(400).json({
        message: 'Pricing, balance, and userId cannot be supplied by the client',
        code: 'CLIENT_PRICE_FORBIDDEN',
      });
    }

    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ message: 'Validation failed', errors: errors.array() });
    }

    try {
      const result = await redeemReward({
        userId: req.user.id,
        rewardId: req.body.rewardId,
        clientIdempotencyKey: req.body.idempotencyKey || null,
      });

      return res.json({
        message: result.message,
        transaction: result.transaction,
        wallet: result.wallet,
        reward: result.reward,
      });
    } catch (err) {
      return handleError(res, err, 'Error redeeming reward');
    }
  }
);

// @route   GET /api/rewards/redemptions
// @desc    Get authenticated user's reward redemption history
// @access  Private
router.get('/redemptions', auth, async (req, res) => {
  try {
    const redemptions = await MoodTransaction.find({
      userId: req.user.id,
      type: 'REDEEM',
    })
      .populate('rewardId', 'name description category coinCost rewardType isDemo')
      .sort({ createdAt: -1 })
      .lean();

    return res.json({ redemptions });
  } catch (err) {
    return handleError(res, err, 'Error fetching redemption history');
  }
});

module.exports = router;
