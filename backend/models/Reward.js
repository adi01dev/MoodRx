const mongoose = require('mongoose');

const RewardSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    slug: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    category: {
      type: String,
      enum: ['music', 'meditation', 'content', 'therapy', 'plant', 'other'],
      default: 'other',
    },
    coinCost: {
      type: Number,
      required: true,
      min: [1, 'Coin cost must be at least 1 MC'],
    },
    rewardType: {
      type: String,
      enum: ['digital', 'discount', 'session', 'demo'],
      default: 'demo',
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    stock: {
      type: Number,
      default: null,
      min: [0, 'Stock cannot be negative'],
    },
    isDemo: {
      type: Boolean,
      default: true,
    },
    imageUrl: {
      type: String,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

RewardSchema.index({ isActive: 1, coinCost: 1 });

// Backward-compatible virtual aliases for any legacy consumers
RewardSchema.virtual('title').get(function () {
  return this.name;
});

RewardSchema.virtual('tokenCost').get(function () {
  return this.coinCost;
});

RewardSchema.virtual('available').get(function () {
  return this.isActive;
});

module.exports = mongoose.model('Reward', RewardSchema);
