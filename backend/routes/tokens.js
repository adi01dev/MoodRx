const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const MoodTransaction = require('../models/MoodTransaction');
const { ensureWallet } = require('../services/moodCoinsService');

// @route   GET api/tokens
// @desc    Get user's MoodCoins transaction history (legacy compatibility route)
// @access  Private
router.get('/', auth, async (req, res) => {
  try {
    const transactions = await MoodTransaction.find({ userId: req.user.id })
      .sort({ createdAt: -1 });
    res.json(transactions);
  } catch (err) {
    console.error('Error fetching token history:', err);
    res.status(500).json({ message: 'Error fetching token history' });
  }
});

// @route   GET api/tokens/balance
// @desc    Get user's MoodCoins balance (legacy compatibility route)
// @access  Private
router.get('/balance', auth, async (req, res) => {
  try {
    const wallet = await ensureWallet(req.user.id);
    res.json({
      balance: wallet.balance,
      lifetime: wallet.lifetimeEarned,
      lifetimeRedeemed: wallet.lifetimeRedeemed,
    });
  } catch (err) {
    console.error('Error fetching token balance:', err);
    res.status(500).json({ message: 'Error fetching token balance' });
  }
});

// @route   POST api/tokens
// @desc    Disabled direct client-side token minting; use /api/rewards/earn instead
// @access  Private
router.post('/', auth, async (req, res) => {
  return res.status(403).json({
    message: 'Direct client token updates are disabled. Rewards are verified server-side via /api/rewards/earn.',
  });
});

module.exports = router;
