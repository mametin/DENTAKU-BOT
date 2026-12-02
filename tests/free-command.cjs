const assert = require('node:assert/strict');
const path = require('node:path');
const {
  classifyMark, parseMembers, parseMonthDay, summarizeMonth, rankDays, formatDay,
} = require(path.join(__dirname, '../app/bot/availability.js'));

// 記号の分類
assert.equal(classifyMark('◎'), 'full');
assert.equal(classifyMark('△'), 'partial');
assert.equal(classifyMark('▽'), 'partial');
assert.equal(classifyMark('13-17'), 'partial');
assert.equal(classifyMark('✕'), 'no');
assert.equal(classifyMark('-'), 'unanswered');
assert.equal(classifyMark(undefined), 'unanswered');

// メンバー指定の解析 (全角カンマ・読点・スペース、重複除去)
assert.deepEqual(parseMembers('たろう, はなこ、じろう　たろう'), ['たろう', 'はなこ', 'じろう']);
assert.deepEqual(parseMembers(null), []);

assert.deepEqual(parseMonthDay('12/5(金)'), { month: 12, day: 5 });
assert.deepEqual(parseMonthDay('12月24日'), { month: 12, day: 24 });
assert.equal(parseMonthDay('コメント'), null);

// サイトのデータ形式 (getSheetData の結果) を模したもの
const row = (date, a, b, c) => ({ date, day: '', details: { A: a, B: b, C: c, '◎': '9', '✕': '1' } });
const items = [
  row('12/1(火)', '◎', '◎', '◎'),
  row('12/5(土)', '◎', '△', '✕'),
  row('12/6(日)', '◎', '◎', '-'),
  row('12/7(月)', '✕', '✕', '✕'),
  row('12/8(火)', '▽', '◎', '13-17'),
  row('コメント', 'よろしく', '', ''),
  row('ユーザID', '1', '2', '3'),
  { date: '', details: {} },
  row('12/31(木)', '◎', '◎', '◎'), // 空行より後はカレンダー外
];

{
  const { users, unknownMembers, days } = summarizeMonth(items);
  assert.deepEqual(users, ['A', 'B', 'C']); // 集計列 ◎ ✕ はユーザーではない
  assert.deepEqual(unknownMembers, []);
  assert.deepEqual(days.map((d) => d.date), ['12/1(火)', '12/5(土)', '12/6(日)', '12/7(月)', '12/8(火)']);

  const ranked = rankDays(days, 3);
  // 3人可(全日3) → 3人可(全日1) → 2人可(全日2)
  assert.deepEqual(ranked.map((d) => d.date), ['12/1(火)', '12/8(火)', '12/6(日)']);
  assert.deepEqual(ranked[1].partial, [{ name: 'A', label: '夜' }, { name: 'C', label: '13-17時' }]);

  // 誰も参加できない日は出さない
  assert.equal(rankDays(days, 10).some((d) => d.date === '12/7(月)'), false);

  const field = formatDay(ranked[0], users.length);
  assert.match(field.name, /3\/3人.*全員参加可/);
  const field2 = formatDay(ranked[2], users.length);
  assert.doesNotMatch(field2.name, /全員参加可/);
  assert.match(field2.value, /未回答 1人/);
}

// メンバー指定: 存在しない名前は報告し、指定した人だけで集計
{
  const { users, unknownMembers, days } = summarizeMonth(items, { members: ['A', 'C', 'Z'] });
  assert.deepEqual(users, ['A', 'C']);
  assert.deepEqual(unknownMembers, ['Z']);
  const ranked = rankDays(days, 5);
  assert.equal(ranked[0].date, '12/1(火)');
  assert.equal(formatDay(ranked[0], users.length).name.includes('2/2人'), true);
}

// 今月は過ぎた日を除外
{
  const { days } = summarizeMonth(items, { today: new Date(2026, 11, 6), skipPast: true });
  assert.deepEqual(days.map((d) => d.date), ['12/6(日)', '12/7(月)', '12/8(火)']);
}

// データが空でも落ちない
assert.deepEqual(summarizeMonth(undefined).days, []);

console.log('PASS: /free 記号分類、メンバー指定、ランキング、過去日除外、表示');
