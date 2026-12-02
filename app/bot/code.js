const { 
  Client, 
  GatewayIntentBits, 
  EmbedBuilder, 
  ActionRowBuilder, 
  ModalBuilder, 
  TextInputBuilder, 
  TextInputStyle, 
  ButtonBuilder, 
  ButtonStyle, 
  StringSelectMenuBuilder 
} = require("discord.js");
const { DynamicLoader } = require("bcdice");
const { UserDefinedDiceTable } = require("bcdice");
const wait = require("util");
const { getSheetData } = require("../sheetData");
const {
  MONTH_LABELS,
  parseMembers,
  summarizeMonth,
  rankDays,
  formatDay,
} = require("./availability");

// サイトのURL
const site_url = "https://dentaku-bot.vercel.app";

// v14では Intents ではなく GatewayIntentBits を使用します
const options = { 
  intents: [
    GatewayIntentBits.Guilds, 
    GatewayIntentBits.GuildMessages, 
    GatewayIntentBits.GuildMembers, 
    GatewayIntentBits.MessageContent
  ] 
};
const client = new Client(options);

client.on("ready", (message) => {
  console.log("Bot準備完了！");
});

//====================================================
// 変数宣言
//====================================================

var inputData; //送信データ

var storedata; //再入力時私用データ

var postData;
var responseData;

//閲覧リンク
const sp_url =
  "https://docs.google.com/spreadsheets/d/1kSk4Zhpc9mNeUMigqUWp_8n_juSZHzNymgkX6AEI688/edit?gid=0#gid=0";
const ca_url =
  "https://calendar.google.com/calendar/embed?src=mamebot0705%40gmail.com&ctz=Asia%2FTokyo";

//送信に用いる
const axiosBase = require("axios");
const url =
  "/macros/s/AKfycbzVoslQaiYHmqKCNlEcQLnwQw8VuEpQDA5aPgIH1YiKADWbezW3X2LcWgVRvU6maY2akQ/exec"; // gasのドメイン以降のurl
const data = { key: "value" }; // 送信するデータ

const axios = axiosBase.create({
  baseURL: "https://script.google.com",
  headers: {
    "Content-Type": "application/json",
    "X-Requested-With": "XMLHttpRequest",
  },
  responseType: "json",
});

