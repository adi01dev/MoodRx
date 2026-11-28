const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const User = require('../models/User');
const { ensureWallet, computeNextStreakMilestone } = require('../services/moodCoinsService');

// @route   GET api/plants/growth
// @desc    Get user's plant growth status and MoodCoins streak milestone progress
// @access  Private
router.get('/growth', auth, async (req, res) => {
    try {
        const [user, wallet] = await Promise.all([
            User.findById(req.user.id).select('streak'),
            ensureWallet(req.user.id),
        ]);

        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        const streakCount = user.streak?.count || 0;
        const claimedStreakMilestones = wallet.claimedStreakMilestones || [];
        const milestoneInfo = computeNextStreakMilestone(streakCount, claimedStreakMilestones);

        // Return the plant level, streak details, and MoodCoins milestone info
        res.json({
            plantLevel: user.streak?.plantLevel || 'sprout',
            streakCount,
            lastCheckIn: user.streak?.lastCheckIn || null,
            claimedStreakMilestones,
            ...milestoneInfo,
        });
    } catch (err) {
        console.error('Error fetching plant growth:', err);
        res.status(500).json({ message: 'Error fetching plant growth data' });
    }
});

module.exports = router;
