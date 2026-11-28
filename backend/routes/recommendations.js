
const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const Recommendation = require('../models/Recommendation');
const {
  isRecommendationEligibleForReward,
  awardRecommendationActivity,
} = require('../services/moodCoinsService');

// @route   GET api/recommendations
// @desc    Get user's recommendations
// @access  Private
router.get('/', auth, async (req, res) => {
  try {
    const recommendations = await Recommendation.find({ 
      user: req.user.id,
      // Only show recent recommendations (last 7 days)
      createdAt: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) }
    }).sort({ createdAt: -1 });
    
    res.json(recommendations);
  } catch (err) {
    console.error('Error fetching recommendations:', err);
    res.status(500).json({ message: 'Error fetching recommendations' });
  }
});

// @route   POST api/recommendations/feedback
// @desc    Submit feedback for a recommendation
// @access  Private
router.post('/feedback', auth, async (req, res) => {
  try {
    const { recommendationId, helpful } = req.body;
    
    // Update recommendation with feedback
    const recommendation = await Recommendation.findOneAndUpdate(
      { _id: recommendationId, user: req.user.id },
      { 
        'feedback.helpful': helpful,
        'feedback.timestamp': new Date()
      },
      { new: true }
    );
    
    if (!recommendation) {
      return res.status(404).json({ message: 'Recommendation not found' });
    }
    
    // Feedback no longer awards unverified tokens indiscriminately
    res.json(recommendation);
  } catch (err) {
    console.error('Error submitting feedback:', err);
    res.status(500).json({ message: 'Error submitting feedback' });
  }
});

// @route   PUT api/recommendations/:id/complete
// @desc    Mark recommendation as completed and award MoodCoins only for eligible wellness activities
// @access  Private
router.put('/:id/complete', auth, async (req, res) => {
  try {
    const existing = await Recommendation.findOne({
      _id: req.params.id,
      user: req.user.id,
    });

    if (!existing) {
      return res.status(404).json({ message: 'Recommendation not found' });
    }

    if (existing.isCompleted) {
      return res.json({
        recommendation: existing,
        moodCoins: {
          awarded: false,
          duplicate: true,
          amount: 0,
          reason: 'Recommendation already completed',
        },
      });
    }

    const recommendation = await Recommendation.findOneAndUpdate(
      { _id: req.params.id, user: req.user.id, isCompleted: false },
      { $set: { isCompleted: true } },
      { new: true }
    );

    if (!recommendation) {
      return res.status(409).json({ message: 'Recommendation already completed' });
    }

    let moodCoins = {
      awarded: false,
      duplicate: false,
      amount: 0,
      reason: 'Not an eligible wellness activity for MoodCoins',
    };

    if (isRecommendationEligibleForReward(recommendation)) {
      const rewardResult = await awardRecommendationActivity(req.user.id, recommendation);
      moodCoins = {
        awarded: rewardResult.awarded,
        duplicate: rewardResult.duplicate,
        amount: rewardResult.amount,
        balance: rewardResult.wallet?.balance ?? 0,
        reason: rewardResult.awarded
          ? 'Completed eligible wellness activity'
          : 'Daily activity reward already claimed today',
      };
    }

    res.json({
      recommendation,
      moodCoins,
      tokensAwarded: moodCoins.amount,
      newBalance: moodCoins.balance,
    });
  } catch (err) {
    console.error('Error marking recommendation as completed:', err);
    res.status(500).json({ message: 'Error marking recommendation as completed' });
  }
});

module.exports = router;
