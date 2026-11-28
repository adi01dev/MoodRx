
const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const CheckIn = require('../models/CheckIn');
const Journal = require('../models/Journal');
const User = require('../models/User');
const { ensureWallet, computeNextStreakMilestone } = require('../services/moodCoinsService');

// @route   GET api/dashboard/stats
// @desc    Get dashboard statistics
// @access  Private
router.get('/stats', auth, async (req, res) => {
  try {
    // Get user data for streak info and MoodWallet balance
    const [user, wallet, totalCheckIns, lastCheckIn, completedJournals] = await Promise.all([
      User.findById(req.user.id),
      ensureWallet(req.user.id),
      CheckIn.countDocuments({ user: req.user.id }),
      CheckIn.findOne({ user: req.user.id }).sort({ createdAt: -1 }),
      Journal.countDocuments({ user: req.user.id }),
    ]);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const streakCount = user.streak?.count || 0;
    const milestoneInfo = computeNextStreakMilestone(
      streakCount,
      wallet.claimedStreakMilestones || []
    );

    const stats = {
      streakCount,
      totalCheckIns,
      lastCheckIn: lastCheckIn ? lastCheckIn.createdAt : null,
      currentMood: lastCheckIn ? lastCheckIn.mood : null,
      completedJournals,
      tokenBalance: wallet.balance,
      moodCoins: {
        balance: wallet.balance,
        lifetimeEarned: wallet.lifetimeEarned,
        lifetimeRedeemed: wallet.lifetimeRedeemed,
        claimedStreakMilestones: wallet.claimedStreakMilestones || [],
        ...milestoneInfo,
      },
    };

    res.json(stats);
  } catch (err) {
    console.error('Error fetching dashboard stats:', err);
    res.status(500).json({ message: 'Error fetching dashboard stats' });
  }
});

module.exports = router;
