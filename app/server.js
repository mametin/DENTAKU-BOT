const { getSheetData } = require("./sheetData");
const path = require("path");
const cors = require("cors");

//ヘルスチェック用
const express = require("express");
const app = express();
const PORT = process.env.PORT || 3000;

// CORS設定
app.use(cors());
app.use(express.json());

// ====================================================
// 設定・定数
// ====================================================
// GASのURL
const GAS_URL =
  "https://script.google.com/macros/s/AKfycbytDVAVE1488ftKB3LCPNXILV3yLjuVT01IINEb6eaLv0RCvDZ_VdypRjV03esCZtQ4/exec";

// ====================================================
// ヘルスチェック用
// ====================================================
app.get("/", (req, res) => {
  res.send("Server is running");
});

app.listen(PORT, () => {
  console.log(`Web Server running on port ${PORT}`);
});

// ====================================================
// React用エンドポイント
// ====================================================
app.get("/api/data", async (req, res) => {
  try {
    const data = await getSheetData();
    res.json(data);
  } catch (error) {
    console.error("APIデータ取得エラー:", error);
    res.status(500).json({ error: "Failed to fetch data" });
  }
});

app.post("/api/auth/discord", async (req, res) => {
  const { code } = req.body;

  try {
    const response = await fetch(GAS_URL, {
      method: "POST",
      body: JSON.stringify({ code }),
    });
    const data = await response.json();
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: "Auth failed" });
  }
});

// ====================================================
// Bot本体の起動
// ====================================================
// Discord BotのTokenチェック
if (!process.env.DISCORD_BOT_TOKEN) {
  console.log("DISCORD_BOT_TOKENが設定されていません。");
}

try {
  require("./bot/code.js");
} catch (e) {
  console.error("Bot起動エラー:", e);
}
