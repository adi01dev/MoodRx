
const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const CheckIn = require('../models/CheckIn');
const User = require('../models/User');
const { storage } = require('../config/cloudinary');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const axios = require('axios');
const FormData = require('form-data'); // Ensure FormData is required in this scope if not already globally available or use 'form-data' package
const {
  getServerDateKey,
  evaluateStreakMilestones,
} = require('../services/moodCoinsService');

// Configure multer for audio uploads using Cloudinary
const upload = multer({
  storage: storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
  fileFilter: (req, file, cb) => {
    const fileTypes = /webm|mp3|wav|ogg/;
    const extname = fileTypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = fileTypes.test(file.mimetype);

    if (mimetype && extname) {
      return cb(null, true);
    } else {
      cb('Error: Audio files only!');
    }
  }
});

// @route   POST api/mood/analyze-voice
// @desc    Analyze voice recording
// @access  Private
router.post('/analyze-voice', auth, upload.single('audio'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No audio file uploaded' });
    }

    const audioUrl = req.file.path;
    console.log('Audio uploaded to Cloudinary:', audioUrl);

    // Call Python AI service to analyze audio
    // Fetch the audio file from Cloudinary as a buffer
    const audioResponse = await axios.get(audioUrl, { responseType: 'arraybuffer' });
    const audioBuffer = Buffer.from(audioResponse.data);

    console.log('Downloaded audio from Cloudinary, size:', audioBuffer.length);

    const formData = new FormData();
    formData.append('audio', audioBuffer, {
      filename: req.file.originalname,
      contentType: req.file.mimetype,
      knownLength: audioBuffer.length
    });

    const response = await axios.post(`${process.env.AI_SERVICE_URL}/analyze-voice`, formData, {
      headers: {
        ...formData.getHeaders(),
        'Authorization': req.header('Authorization'),
        'Content-Length': formData.getLengthSync()
      },
      maxBodyLength: Infinity,
      maxContentLength: Infinity
    });

    res.json(response.data);
  } catch (err) {
    console.error('Error analyzing voice:', err.message);
    if (err.response) {
      console.error('AI Service Error Response:', err.response.data);
      console.error('AI Service Error Status:', err.response.status);
    }
    res.status(500).json({ message: 'Error analyzing voice recording', details: err.response?.data || err.message });
  }
});

// @route   POST api/mood/analyze-text
// @desc    Analyze text sentiment
// @access  Private
router.post('/analyze-text', auth, async (req, res) => {
  try {
    const { text } = req.body;

    if (!text) {
      return res.status(400).json({ message: 'Text is required' });
    }

    // Call Python AI service to analyze text
    const response = await axios.post(`${process.env.AI_SERVICE_URL}/analyze-text`,
      { text },
      { headers: { 'Authorization': req.header('Authorization') } }
    );

    res.json(response.data);
  } catch (err) {
    console.error('Error analyzing text:', err.message);
    if (err.response) {
      console.error('AI Service Error Response:', err.response.data);
      console.error('AI Service Error Status:', err.response.status);
    }
    res.status(500).json({ message: 'Error analyzing text', details: err.response?.data || err.message });
  }
});

// @route   POST api/mood/check-in
// @desc    Save mood check-in
// @access  Private
router.post('/check-in', auth, async (req, res) => {
  try {
    let {
      mood,
      moodScore,
      energyLevel,
      emotionalState,
      detectedEmotions,
      sentimentScore,
      method,
      text
    } = req.body;

    // Defensive programming: Ensure scores are within valid range (1-10)
    // This handles cases where AI service might return 0 or invalid numbers
    moodScore = Math.max(1, Math.min(10, parseInt(moodScore) || 5));
    energyLevel = Math.max(1, Math.min(10, parseInt(energyLevel) || 5));

    // Create new check-in
    const newCheckIn = new CheckIn({
      user: req.user.id,
      mood,
      moodScore,
      energyLevel,
      emotionalState,
      detectedEmotions,
      sentimentScore,
      method,
      text: text || null
    });

    // Save check-in
    const checkIn = await newCheckIn.save();

    // Update user streak using consistent server-side date policy
    const user = await User.findById(req.user.id);
    const now = new Date();

    if (!user.streak || !user.streak.lastCheckIn) {
      user.streak = {
        count: 1,
        lastCheckIn: now,
        plantLevel: 'sprout',
      };
    } else {
      const lastDateKey = getServerDateKey(new Date(user.streak.lastCheckIn));
      const todayDateKey = getServerDateKey(now);

      const lastMidnightUtc = new Date(`${lastDateKey}T00:00:00.000Z`);
      const todayMidnightUtc = new Date(`${todayDateKey}T00:00:00.000Z`);
      const diffDays = Math.round((todayMidnightUtc - lastMidnightUtc) / (1000 * 60 * 60 * 24));

      if (diffDays === 0) {
        // Already checked in today, don't increment streak
      } else if (diffDays === 1) {
        // Consecutive day, increment streak
        user.streak.count += 1;
        user.streak.lastCheckIn = now;

        // Update plant level based on streak count
        if (user.streak.count >= 14) {
          user.streak.plantLevel = 'tree';
        } else if (user.streak.count >= 7) {
          user.streak.plantLevel = 'flower';
        } else if (user.streak.count >= 3) {
          user.streak.plantLevel = 'leaf';
        } else {
          user.streak.plantLevel = 'sprout';
        }
      } else {
        // Streak broken: reset streak to 1, never remove previously earned MoodCoins
        user.streak.count = 1;
        user.streak.lastCheckIn = now;
        user.streak.plantLevel = 'sprout';
      }
    }

    await user.save();

    // Evaluate MoodCoins 5-day (25 MC) and 10-day (50 MC) streak milestones
    const { awardedMilestones, wallet } = await evaluateStreakMilestones(
      req.user.id,
      user.streak.count
    );
    const totalBonusCoins = awardedMilestones.reduce((sum, item) => sum + item.amount, 0);

    // Request personalized recommendations based on mood analysis
    if (process.env.AI_SERVICE_URL) {
      axios.post(`${process.env.AI_SERVICE_URL}/generate-recommendations`, {
        userId: req.user.id,
        mood,
        moodScore,
        energyLevel,
        emotionalState,
        detectedEmotions
      }, {
        headers: { 'Authorization': req.header('Authorization') }
      }).catch(err => console.error('Error generating recommendations:', err));
    }

    res.json({
      checkIn,
      streak: user.streak,
      moodCoinsAwarded: awardedMilestones.length > 0 ? {
        amount: totalBonusCoins,
        milestones: awardedMilestones,
        newBalance: wallet.balance,
      } : null,
      tokensAwarded: awardedMilestones.length > 0 ? {
        amount: totalBonusCoins,
        reason: awardedMilestones.map(m => m.description).join(', '),
        newBalance: wallet.balance,
      } : null
    });
  } catch (err) {
    console.error('Error saving check-in:', err);
    res.status(500).json({
      message: 'Error saving check-in',
      details: err.message, // Return the exact error message (e.g., validation failed)
      validation: err.errors // Return validation structure if it's a Mongoose error
    });
  }
});

// @route   GET api/mood/history
// @desc    Get user's mood history
// @access  Private
router.get('/history', auth, async (req, res) => {
  try {
    const checkIns = await CheckIn.find({ user: req.user.id })
      .sort({ createdAt: -1 });

    res.json(checkIns);
  } catch (err) {
    console.error('Error fetching mood history:', err);
    res.status(500).json({ message: 'Error fetching mood history' });
  }
});

module.exports = router;
