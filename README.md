# ðŸŒ± Mental Health Mirror

A comprehensive **mental health platform** that helps users track their emotional well-being through **voice analysis**, **personalized recommendations**, and **community support**. ðŸ’™

---

## ðŸŒ Live Deployment

Experience the deployed application:

- ðŸŽ¨ **Frontend:** https://mood-rx-zij5.vercel.app/
- âš™ï¸ **Backend API:** https://moodrx-backend.onrender.com
- ðŸ¤– **AI Service:** https://adi01dev-moodrx-ai.hf.space

---

## ðŸ“‚ Project Structure
The project consists of two main components:

- ðŸŽ¨ **Frontend** â†’ React.js + Tailwind CSS
- âš™ï¸ **Backend** â†’ Node.js + Express + MongoDB
- ðŸ¤– **AI Service** â†’ Python FastAPI with NLP + Audio Analysis

---

## âœ¨ Features
- ðŸŽ¤ **Voice-based Mood Check-ins** â†’ Speak about your mood & let AI analyze emotions
- ðŸ“ **Text-based Mood Check-ins** â†’ Journal your feelings in text form
- ðŸŒ¿ **Plant Growth Tracker** â†’ Gamified streak system where your plant grows with consistency
- ðŸŽ¶ **Personalized Recommendations** â†’ Tailored music, videos, activities & journal prompts
- ðŸ“Š **Weekly Summaries** â†’ Downloadable **PDF reports** of mood patterns & insights
- ðŸ““ **Journal System** â†’ Keep track of your thoughts & feelings
- ðŸ¤ **Community Support** â†’ Connect with people who share similar experiences
- ðŸª™ **MoodCoins Rewards System** â†’ Earn virtual MoodCoins through journaling, meditation, wellness games, and streak milestones
- ðŸŽ **Rewards Marketplace** â†’ Redeem earned MoodCoins for available wellness rewards
- ðŸ“ˆ **Reward Wallet & Transaction History** â†’ Track your MoodCoins balance, earned coins, and redemption history

### ðŸª™ MoodCoins Reward Rules

Users can earn virtual MoodCoins by completing wellness activities:

| Activity | MoodCoins |
|---|---:|
| Daily journal entry | +5 MC |
| Eligible meditation activity | +5 MC |
| Wellness game completion | +10 MC |
| 5-day streak milestone | +25 MC |
| 10-day streak milestone | +50 MC |

- Streak milestone rewards can be claimed only once.
- Earned MoodCoins are maintained in a virtual wallet.
- Users can view their wallet balance and transaction history.
- MoodCoins can be redeemed through the Rewards Marketplace.
- Rewards are managed through backend APIs with authenticated access.

---

## ðŸ› ï¸ Tech Stack

### ðŸŽ¨ Frontend
- âš›ï¸ React.js
- ðŸŽ¨ Tailwind CSS
- ðŸ”— Axios (API requests)
- ðŸ“Š Recharts (data visualization)
- ðŸŽ™ï¸ Audio recording & playback

### âš™ï¸ Backend
- ðŸŸ¢ Node.js with Express
- ðŸ—„ï¸ MongoDB + Mongoose
- ðŸ” JWT Authentication
- ðŸ“„ PDFKit (PDF generation)

### ðŸ¤– AI Services
- âš¡ Python FastAPI
- ðŸ§  Transformers (NLP & Sentiment Analysis)
- ðŸŽµ Librosa (Audio feature extraction)
- ðŸ—£ï¸ Whisper (Speech-to-Text)

---

## ðŸš€ Setup Instructions

### ðŸŽ¨ Frontend Setup

```bash
cd frontend
npm install
npm run dev
```

### ðŸŽ¨ Frontend Setup

```bash
cd backend
npm install
```

### ðŸ¤– AI Service Setup

```bash
cd ai-service
pip install -r requirements.txt
uvicorn main:app --reload
```

---

### ðŸ”— API Endpoints

## ðŸ”‘ Authentication

- POST /api/auth/register â†’ Register new user
- POST /api/auth/login â†’ Login & get JWT

## ðŸ‘¤ User Profile

- GET /api/users/profile â†’ Get profile
- PUT /api/users/profile â†’ Update profile

## ðŸ˜Š Mood Check-ins

- POST /api/mood/analyze-voice â†’ Analyze voice ðŸŽ¤
- POST /api/mood/analyze-text â†’ Analyze text ðŸ“
- POST /api/mood/check-in â†’ Save mood check-in
- GET /api/mood/history â†’ Get mood history

## ðŸŽ¶ Recommendations

- GET /api/recommendations â†’ Get recommendations
- POST /api/recommendations/feedback â†’ Submit feedback
- PUT /api/recommendations/:id/complete â†’ Mark completed

## ðŸ“Š Weekly Summaries

- GET /api/summaries â†’ Get summaries
- POST /api/summaries/generate â†’ Generate new summary
- GET /api/summaries/download/:filename â†’ Download PDF

## ðŸ““ Journal

- GET /api/journal â†’ Get journal entries
- POST /api/journal â†’ Create journal entry
- GET /api/journal/:id â†’ Get entry by ID
- PUT /api/journal/:id â†’ Update entry
- DELETE /api/journal/:id â†’ Delete entry

## ðŸ“Š Dashboard

- GET /api/dashboard/stats â†’ Dashboard statistics

## ðŸª™ MoodCoins & Rewards

- GET /api/rewards/wallet â†’ Get MoodCoins wallet balance
- GET /api/rewards/transactions â†’ Get MoodCoins transaction history
- GET /api/rewards/catalog â†’ Get available rewards
- POST /api/rewards/earn â†’ Earn MoodCoins for eligible activities
- POST /api/rewards/redeem â†’ Redeem MoodCoins
- GET /api/rewards/redemptions â†’ Get redemption history

## ðŸ¤ Community

- GET /api/community â†’ Get all groups
- POST /api/community â†’ Create group
- POST /api/community/:id/join â†’ Join group
- POST /api/community/:id/leave â†’ Leave group
- POST /api/community/:id/message â†’ Post message
- GET /api/community/:id/messages â†’ Get messages

## ðŸ¤– AI Service Endpoints

- POST /analyze-voice â†’ Analyze emotions from voice ðŸŽ¤
- POST /analyze-text â†’ Analyze emotions from text ðŸ“
- POST /generate-recommendations â†’ Get personalized recommendations ðŸŽ¶
- POST /generate-summary â†’ Generate weekly insights ðŸ“Š

---

### ðŸ“œ License

This project is licensed under the MIT License. âœ…