//====================================================
// コマンド処理内容の記述
//====================================================
const commands = {

  //--------------------------------------------------- 
  // テキスト送信
  //---------------------------------------------------

  // --- パネルに配置するロールの一覧を取得 ---
  async hello(interaction) {
    const source = {
      en(name) {
        return `Hello, ${name}!`;
      },
      ja(name) {
        return `やあ、${name}さん。`;
      },
    };
    const name = interaction.member?.displayName ?? interaction.user.username;
    const lang = interaction.options.getString("language");
    return interaction.reply(source[lang](name));
  },

  // --- パネルに配置するロールの一覧を取得 ---
  async notice(interaction) {
    const modal = createModal_notice("notice", "BOTに話させる内容を入力");
    await interaction.showModal(modal);
  },


  //---------------------------------------------------
  // 日程入力
  //---------------------------------------------------
  async add(interaction) {
    const modal = createModal_add("input", "予定の入力");
    await interaction.showModal(modal);
  },

  //---------------------------------------------------
  // 日程閲覧
  //---------------------------------------------------
  async show(interaction) {
    const source = {
      sp() {
        return `[スプレッドシートリンク](<${sp_url}>)`;
      },
      ca() {
        return `[カレンダーリンク](<${ca_url}>)`;
      },
    };
    // v14修正: getString() を使用
    const type = interaction.options.getString("type");
    return await interaction.reply({
      content: source[type](),
      ephemeral: true,
    });
  },

  //---------------------------------------------------
  // 日程削除
  //---------------------------------------------------
  async delete(interaction) {
    const modal = new ModalBuilder().setCustomId("deletes").setTitle("予定の削除");

    const DeleteID = new TextInputBuilder()
      .setCustomId("Delete")
      .setLabel("削除したいスケジュールのIDを入力")
      .setStyle(TextInputStyle.Short);

    modal.addComponents(new ActionRowBuilder().addComponents(DeleteID));

    await interaction.showModal(modal);
  },

  //----------------------------------------------------
  // 日程修正
  //----------------------------------------------------
  async correct(interaction) {
    const modal = createModal_correct("corrects", "予定の修正");
    await interaction.showModal(modal);
  },

  //--------------------------------------------------- 
  // 日程検索
  //---------------------------------------------------
  async search(interaction) {
    const source = {
      date: {
        title: "日付から検索",
        label: "検索したい予定の日付を入力(yyyy/mm/dd)",
        placeholder: "ex)2025/07/05"
      },
      title: {
        title: "タイトルから検索",
        label: "検索したい予定のタイトルを入力",
        placeholder: "シナリオ名を入力"
      },
      kp: {
        title: "KP名から検索",
        label: "検索したいKPの名前を入力",
        placeholder: "KP名を入力"
      },
      pl: {
        title: "PL名から検索",
        label: "検索したいPLの名前を入力",
        placeholder: "PL名を入力"
      }
    };

    const type = interaction.options.getString("type");
    const config = source[type];

    if (!config) {
      return interaction.reply({
        content: "検索タイプを指定してください。",
        ephemeral: true,
      });
    }

    // モーダルの作成
    const modal = new ModalBuilder()
      .setCustomId(`search_${type}`)
      .setTitle(config.title);

    const input = new TextInputBuilder()
      .setCustomId("Search")
      .setLabel(config.label)
      .setStyle(TextInputStyle.Short)
      .setPlaceholder(config.placeholder || '')
      .setRequired(true);

    modal.addComponents(new ActionRowBuilder().addComponents(input));
    await interaction.showModal(modal);
  },

  //---------------------------------------------------
  // 空き日程 (サイトの登録データから集まりやすい日を表示)
  //---------------------------------------------------
  async free(interaction) {
    const month = interaction.options.getString("month");
    const members = parseMembers(interaction.options.getString("members"));
    const count = interaction.options.getInteger("count") ?? 5;
    const monthLabel = MONTH_LABELS[month] ?? month;

    //スプレッドシートの読み込みを待つ
    await interaction.deferReply();

    let allData;
    try {
      allData = await getSheetData();
    } catch (error) {
      console.error("空き日程の取得エラー:", error);
      allData = null;
    }

    const items = allData?.[month];
    if (!Array.isArray(items) || items.length === 0) {
      return interaction.editReply({
        content: `${monthLabel}の登録データを取得できませんでした。時間をおいて再度お試しください。`,
      });
    }

    const { users, unknownMembers, days } = summarizeMonth(items, {
      members,
      today: new Date(),
      skipPast: month === "current",
    });

    const notes = [];
    if (unknownMembers.length > 0) {
      notes.push(`⚠ サイトに登録が見つからない名前: ${unknownMembers.join("、")}`);
    }

    if (users.length === 0) {
      return interaction.editReply({
        content: [
          members.length > 0
            ? "指定された名前の登録が見つかりませんでした。サイトの登録名で指定してください。"
            : `${monthLabel}はまだ誰も登録していません。`,
          `[サイトで登録する](<${site_url}>)`,
        ].join("\n"),
      });
    }

    const ranked = rankDays(days, count);
    const embed = new EmbedBuilder()
      .setColor(0x0099ff)
      .setTitle(`${monthLabel}の集まりやすい日`)
      .setURL(site_url)
      .setDescription(
        [
          members.length > 0
            ? `対象: ${users.join("、")}`
            : `対象: 登録済みの${users.length}人`,
          ...notes,
        ].join("\n"),
      )
      .setFooter({ text: "◎全日可 / 一部: △日中・▽夜・時間指定" });

    if (ranked.length === 0) {
      embed.addFields({ name: "該当する日がありません", value: "参加できる人がいる日が見つかりませんでした。" });
    } else {
      embed.addFields(ranked.map((day) => formatDay(day, users.length)));
    }

    return interaction.editReply({ embeds: [embed] });
  },

  //---------------------------------------------------
  // おみくじ
  //----------------------------------------------------
  async omikuji(interaction) {
    const rollResult = await diceroll(
      "DiceBot",
      "choice[大吉,吉,中吉,小吉,末吉,凶]"
    );
    return interaction.reply(rollResult.text.slice(27));
  },

  //---------------------------------------------------
  // ロール選択パネル生成
  //---------------------------------------------------
  async setup_roles(interaction) {
    if (!interaction.member.permissions.has("Administrator")) {
      return interaction.reply({
        content: "このコマンドを使用する権限がありません。",
        ephemeral: true,
      });
    }

    const targetChannel = interaction.options.getChannel('target_channel');
    const label1 = interaction.options.getString('explan_roll');
    const menuRoles = [];
    let roleListText = "";

    // --- パネルに配置するロールの一覧を取得 ---
    for (let i = 1; i <= 20; i++) {
      const role = interaction.options.getRole(`role${i}`);

      if (role) {
        const isDuplicate = menuRoles.some(r => r.value === role.id);
        if (!isDuplicate) {
          menuRoles.push({
            label: role.name,
            value: role.id,
            description: 'クリックして着脱'
          });

          roleListText += `・${role}\n`;
        }
      }
    }

    //--- メニュー ---
    const embed = new EmbedBuilder()
      .setTitle("ロール選択パネル")
      .setDescription(`${label1}\n\n**【対象ロール】**\n${roleListText}`)
      .setColor('Blue');

    // --- SelectMenu の作成 ---
    const selectMenu = new StringSelectMenuBuilder()
      .setCustomId('menu_dynamic')
      .setPlaceholder(`▼ ロールを選択`)
      .addOptions(menuRoles);

    //--- 送信 ---
    try {
      await targetChannel.send({
        embeds: [embed],
        components: [new ActionRowBuilder().addComponents(selectMenu)]
      });

      await interaction.reply({
        content: `<#${targetChannel.id}> にパネルを設置しました！`,
        ephemeral: true
      });

    } catch (error) {
      console.error(error);
      await interaction.reply({
        content: 'パネルの送信に失敗しました。',
        ephemeral: true
      });
    }
  },
};

