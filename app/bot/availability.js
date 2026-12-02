//====================================================
// 空き日程の集計 (/free コマンド用)
// サイトの登録データ (getSheetData の結果) から、
// 集まりやすい日を計算する。Discord に依存しない純粋な関数のみ。
//====================================================

// 記号の意味 (サイトの凡例と同じ)
const MARK_LABELS = {
  "◎": "全日可",
  "△": "日中(9:00~18:00)",
  "▽": "夜中(20:00~24:00)",
  "✕": "不可",
};

// 集計行など、ユーザー名ではない列
const NON_USER_COLUMNS = ["◎", "△", "▽", "✕", "☐", ""];

// 日付ではない行
const NON_DATE_ROWS = ["コメント", "ユーザID"];

const MONTH_LABELS = {
  current: "今月",
  next: "来月",
  next2: "再来月",
};

/**
 * 回答の記号を分類する
 * @returns {"full"|"partial"|"no"|"unanswered"}
 */
function classifyMark(value) {
  const v = value == null ? "" : String(value).trim();
  if (v === "◎") return "full";
  if (v === "△" || v === "▽") return "partial";
  if (/\d+\s*-\s*\d+/.test(v)) return "partial"; // 時間指定 (例: 13-17)
  if (v === "✕" || v === "×") return "no";
  return "unanswered";
}

/**
 * 部分的に参加できる人の表示用ラベル
 */
function partialLabel(value) {
  const v = String(value).trim();
  if (v === "△") return "日中";
  if (v === "▽") return "夜";
  return `${v}時`;
}

/**
 * "田中, 佐藤 鈴木" のような入力を名前の配列にする
 */
function parseMembers(text) {
  if (!text) return [];
  const names = String(text)
    .split(/[,、，\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return [...new Set(names)];
}

/**
 * 日付文字列から月と日を取り出す (例: "12/5(金)" → {month:12, day:5})
 * 取り出せない場合は null
 */
function parseMonthDay(dateText) {
  const m = String(dateText).match(/(\d{1,2})\s*[/月]\s*(\d{1,2})/);
  if (!m) return null;
  return { month: Number(m[1]), day: Number(m[2]) };
}

/**
 * 月のデータを日ごとに集計する
 * @param {Array<{date:string, day?:string, details:Object<string,string>}>} items
 * @param {{members?: string[], today?: Date, skipPast?: boolean}} options
 */
function summarizeMonth(items, options = {}) {
  const { members = [], today = null, skipPast = false } = options;
  const rows = Array.isArray(items) ? items : [];

  // ユーザー名一覧 (サイトと同じ方法で取得)
  const userSet = new Set();
  rows.forEach((item) => {
    Object.keys(item?.details || {}).forEach((key) => userSet.add(key));
  });
  const allUsers = [...userSet].filter((key) => !NON_USER_COLUMNS.includes(key));

  const unknownMembers = members.filter((name) => !allUsers.includes(name));
  const users =
    members.length > 0
      ? members.filter((name) => allUsers.includes(name))
      : allUsers;

  // 空行以降はカレンダー外のデータなので除外する (サイトと同じ扱い)
  const boundary = rows.findIndex(
    (item) => !item?.date || String(item.date).trim() === "" || item.date === "日付不明",
  );
  const calendarRows = boundary === -1 ? rows : rows.slice(0, boundary);

  const days = [];
  for (const item of calendarRows) {
    if (NON_DATE_ROWS.includes(item.date)) continue;

    if (skipPast && today) {
      const md = parseMonthDay(item.date);
      if (
        md &&
        md.month === today.getMonth() + 1 &&
        md.day < today.getDate()
      ) {
        continue;
      }
    }

    const summary = { date: item.date, full: [], partial: [], no: [], unanswered: [] };
    for (const user of users) {
      const value = item.details?.[user];
      const kind = classifyMark(value);
      if (kind === "partial") {
        summary.partial.push({ name: user, label: partialLabel(value) });
      } else {
        summary[kind].push(user);
      }
    }
    summary.available = summary.full.length + summary.partial.length;
    days.push(summary);
  }

  return { users, unknownMembers, days };
}

/**
 * 集まりやすい順に並べて上位を返す
 * 参加可能人数 → 全日可の人数 → 日付順 で並べる
 */
function rankDays(days, limit = 5) {
  return days
    .map((d, index) => ({ ...d, index }))
    .filter((d) => d.available > 0)
    .sort(
      (a, b) =>
        b.available - a.available ||
        b.full.length - a.full.length ||
        a.index - b.index,
    )
    .slice(0, limit)
    .map(({ index, ...d }) => d);
}

/**
 * Embed に載せるための文字列を作る
 */
function formatDay(day, totalUsers) {
  const lines = [];
  if (day.full.length > 0) lines.push(`◎ ${day.full.join("、")}`);
  if (day.partial.length > 0) {
    lines.push(`一部 ${day.partial.map((p) => `${p.name}(${p.label})`).join("、")}`);
  }
  if (day.unanswered.length > 0) lines.push(`未回答 ${day.unanswered.length}人`);
  const allOk = totalUsers > 0 && day.available === totalUsers;
  const title = `${day.date}　${day.available}/${totalUsers}人${allOk ? "　✅ 全員参加可" : ""}`;
  // Embed のフィールド値は 1024 文字まで
  let value = lines.join("\n") || "-";
  if (value.length > 1024) value = value.slice(0, 1021) + "...";
  return { name: title, value };
}

module.exports = {
  MARK_LABELS,
  MONTH_LABELS,
  classifyMark,
  parseMembers,
  parseMonthDay,
  summarizeMonth,
  rankDays,
  formatDay,
};
