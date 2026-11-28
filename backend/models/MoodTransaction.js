const mongoose = require('mongoose');

const MoodTransactionSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  },
  type: {
    type: String,
    enum: ['EARN', 'REDEEM'],
    required: true,
  },
  source: {
    type: String,
    enum: [
      'JOURNAL_DAILY',
      'MEDITATION',
      'WELLNESS_GAME',
      'STREAK_5_DAY',
      'STREAK_10_DAY',
      'RECOMMENDATION_ACTIVITY',
      'REWARD_REDEMPTION',
    ],
    required: true,
  },
  amount: {
    type: Number,
    required: true,
    min: [1, 'Transaction amount must be at least 1 MC'],
  },
  description: {
    type: String,
    required: true,
    trim: true,
    maxlength: 240,
  },
  referenceId: {
    type: String,
    required: true,
    trim: true,
  },
  idempotencyKey: {
    type: String,
    required: true,
    trim: true,
  },
  rewardId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Reward',
  },
  metadata: {
    type: mongoose.Schema.Types.Mixed,
    default: {},
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

MoodTransactionSchema.index({ userId: 1, createdAt: -1 });
MoodTransactionSchema.index({ userId: 1, type: 1, createdAt: -1 });
MoodTransactionSchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true });
MoodTransactionSchema.index(
  { userId: 1, rewardId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      type: 'REDEEM',
      rewardId: { $exists: true },
    },
  }
);

module.exports = mongoose.model('MoodTransaction', MoodTransactionSchema);