//====================================================
// イベント処理
//====================================================
client.on("interactionCreate", async (interaction) => {
  if (interaction.isChatInputCommand()) {
    return commands[interaction.commandName](interaction);
  }

  //---------------------------------------------------
  // Button処理
  //---------------------------------------------------
  else if (interaction.isButton()) {
    if (interaction.customId === 'retryDate') {
      const modal = createModal_add("input", "予定の入力", storedata);
      await interaction.showModal(modal);
    }
  }

  //---------------------------------------------------
  // Modal入力処理
  //---------------------------------------------------
  else if (interaction.isModalSubmit()) {

    // --- 日程追加 ---
    if (interaction.customId == "input") {

      //日付入力が正しくない場合
      const regulation = /^\d{4}\/\d{2}\/\d{2}$/;
      if (!regulation.test(interaction.fields.getTextInputValue("inputSecond"))) {
        const retrybutton = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId('retryDate')
            .setLabel('再入力')
            .setStyle(ButtonStyle.Primary)
        );

        const d1 = interaction.fields.getTextInputValue("inputFirst");
        const d3 = interaction.fields.getTextInputValue("inputThird");
        const d4 = interaction.fields.getTextInputValue("inputFour");

        storedata = [d1, d3, d4];

        await interaction.reply({
          content: '入力エラー！「yyyy/mm/dd」で入力してください。',
          components: [retrybutton],
          ephemeral: true,
        });
        return;
      }

      else {
        const d1 = interaction.fields.getTextInputValue("inputFirst");
        const d2 = interaction.fields.getTextInputValue("inputSecond");
        const d3 = interaction.fields.getTextInputValue("inputThird");
        const d4 = interaction.fields.getTextInputValue("inputFour");

        //GASの処理を待つ
        await interaction.deferReply({ ephemeral: true });

        //データを配列に格納してモジュールに渡す
        const dataList = [[d1], [d2], [d3], [d4]];
        inputData = await sendData(dataList, interaction.customId);
        const id = inputData && inputData.id ? inputData.id : "取得失敗";

        await interaction.editReply({
          content: "データの追加が完了しました",
        });

        const info = new EmbedBuilder()
          .setColor(0x0099FF)
          .setTitle(`${d1} (ID: ${id})`)	//シナリオ名
          .setDescription('(シナリオ名をクリックでカレンダーが表示されます)')
          .setURL(ca_url)	//カレンダーurl
          .addFields(
            { name: '日時：', value: d2 },
            { name: 'KP：', value: d3 },
            { name: 'PL：', value: d4 },
          )

        try {
          client.channels.cache.get('1141934435562946590').send({ embeds: [info] });
          return;
        } catch {
          return;
        }
      }

      // --- 日程削除 ---
    }

    // --- 日程削除 ---
    else if (interaction.customId == "deletes") {
      const deleteID = interaction.fields.getTextInputValue("Delete");

      //データを配列に格納してモジュールに渡す
      const dataList = [[deleteID]];
      inputData = sendData(dataList, interaction.customId);

      await interaction.reply({
        content: "データの削除が完了しました",
        ephemeral: true,
      });
    }

    // --- 日程変更 ---
    else if (interaction.customId == "corrects") {
      const correctID = interaction.fields.getTextInputValue("correctID");
      const d1 = interaction.fields.getTextInputValue("title");
      const d2 = interaction.fields.getTextInputValue("date");
      const d3 = interaction.fields.getTextInputValue("kp");
      const d4 = interaction.fields.getTextInputValue("pl");

      //データを配列に格納してモジュールに渡す
      const dataList = [[correctID], [d1], [d2], [d3], [d4]];
      inputData = sendData(dataList, interaction.customId);

      await interaction.reply({
        content: "データの修正が完了しました",
        ephemeral: true,
      });
    }

    // --- 日程検索 ---
    else if (interaction.customId.startsWith("search_")) {
      const searchType = interaction.customId.split("_")[1];
      const searchText = interaction.fields.getTextInputValue("Search");

      //GASの処理を待つ
      await interaction.deferReply({ ephemeral: true });

      //データを配列に格納してモジュールに渡す
      const dataList = [[searchText]];
      const searchResult = await sendData(dataList, interaction.customId);

      if (searchResult && searchResult.embeds) {
        await interaction.editReply({
          content: "日程検索が完了しました。：" + searchText,
          embeds: searchResult.embeds,
          ephemeral: true,
        });
      } else {
        await interaction.editReply({
          content: "検索に失敗したか、データが見つかりませんでした。",
          ephemeral: true,
        });
      }
    }

    // --- お知らせ ---
     else if (interaction.customId == "notice") {
      const noticeTitle = interaction.fields.getTextInputValue("title");
      const noticeText = interaction.fields.getTextInputValue("notice");

      const info = new EmbedBuilder()
        .setColor(0xfdce4b)
        .setTitle("日程調整くんからのお知らせ")	//お知らせタイトル
        .setDescription('何かあれば@BOT管理用ロールへ連絡してください。')
        .addFields(
          { name: noticeTitle, value: noticeText },
        ) 
        await client.channels.cache.get(interaction.channelId).send({ embeds: [info] });
        await interaction.reply({ content: "お知らせを送信しました。", ephemeral: true });
    }
  }

  else if (interaction.isStringSelectMenu()) {
    if (interaction.customId === 'menu_dynamic') {
      const roleId = interaction.values[0];

      const role = interaction.guild.roles.cache.get(roleId);

      if (!role) {
        return interaction.reply({ content: '指定されたロールが見つかりません。', ephemeral: true });
      }

      try {
        // メンバーが既にロールを持っているかチェックして付け外しを行う
        if (interaction.member.roles.cache.has(roleId)) {
          await interaction.member.roles.remove(roleId);
        } else {
          await interaction.member.roles.add(roleId);
        }

        const row = ActionRowBuilder.from(interaction.message.components[0]);

        await interaction.update({
          components: [row]
        });

      } catch (error) {
        console.error(error);
        if (interaction.replied || interaction.deferred) await interaction.followUp({ content: 'エラーが発生しました。', ephemeral: true });
        else await interaction.reply({ content: 'エラーが発生しました。', ephemeral: true });
      }
    }
  }
  else return;
});

