# 🏏 Shreyas Auction Simulation 2026

A full-stack IPL auction simulation web app built with Python (Flask) + SQLite + HTML/CSS/JS.

---

## 🚀 Quick Start (VS Code)

### 1. Install Python dependencies
Open the terminal in VS Code (`Ctrl + `` ` ``) and run:

```bash
pip install flask
```

### 2. Run the app
```bash
python app.py
```

### 3. Open in browser
Visit: **http://localhost:5000**

---

## 📁 Project Structure

```
shreyas_auction/
├── app.py                  ← Flask backend + SQLite DB logic
├── requirements.txt        ← Python dependencies
├── auction.db              ← SQLite database (auto-created on first run)
├── templates/
│   ├── base.html           ← Shared navbar + footer layout
│   ├── home.html           ← Landing page
│   ├── players.html        ← Player database browser
│   ├── player_detail.html  ← Individual player profile
│   ├── teams.html          ← All 10 IPL teams
│   ├── team_detail.html    ← Team squad viewer
│   ├── auction.html        ← Live auction room
│   └── history.html        ← Auction history & analytics
└── static/
    ├── css/
    │   └── main.css        ← All styles
    └── js/
        ├── main.js         ← Navbar toggle
        └── auction.js      ← Full auction game engine
```

---

## 🎮 Features

- **🗄️ Player Database** — 85+ real IPL players with stats, jersey numbers, ratings
- **🏟️ 10 IPL Teams** — All franchises with authentic colors and branding
- **🔨 Live Auction Room** — Real-time bidding vs CPU teams with:
  - 15-second countdown timer
  - CPU AI opponents
  - ⚔️ Bid war animation
  - 🔄 RTM (Right to Match) card
  - ⚖️ Squad balance meter
  - 💰 Budget progress bar + low purse warning
  - ⭐ Player star ratings
  - 🔁 Re-auction round for unsold players
- **📜 Auction History** — All transactions saved to SQLite, viewable with analytics
- **📊 Player Profiles** — Full stats page per player with auction history

---

## 🛠️ Tech Stack

| Layer     | Technology         |
|-----------|--------------------|
| Backend   | Python + Flask     |
| Database  | SQLite (built-in)  |
| Frontend  | HTML + CSS + JS    |
| Fonts     | Google Fonts       |

---

## 📝 Notes

- The database (`auction.db`) is created automatically on first run
- Player and team data is seeded automatically if the DB is empty
- All auction results are persisted to the database
- To reset the database, simply delete `auction.db` and restart

---

*Built for Shreyas · 2026 Season*
