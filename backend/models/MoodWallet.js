const mongoose = require('mongoose');

const MoodWalletSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      index: true,
    },
    balance: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Wallet balance cannot be negative'],
    },
    lifetimeEarned: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Lifetime earned cannot be negative'],
    },
    lifetimeRedeemed: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Lifetime redeemed cannot be negative'],
    },
    claimedStreakMilestones: {
      type: [Number],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('MoodWallet', MoodWalletSchema);
