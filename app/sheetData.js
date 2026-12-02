const { GoogleSpreadsheet } = require("google-spreadsheet");
const { JWT } = require("google-auth-library");

// スプレッドシートID
const SPREADSHEET_ID = "1wx0ezY3Vdad7z09KESFhN_sCMeSKaaGWlkH2To1cOiw";

// ヘッダー行のインデックス (ユーザー名)
const HEADER_ROW_INDEX = 4;

// ====================================================
// データ取得関数
// ====================================================
async function getSheetData() {
  try {
    if (
      !process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL ||
      !process.env.GOOGLE_PRIVATE_KEY
    ) {
      console.log("認証情報が設定されていません。");
      return { last: [], current: [], next: [], next2: [] };
    }

    const serviceAccountAuth = new JWT({
      email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      key: process.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, "\n"),
      scopes: ["https://www.googleapis.com/auth/spreadsheets"],
    });

    const s = new GoogleSpreadsheet(SPREADSHEET_ID, serviceAccountAuth);
    await s.loadInfo();

    const sheetConfigs = [
      { index: 0, label: "last" }, // 先月
      { index: 1, label: "current" }, // 今月
    { index: 2, label: "next" }, // 来月
    { index: 3, label: "next2" }, // 再来月
    ];

  const result = { last: [], current: [], next: [], next2: [] };

    for (const config of sheetConfigs) {
      const sheet = s.sheetsByIndex[config.index];
      if (!sheet) continue;

      await sheet.loadHeaderRow(HEADER_ROW_INDEX);
      const rows = await sheet.getRows();
      const allHeaders = sheet.headerValues;

      const userColumns = allHeaders.filter(
        (header) =>
          header !== "日付" &&
          header !== "Date" &&
          header !== "曜日" &&
          header !== "" &&
          header !== undefined,
      );

      const data = rows.map((row) => {
        const dateVal = row.get("日付") || row.get("Date") || "日付不明";
        const dayVal = row.get("曜日") || "";

        const availabilityDetails = {};
        userColumns.forEach((user) => {
          const val = row.get(user);
          availabilityDetails[user] =
            val === null || val === undefined ? "-" : String(val);
        });

        return {
          date: dateVal,
          day: dayVal,
          details: availabilityDetails,
        };
      });

      result[config.label] = data;
    }

    return result;
  } catch (error) {
    console.error("Spreadsheet Load Error:", error);
    return { last: [], current: [], next: [] };
  }
}

module.exports = { getSheetData };