//====================================================
// 返信処理の記述
//====================================================
client.on("messageCreate", async (message) => {
  if (message.author.bot) return;

  //全角を半角に変換
  message.content = message.content.replace(/[Ａ-Ｚａ-ｚ０-９]/g, function (s) {
    return String.fromCharCode(s.charCodeAt(0) - 0xFEE0);
  });

  //CoC
  if (message.content.match(/^(coc|coc7) /i)) {
    //CoC6th
    if (message.content.match(/^coc /i)) {
      var rollResult = await diceroll("Cthulhu", message.content.slice(4));
      try {
        message.channel.send(rollResult.text);
      } catch {
        return;
      }
    }

    //CoC7th
    if (message.content.match(/^coc7 /i)) {
      var rollResult = await diceroll("Cthulhu7th", message.content.slice(5));
      try {
        message.channel.send(rollResult.text);
      } catch {
        return;
      }
    }
    return;
  }

  //シノビガミ
  if (message.content.match(/^(sinobi )/i)) {
    var rollResult = await diceroll("ShinobiGami", message.content.slice(7));
    try {
      message.channel.send(rollResult.text);
    } catch {
      return;
    }
  }

  //SW2.5
  if (message.content.match(/^(SW )/i)) {
    var rollResult = await diceroll("SwordWorld2.5", message.content.slice(3));
    try {
      message.channel.send(rollResult.text);
    } catch {
      return;
    }
  }

  //DiceBot
  if (
    message.content.match(
      /^S?([+\-(]*(\d+|D\d+)|\d+B\d+|\d+T[YZ]\d+|C[+\-(]*\d+|choice|D66|(repeat|rep|x)\d+|\d+R\d+|\d+U\d+|BCDiceVersion)/i
    )
  ) {
    var rollResult = await diceroll("DiceBot", message.content);
    try {
      message.channel.send(rollResult.text);
    } catch {
      return;
    }
  }

  //オリジナル表
  if (message.content.match(/^(table )/i)) {
    var str = message.content; //.Split('\n');

    const contents = new UserDefinedDiceTable(str);
    var rollResult = contents.roll();
    try {
      message.channel.send(rollResult.text);
    } catch {
      return;
    }
  }
});

//====================================================
// ModalWindow(add)を作成するモジュール
//====================================================
function createModal_add(customId, title, defaults = ['', '', '']) {
  const makingModal = new ModalBuilder().setCustomId(customId).setTitle(title);
  const now = new Date();

  const InputTitle = new TextInputBuilder()
    .setCustomId("inputFirst")
    .setLabel("シナリオ名")
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setValue(defaults[0] || '');
  const InputDate = new TextInputBuilder()
    .setCustomId("inputSecond")
    .setLabel("日時(yyyy/mm/dd)")
    .setStyle(TextInputStyle.Short)
    .setValue(now.getFullYear()+"/")
    .setPlaceholder("ex)2025/07/05")
    .setRequired(true);
  const InputKPname = new TextInputBuilder()
    .setCustomId("inputThird")
    .setLabel("KP名を入力")
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setValue(defaults[1] || '');
  const InputPLname = new TextInputBuilder()
    .setCustomId("inputFour")
    .setLabel("PL名を入力")
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setValue(defaults[2] || '');

  makingModal.addComponents(new ActionRowBuilder().addComponents(InputTitle));
  makingModal.addComponents(new ActionRowBuilder().addComponents(InputDate));
  makingModal.addComponents(new ActionRowBuilder().addComponents(InputKPname));
  makingModal.addComponents(new ActionRowBuilder().addComponents(InputPLname));

  return makingModal;
}

//====================================================
// ModalWindow(correct)を作成するモジュール
//====================================================
function createModal_correct(customId, title) {
  const makingModal = new ModalBuilder().setCustomId(customId).setTitle(title);

  const data = {
    correctID: new TextInputBuilder()
      .setCustomId("correctID")
      .setLabel("修正したいスケジュールのIDを入力")
      .setStyle(TextInputStyle.Short)
      .setRequired(true),

    d1: new TextInputBuilder()
      .setCustomId(`title`)
      .setLabel("シナリオ名")
      .setStyle(TextInputStyle.Short)
      .setRequired(false)
      .setPlaceholder("修正しない場合は未記入"),

    d2: new TextInputBuilder()
      .setCustomId(`date`)
      .setLabel("日時(yyyy/mm/dd)")
      .setStyle(TextInputStyle.Short)
      .setRequired(false)
      .setPlaceholder("修正しない場合は未記入"),

    d3: new TextInputBuilder()
      .setCustomId(`kp`)
      .setLabel("KP名を入力")
      .setStyle(TextInputStyle.Short)
      .setRequired(false)
      .setPlaceholder("修正しない場合は未記入"),

    d4: new TextInputBuilder()
      .setCustomId(`pl`)
      .setLabel("PL名を入力")
      .setStyle(TextInputStyle.Short)
      .setRequired(false)
      .setPlaceholder("修正しない場合は未記入")
  }

  makingModal.addComponents(new ActionRowBuilder().addComponents(data.correctID),
    new ActionRowBuilder().addComponents(data.d1),
    new ActionRowBuilder().addComponents(data.d2),
    new ActionRowBuilder().addComponents(data.d3),
    new ActionRowBuilder().addComponents(data.d4));

  return makingModal;
}

//====================================================
// ModalWindow(notice)を作成するモジュール
//====================================================
function createModal_notice(customId, title) {
  const makingModal = new ModalBuilder().setCustomId(customId).setTitle(title);

  const data = {
    title: new TextInputBuilder()
      .setCustomId("title")
      .setLabel("タイトル")
      .setStyle(TextInputStyle.Short)
      .setRequired(true),
    notice: new TextInputBuilder()
      .setCustomId("notice")
      .setLabel("BOTに話させる内容を入力")
      .setStyle(TextInputStyle.Paragraph)
      .setRequired(true)
  }

makingModal.addComponents(
    new ActionRowBuilder().addComponents(data.title),
    new ActionRowBuilder().addComponents(data.notice)
  );
  return makingModal;
}

//====================================================
// ModalWindowの入力値を送信するモジュール
//====================================================
async function sendData(postList, customId) {
  postData = [100, postList, customId];

  try {
    const response = await axios.post(url, postData);
    return response.data;
  } catch (error) {
    console.error("GASエラー:", error);
    return null;
  }
}

//====================================================
// ダイスロールのモジュール
//====================================================
async function diceroll(system, roll) {
  const loader = new DynamicLoader();
  const GameSystem = await loader.dynamicLoad(system);
  const result = GameSystem.eval(roll);
  return result;
}

client.login(process.env.DISCORD_BOT_TOKEN);