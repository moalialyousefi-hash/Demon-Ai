require('dotenv').config();
const fs = require('fs');
const {
  Client, GatewayIntentBits, AttachmentBuilder, REST, Routes, SlashCommandBuilder,
  EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, SectionBuilder, TextDisplayBuilder, ThumbnailBuilder, SeparatorBuilder, MessageFlags,
  ModalBuilder, TextInputBuilder, TextInputStyle, StringSelectMenuBuilder, LabelBuilder
} = require('discord.js');
const { loginToSparx, runHomeworkInDM, getFastBrowser, getLoginBrowser } = require('./solver');
const { buildReaderDashboard, loginToReader, runReaderInDM } = require('./reader');
const { scrapePublicPage } = require('./scraper');
const { inspectMyApp } = require('./browserless-groq-test');

const client = new Client({ intents: [GatewayIntentBits.Guilds] });
const savedAccounts = new Map();
const userSessions = new Map();

function buildProgressCard({ title, platform, method, percent, status }) {
  const value = Math.max(0, Math.min(100, Number(percent) || 0));
  const filled = Math.round(value / 10);
  const bar = "[" + "#".repeat(filled) + ".".repeat(10 - filled) + "]";

  const card = new ContainerBuilder()
    .setAccentColor(0x5865F2)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `## ${title}
**Platform:** ${platform}
**Login:** ${method}
**Progress:** ${bar} ${value}%
**Status:** ${status}`
      )
    );

  return { flags: MessageFlags.IsComponentsV2, components: [card] };
}


function saveState() {
  try {
    fs.writeFileSync('sessions.json', JSON.stringify({
      saved: Array.from(savedAccounts.entries()),
      sessions: Array.from(userSessions.entries())
    }));
  } catch (e) {}
}

try {
  if (fs.existsSync('sessions.json')) {
    const raw = JSON.parse(fs.readFileSync('sessions.json', 'utf8'));
    (raw.saved || []).forEach(([k, v]) => savedAccounts.set(k, Array.isArray(v) ? v : [v]));
    (raw.sessions || []).forEach(([k, v]) => userSessions.set(k, v));
  }
} catch (e) {}

client.on('error', err => console.error('[DISCORD CLIENT ERROR]', err));
function getSavedList(userId){const local=savedAccounts.get(userId);if(local&&local.length>0)return local;if(process.env.DEFAULT_SAVED_ACCOUNTS){try{return JSON.parse(process.env.DEFAULT_SAVED_ACCOUNTS);}catch(e){}}return[];}

function upsertSavedAccount(userId, account) {
  const list = getSavedList(userId);
  const idx = list.findIndex(a => a.username.toLowerCase() === account.username.toLowerCase() && !!a.isMicrosoft === !!account.isMicrosoft);
  if (idx >= 0) list[idx] = account;
  else list.push(account);
  savedAccounts.set(userId, list);
  saveState();
}

function buildSavedAccountsMenu(userId, selectedIdx = null) {
  const list = getSavedList(userId);
  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        "### 💾 Saved Accounts\n" +
        (list.length > 0
          ? "Choose a saved login below to manage or sign in immediately."
          : "No saved logins yet. Press **▶ Join Queue** first!")
      )
    );

  if (list.length === 0) {
    return { components: [container], flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral };
  }

  const menu = new StringSelectMenuBuilder()
    .setCustomId('manage_saved_account_menu')
    .setPlaceholder('Choose an account')
    .addOptions(
      list.slice(0, 25).map((acc, i) => ({
        label: (acc.isMicrosoft ? 'Microsoft' : 'Sparx') + ' - ' + acc.username,
        description: acc.isMicrosoft ? 'Microsoft • ' + acc.school : acc.school,
        value: String(i),
        emoji: acc.isMicrosoft ? '1525932056025235496' : '❄️',
        default: selectedIdx === i
      }))
    );

  container
    .addSeparatorComponents(new SeparatorBuilder())
    .addActionRowComponents(new ActionRowBuilder().addComponents(menu));

  return { components: [container], flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral };
}

function buildSparxDashboard(session) {
  const visibleHomeworks = session.showCompleted
    ? session.homeworks
    : session.homeworks.filter(h => !h.completed);

  const options = visibleHomeworks.length > 0
    ? visibleHomeworks.slice(0, 25).map(hw => ({
        label: hw.title.slice(0, 100),
        description: hw.completed ? 'Completed' : 'Due soon — ready to solve',
        value: hw.id,
        default: hw.id === session.selectedHwId
      }))
    : [{ label: 'All caught up! Click Show Completed below', value: 'none_completed', default: true }];

  const selectedHw = session.homeworks.find(h => h.id === session.selectedHwId);

  const embed = new EmbedBuilder()
    .setTitle('Demon AI • Sparx')
    .setDescription(
      'Welcome back, **' + session.studentName + '**!\n' +
      'School: `' + session.school + '`\n' +
      'Selected Task: **' + (selectedHw ? selectedHw.title : 'None selected') + '**\n\n' +
      'Pick a homework and speed below, then click **▶ Start Task**.'
    )
    .setColor('#1DB954');

  const hwRow = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('select_homework_menu')
      .setPlaceholder('Choose a homework task...')
      .addOptions(options)
  );

  const speedRow = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('select_speed_menu')
      .setPlaceholder('Select solving speed...')
      .addOptions([
        { label: 'Quick (~12s per question)', value: 'quick', default: session.speed === 'quick' },
        { label: 'Normal (~30s per question)', value: 'normal', default: session.speed === 'normal' },
        { label: 'Human (~60s per question)', value: 'slow', default: session.speed === 'slow' }
      ])
  );

  const btnRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('run_selected_hw_btn').setLabel('▶ Start Task').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('toggle_completed_btn').setLabel(session.showCompleted ? 'Hide Completed' : 'Show Completed').setStyle(ButtonStyle.Secondary)
  );

  const dashContainer = new ContainerBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `## 📚 ${session.studentName ? session.studentName + "'s " : ""}Sparx Dashboard\n` +
        (embed.data.description || "Select your homework and speed below, then press **▶ Start Task**.")
      )
    )
    .addSeparatorComponents(new SeparatorBuilder())
    .addActionRowComponents(hwRow, speedRow, btnRow);
  return { flags: MessageFlags.IsComponentsV2, components: [dashContainer] };
}

async function performSparxLogin(interaction, { school, username, password, isMicrosoft, platform = 'maths' }) {
  if (platform === 'reader') {
    if (!interaction.deferred && !interaction.replied) await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});
    upsertSavedAccount(interaction.user.id, { school, username, password, isMicrosoft, platform: 'reader' });
    let browser = null;
    let page = null;
    let finished = false;
    let statusMsg = null;
    let diagnosticMsg = null;
    const sendPlain = async (text) => {
      // Keep detailed diagnostics in the Railway logs, not as extra Discord messages.
      console.log("[READER STATUS]", text);
    };
    const sendLoginCard = async (percent, status) => {
      const payload = buildProgressCard({
        title: "Demon is signing in",
        platform: "Sparx Reader",
        method: isMicrosoft ? "Microsoft" : "Normal",
        percent,
        status,
        cancelId: "cancel_task_btn"
      });
      try {
        if (!statusMsg) {
          statusMsg = await interaction.followUp({ ...payload, flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
        } else {
          await interaction.webhook.editMessage(statusMsg.id, payload);
        }
      } catch (e) {
        console.warn("[READER LOGIN CARD]", e.message);
      }
    };

    const notifyError = async (text, files = []) => {
      const normalizedFiles = (files || []).map((file, i) => {
        if (file instanceof AttachmentBuilder) return file;
        if (Buffer.isBuffer(file)) {
          return new AttachmentBuilder(file, { name: `error-${i}.jpg` });
        }
        if (file && Buffer.isBuffer(file.attachment)) {
          return new AttachmentBuilder(file.attachment, { name: file.name || `error-${i}.jpg` });
        }
        return file;
      }).filter(Boolean);

      // 1. Try ephemeral follow-up first if interaction token is still valid
      if (interaction && (interaction.deferred || interaction.replied)) {
        const sent = await interaction.followUp({
          content: text,
          files: normalizedFiles,
          flags: MessageFlags.Ephemeral,
        }).catch((e) => {
          console.warn("[NOTIFY ERROR] followUp failed:", e.message);
          return null;
        });
        if (sent) return;
      }

      // 2. Fallback to channel post by fetching channelId directly
      if (interaction?.channelId) {
        const ch = interaction.channel || await client.channels.fetch(interaction.channelId).catch(() => null);
        if (ch && ch.isTextBased()) {
          const chSent = await ch.send({
            content: `<@${interaction.user.id}> ${text}`,
            files: normalizedFiles,
          }).catch((e) => {
            console.warn("[NOTIFY ERROR] channel.send failed:", e.message);
            return null;
          });
          if (chSent) return;
        }
      }

      // 3. Final fallback to Direct Message
      if (interaction?.user) {
        await interaction.user.send({
          content: text,
          files: normalizedFiles,
        }).catch((e) => console.error("[NOTIFY ERROR] DM fallback failed:", e.message));
      }
    };

    const hardTimer = setTimeout(async () => {
      if (finished) return;
      finished = true;
      userSessions.delete(interaction.user.id);
      const files = [];
      const where = page ? page.url().split("?")[0] : "connecting to browser";
      if (page) {
        const buf = await Promise.race([page.screenshot({ type: "jpeg", quality: 80 }), new Promise(r => setTimeout(() => r(null), 3500))]).catch(() => null);
        if (buf) files.push({ attachment: buf, name: "login-error.jpg" });
        page.close().catch(() => {});
        page = null;
      }
      if (browser) await browser.close().catch(() => {});
      await notifyError("❌ Sparx Reader login timed out after 90s.\nStopped URL: " + where, files);
    }, 90000);

    try {
      await sendLoginCard(8, "Connecting to browser...");
      browser = await Promise.race([
        getLoginBrowser(),
        new Promise((_, rej) => setTimeout(() => rej(new Error("Browser connection timed out after 30s")), 30000))
      ]);
      if (finished) return;
      page = await Promise.race([
        browser.newPage(),
        new Promise((_, rej) => setTimeout(() => rej(new Error("Opening browser tab timed out after 15s")), 15000))
      ]);
      if (finished) return;

      await loginToReader(page, school, username, password, isMicrosoft, async (msg) => {
        console.log("[READER]", msg);
        await sendPlain(msg);
        const lower = String(msg).toLowerCase();
        let progress = 12;
        if (lower.includes("opening sparx")) progress = 18;
        else if (lower.includes("loaded page")) progress = 25;
        else if (lower.includes("pressing log in")) progress = 32;
        else if (lower.includes("looking for school")) progress = 40;
        else if (lower.includes("selecting school")) progress = 48;
        else if (lower.includes("microsoft login")) progress = 55;
        else if (lower.includes("typing username") || lower.includes("typing microsoft email")) progress = 62;
        else if (lower.includes("typing password")) progress = 72;
        else if (lower.includes("submitting login")) progress = 80;
        else if (lower.includes("verifying login")) progress = 86;
        await sendLoginCard(progress, String(msg).split("?")[0]);
      });
      if (finished) return;

      await sendLoginCard(90, "Signed in. Scanning your bookshelf...");
      let scraped = { name: "Student", coverImg: null, books: [] };
      for (let attempt = 0; attempt < 12; attempt++) {
        if (finished) return;
        await new Promise(r => setTimeout(r, 900));
        scraped = await page.evaluate(() => {
          const text = document.body ? document.body.innerText : "";
          const m = text.match(/(?:Hey|Hello|Hi)\s+([A-Za-z0-9_-]+)/i);
          const found = [];
          const seen = new Set();
          const ignoreRe = /sparx|logo|avatar|icon|cookie|profile|_astro|academy|trust|stack of books|map of the world|certified b corp|library|my books|continue reading|start reading|resume|settings|srp|points|log out|sign out|hello|hey |good morning|good afternoon|good evening|gold reader|silver reader|bronze reader|current task|choose|select|welcome|recently|home|reading|progress|leaderboard|help|menu/i;

          for (const img of document.querySelectorAll("img")) {
            const alt = (img.getAttribute("alt") || "").replace(/\s*book cover$/i, "").trim();
            if (alt.length > 2 && alt.length < 90 && !ignoreRe.test(alt) && !seen.has(alt.toLowerCase())) {
              seen.add(alt.toLowerCase());
              found.push({ title: alt, cover: img.src || null });
            }
          }

          for (const el of document.querySelectorAll("h1, h2, h3, h4, button, a, [role='button'], [aria-label], [class*='title' i], [class*='book' i]")) {
            const lines = (el.getAttribute("aria-label") || el.innerText || "").split("\n").map(s => s.trim()).filter(Boolean);
            for (const raw of lines) {
              if (raw.length > 2 && raw.length < 85 && !/^\d+/.test(raw) && !ignoreRe.test(raw) && !seen.has(raw.toLowerCase())) {
                seen.add(raw.toLowerCase());
                const cardImg = el.closest("div, li, a, button, section")?.querySelector("img")?.src || null;
                found.push({ title: raw, cover: cardImg });
              }
            }
          }

          const books = found.slice(0, 20).map((b, i) => ({ id: "book_" + i, title: b.title, cover: b.cover }));
          const coverImg = books.find(b => b.cover)?.cover || document.querySelector("main img")?.src || null;
          return { name: m ? m.at(1) : "Student", coverImg, books };
        }).catch(() => ({ name: "Student", coverImg: null, books: [] }));
        if (scraped.books.length > 0) break;
      }

      if (finished) return;
      finished = true;
      clearTimeout(hardTimer);

      const debugSnap = await page.evaluate(() => ({ url: location.href, title: document.title, text: (document.body?.innerText || "").slice(0, 600), imgs: Array.from(document.querySelectorAll("img")).map(i => ({ alt: i.alt, src: (i.src || "").slice(0, 80) })) })).catch(e => ({ err: e.message }));
      console.log("[READER DEBUG SNAP]", JSON.stringify(debugSnap));
      console.log("[READER BOOKS DETECTED]", JSON.stringify(scraped.books));
      const cookies = await page.cookies().catch(() => []);
      const books = scraped.books;
      const session = { platform: 'reader', school, username, password, isMicrosoft, cookies, studentName: scraped.name, books, selectedBookTitle: books[0]?.title || "Continue Current Book", readerTime: '30', readerWpm: '220', bookCoverUrl: scraped.coverImg };
      userSessions.set(interaction.user.id, session);
      saveState();
      await sendLoginCard(100, "Signed in successfully!");
      return await interaction.followUp({ ...buildReaderDashboard(session), flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
    } catch (err) {
if (finished) return;
finished = true;
clearTimeout(hardTimer);
userSessions.delete(interaction.user.id);
const files = [];
if (page) {
const buf = await Promise.race([page.screenshot({ type: "jpeg", quality: 80 }), new Promise(r => setTimeout(() => r(null), 3500))]).catch(() => null);
if (buf) files.push({ attachment: buf, name: "login-error.jpg" });
const stoppedUrl = page ? page.url().split(/[?#]/, 1)[0] : "Browser page unavailable";
page.close().catch(() => {});
page = null;
}
return await notifyError("❌ Sparx Reader login failed: " + err.message + "\nStopped URL: " + stoppedUrl, files);
} finally {
clearTimeout(hardTimer);
if (page) page.close().catch(() => {});
if (browser) await browser.close().catch(() => {});
}
}
upsertSavedAccount(interaction.user.id, { school, username, password, isMicrosoft });

  let browser;
  let page;
  let statusTicker;
  let seconds = 0;
  const updateLoginCard = async (percent, status) => {
    const payload = buildProgressCard({
      title: "Demon is signing in",
      platform: platform === "science" ? "Sparx Science" : "Sparx Maths",
      method: isMicrosoft ? "Microsoft" : "Normal",
      percent,
      status,
      cancelId: "cancel_task_btn"
    });
    await interaction.editReply(payload).catch(() => {});
  };

  try {
    await updateLoginCard(8, "Connecting to browser...");
    statusTicker = setInterval(() => {
      seconds += 5;
      const percent = Math.min(28, 8 + Math.floor(seconds / 5) * 2);
      updateLoginCard(percent, "Waiting for browser connection (" + seconds + "s)...");
    }, 5000);

    browser = await Promise.race([
      getLoginBrowser(),
      new Promise((_, reject) => setTimeout(() => reject(new Error("Browser connection timed out after 30s")), 30000))
    ]);
    clearInterval(statusTicker);
    await updateLoginCard(35, "Browser connected. Opening Sparx...");
    page = await Promise.race([
      browser.newPage(),
      new Promise((_, reject) => setTimeout(() => reject(new Error("Opening browser tab timed out after 15s")), 15000))
    ]);
    await updateLoginCard(48, "Signing in using " + (isMicrosoft ? "Microsoft" : "normal") + " login...");
    await loginToSparx(page, school, username, password, isMicrosoft);

    clearInterval(statusTicker);
    await updateLoginCard(88, "Signed in. Reading your homework list...");

    let scraped = { name: 'Student', homeworks: [] };
    for (let attempt = 0; attempt < 15; attempt++) {
      await new Promise(r => setTimeout(r, 800));
      try {
        scraped = await page.evaluate(() => {
          const text = document.body ? document.body.innerText : "";
          const nameMatch = text.match(/Hey\s+([A-Za-z0-9_-]+)/i);
          const name = nameMatch ? nameMatch.at(1) : "Student";
          const rawLines = text.split("\n").map(l => l.trim()).filter(Boolean);
          const homeworks = [];
          const seen = new Set();

          for (let i = 0; i < rawLines.length; i++) {
            const line = rawLines.at(i);
            if (/^(Homework due|Compulsory|XP Boost|Target)/i.test(line)) {
              if (!seen.has(line)) {
                seen.add(line);
                const nearby = rawLines.slice(i, i + 4).join(" ");
                const isDone = /100%|Completed/i.test(nearby);
                homeworks.push({ id: "hw_" + homeworks.length, title: line.slice(0, 95), completed: isDone });
              }
            }
          }
          return { name, homeworks };
        });
        if (scraped.name !== "Student" && scraped.homeworks.length > 0) break;
      } catch (e) {}
    }

    if (scraped.homeworks.length === 0 && scraped.name === "Student") {
      return await interaction.editReply({ content: "Could not load your Sparx dashboard — if your school uses Microsoft 365 (like Dean Trust), click the green **Microsoft Login** button instead of Sparx Login!" });
    }
    const firstIncomplete = scraped.homeworks.find(h => !h.completed);
    const session = {
      school, username, password, isMicrosoft,
      studentName: scraped.name,
      homeworks: scraped.homeworks,
      selectedHwId: firstIncomplete ? firstIncomplete.id : null,
      showCompleted: !firstIncomplete,
      speed: 'quick'
    };
    userSessions.set(interaction.user.id, session);
    saveState();
    await updateLoginCard(100, 'Signed in successfully!');
    await interaction.followUp({ ...buildSparxDashboard(session), flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
  } catch (err) {
    clearInterval(statusTicker);
    console.error('[LOGIN ERROR]', err);
    const files = err.screenshot ? [new AttachmentBuilder(Buffer.from(err.screenshot), { name: 'login_stuck.png' })] : [];
    await interaction.editReply({ content: 'Stopped early: ' + err.message, files });
  } finally {
    clearInterval(statusTicker);
    if (page) await page.close().catch(() => {});
    if (browser) await browser.close().catch(() => {});
  }
}

client.once('clientReady', async () => {
  console.log('[BOT ONLINE] Logged in as ' + client.user.tag);
  const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
  const cmd = new SlashCommandBuilder().setName('setup').setDescription('Post the Demon AI dashboard');
  const scrapeCmd = new SlashCommandBuilder().setName('scrape').setDescription('Extract text from a public webpage').addStringOption(option => option.setName('url').setDescription('Public HTTP or HTTPS webpage URL').setRequired(true));
  const browserAiCmd = new SlashCommandBuilder().setName('browser-ai').setDescription('Inspect a public webpage with Browserless and Groq vision')
    .addStringOption(option => option.setName('url').setDescription('Public HTTP or HTTPS webpage URL').setRequired(true))
    .addStringOption(option => option.setName('goal').setDescription('What should the AI look for?').setRequired(false));
  await rest.put(Routes.applicationCommands(process.env.CLIENT_ID), { body: [cmd.toJSON(), scrapeCmd.toJSON(), browserAiCmd.toJSON()] });
  console.log('Dashboard /setup command registered!');
});

client.on('interactionCreate', async (interaction) => {
  try {
    if (interaction.isChatInputCommand() && interaction.commandName === 'browser-ai') {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      try {
        const result = await inspectMyApp(
          interaction.options.getString('url', true),
          interaction.options.getString('goal') || 'Summarise this public webpage and identify its main interface elements.'
        );
        const summary = String(result.analysis?.summary || 'No summary returned.').slice(0, 1000);
        const nextStep = String(result.analysis?.nextStep || 'Review the webpage manually.').slice(0, 400);
        const blocked = result.cloudflare?.blocked || result.analysis?.cloudflareBlocked === true;
        const status = result.httpStatus ? 'HTTP ' + result.httpStatus : 'HTTP status unavailable';
        await interaction.editReply({
          content: '**Groq Browser AI**\\n' + '**Page:** ' + String(result.title || result.url).slice(0, 180) +
            '\\n**Connection:** Browserless • ' + status +
            (blocked ? '\\n⚠️ **Cloudflare protection detected.** The page screenshot was sent to Groq for analysis; complete any verification manually.' : '') +
            '\\n**Summary:** ' + summary + '\\n**Suggested next step:** ' + nextStep
        });
      } catch (error) {
        await interaction.editReply({ content: '❌ Browser AI: ' + String(error.message || error).slice(0, 1400) });
      }
      return;
    }

    if (interaction.isChatInputCommand() && interaction.commandName === 'scrape') {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      try {
        const result = await scrapePublicPage(interaction.options.getString('url', true));
        const content = result.text || 'No readable page text was found.';
        const safeTitle = result.title.replace(/[*_~`]/g, '');
        const output = '**' + safeTitle + '**\n' + '<' + result.url + '>\n\n' + content;
        await interaction.editReply({ content: output.slice(0, 1950) });
      } catch (error) {
        await interaction.editReply({ content: '❌ ' + String(error.message || error).slice(0, 1500) });
      }
      return;
    }

    if (interaction.isChatInputCommand() && interaction.commandName === 'setup') {
      const avatarUrl = client.user.displayAvatarURL();
      const setupContainer = new ContainerBuilder()
        .addSectionComponents(
          new SectionBuilder()
            .addTextDisplayComponents(
              new TextDisplayBuilder().setContent(
                "# Demon AI\n" +
                "Press **Join Queue** to choose a platform and begin.\n\n" +
                "• Saved accounts to avoid hassle\n" +
                "• Real-time question & task progress\n" +
                "• Customizable speed settings"
              )
            )
            .setThumbnailAccessory(new ThumbnailBuilder().setURL(avatarUrl))
        )
        .addSeparatorComponents(new SeparatorBuilder())
        .addActionRowComponents(
          new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('join_queue_btn').setLabel('Join Queue').setStyle(ButtonStyle.Primary)
          ),
          new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('saved_account_btn').setLabel('Saved Accounts').setEmoji('👥').setStyle(ButtonStyle.Secondary),
            new ButtonBuilder().setCustomId('settings_btn').setLabel('Settings').setEmoji('⚙️').setStyle(ButtonStyle.Secondary),
            new ButtonBuilder().setCustomId('check_account_btn').setLabel('Check Account').setEmoji('🔑').setStyle(ButtonStyle.Secondary)
          ),
          new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('check_queue_btn').setLabel('Check Queue').setEmoji('📋').setStyle(ButtonStyle.Secondary),
            new ButtonBuilder().setCustomId('help_btn').setLabel('Help').setEmoji('❓').setStyle(ButtonStyle.Secondary)
          )
        );

      await interaction.reply({
        flags: MessageFlags.IsComponentsV2,
        components: [setupContainer]
      });
      return;
    }

    if (interaction.isButton() && ['settings_btn', 'check_account_btn', 'check_queue_btn'].includes(interaction.customId)) {
      const list = getSavedList(interaction.user.id);
      const sess = userSessions.get(interaction.user.id);
      const msg = interaction.customId === 'settings_btn'
        ? '**Speed:** ' + (sess?.speed || 'quick') + ' • **Platform:** ' + (sess?.platform || 'maths')
        : interaction.customId === 'check_account_btn'
          ? (list.length ? '✅ **' + list.length + '** saved account(s) linked (' + list.map(a => a.username).join(', ') + ').' : '❌ No saved account linked yet. Click **Join Queue** first.')
          : '🟢 **Queue Status:** Active — **0** users ahead of you (Instant start).';
      return await interaction.reply({ content: msg, flags: 64 });
    }

    if (interaction.isButton() && interaction.customId === 'join_queue_btn') {
      const methodContainer = new ContainerBuilder()
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            "### Choose Login Method\nSelect how you sign in to Sparx:"
          )
        )
        .addActionRowComponents(
          new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('open_sparx_modal').setLabel('▷ Sparx Login').setStyle(ButtonStyle.Primary),
            new ButtonBuilder().setCustomId('open_ms_modal').setLabel('Microsoft Login').setEmoji('1525932056025235496').setStyle(ButtonStyle.Success)
          )
        );
      await interaction.reply({
        flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        components: [methodContainer]
      });
      return;
    }

    if (interaction.isButton()) {
if (interaction.customId === 'open_sparx_modal' || interaction.customId === 'open_ms_modal') {
        const isMs = interaction.customId === 'open_ms_modal';
        const list = getSavedList(interaction.user.id);
        const saved = list.find(a => !!a.isMicrosoft === isMs) || { school: '', username: '', password: '', platform: 'maths' };
        const modal = new ModalBuilder()
          .setCustomId(isMs ? 'ms_login_modal' : 'sparx_login_modal')
          .setTitle('Select Platform');

        const platformSelect = new StringSelectMenuBuilder()
          .setCustomId('platform_input')
          .setPlaceholder('— none from this list —')
          .addOptions([
            { label: 'Sparx Maths', value: 'maths', emoji: '🇲', default: (saved.platform || 'maths') === 'maths' },
            { label: 'Sparx Reader', value: 'reader', emoji: '🇷', default: saved.platform === 'reader' },
            { label: 'Sparx Science', value: 'science', emoji: '🇸', default: saved.platform === 'science' }
          ]);

        if (typeof LabelBuilder === "function" && typeof modal.addLabelComponents === "function") {
          modal.addLabelComponents(
            new LabelBuilder().setLabel("Platform").setStringSelectMenuComponent(platformSelect),
            new LabelBuilder().setLabel("School Name").setTextInputComponent(
              new TextInputBuilder().setCustomId("school_input").setStyle(TextInputStyle.Short).setValue(saved.school).setRequired(true)
            ),
            new LabelBuilder().setLabel("Username or Email").setTextInputComponent(
              new TextInputBuilder().setCustomId("username_input").setStyle(TextInputStyle.Short).setValue(saved.username).setRequired(true)
            ),
            new LabelBuilder().setLabel("Password").setTextInputComponent(
              new TextInputBuilder().setCustomId("password_input").setStyle(TextInputStyle.Short).setValue(saved.password).setRequired(true)
            )
          );
        } else {
          modal.setTitle(isMs ? "Microsoft Sparx Login" : "Sparx Login");
          modal.addComponents(
            new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("school_input").setLabel("School Name").setStyle(TextInputStyle.Short).setValue(saved.school).setRequired(true)),
            new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("username_input").setLabel("Username or Email").setStyle(TextInputStyle.Short).setValue(saved.username).setRequired(true)),
            new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("password_input").setLabel("Password").setStyle(TextInputStyle.Short).setValue(saved.password).setRequired(true))
          );
        }
        return await interaction.showModal(modal);
      }
if (interaction.customId === 'saved_account_btn' || interaction.customId === 'saved_account_btn_manage') {
return await interaction.reply(buildSavedAccountsMenu(interaction.user.id));
}
if (interaction.customId.startsWith('quick_login_saved_')) {
const idx = Number(interaction.customId.replace('quick_login_saved_', ''));
const list = getSavedList(interaction.user.id);
const acc = list[idx];
if (!acc) return await interaction.reply({ content: 'Saved account not found.', flags: 64 });
await interaction.deferUpdate();
return await performSparxLogin(interaction, acc);
}
if (interaction.customId.startsWith('delete_saved_')) {
const idx = Number(interaction.customId.replace('delete_saved_', ''));
const list = getSavedList(interaction.user.id);
list.splice(idx, 1);
savedAccounts.set(interaction.user.id, list);
saveState();
return await interaction.update({ ...buildSavedAccountsMenu(interaction.user.id), embeds: [] });
}
if (interaction.customId === 'help_btn') {
      const helpContainer = new ContainerBuilder()
        .addSectionComponents(
          new SectionBuilder()
            .addTextDisplayComponents(
              new TextDisplayBuilder().setContent(
                "## ❓ Demon AI • Help & Guide\n" +
                "**1. Join Queue**\nClick **▶ Join Queue** and choose **Sparx Login** or **Microsoft Login**, then enter your school details.\n\n" +
                "**2. Choose Homework & Speed**\nPick your due homework from the dropdown, select Quick, Normal, or Human speed, and click **▶ Start Task**.\n\n" +
                "**3. Live DM Progress**\nKeep your Direct Messages open so Demon AI can send live task progress bars as it solves each question."
              )
            )
            .setThumbnailAccessory(new ThumbnailBuilder().setURL(client.user.displayAvatarURL()))
        )
        .addSeparatorComponents(new SeparatorBuilder())
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent("-# Demon AI • Sparx Assistant")
        );
      return await interaction.reply({ flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral, components: [helpContainer] });
    }
    if (interaction.customId === 'toggle_completed_btn') {
const session = userSessions.get(interaction.user.id);
if (!session) return await interaction.reply({ content: 'Session expired. Log in again!', flags: 64 });
session.showCompleted = !session.showCompleted;
session.selectedHwId = null;
return await interaction.update(buildSparxDashboard(session));
}
if (interaction.customId === 'custom_wpm_btn') {
      const session = userSessions.get(interaction.user.id);
      const m = new ModalBuilder().setCustomId('custom_wpm_modal').setTitle('Set Custom Reading Speed (WPM)');
      m.addComponents(new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('wpm_input').setLabel('Words Per Minute (e.g. 150 - 800)').setStyle(TextInputStyle.Short).setValue(String(session?.readerWpm || '220')).setRequired(true)
      ));
      return await interaction.showModal(m);
    }
    if (interaction.customId === 'run_reader_btn') {
      const session = userSessions.get(interaction.user.id);
      if (!session) return await interaction.reply({ content: 'Session expired. Log in again!', flags: 64 });
      const started = new ContainerBuilder().setAccentColor(0xED4245).addTextDisplayComponents(new TextDisplayBuilder().setContent('### 📖 Sparx Reader started in Direct Messages!'));
      await interaction.update({ flags: MessageFlags.IsComponentsV2, components: [started] });
      runReaderInDM(interaction.user, session, getLoginBrowser).catch(err => interaction.user.send('Reader Error: ' + (err?.message || err)).catch(() => {}));
      return;
    }
    if (interaction.customId === 'switch_to_maths_btn') {
      const session = userSessions.get(interaction.user.id);
      if (!session) return await interaction.reply({ content: 'Session expired. Log in again!', flags: 64 });
      await interaction.deferUpdate();
      return await performSparxLogin(interaction, { ...session, platform: 'maths' });
    }
    if (interaction.customId === 'run_selected_hw_btn') {
const session = userSessions.get(interaction.user.id);
if (!session) return await interaction.reply({ content: 'Session expired — click Sparx Login once to refresh!', flags: 64 });
if (!session.selectedHwId && session.homeworks && session.homeworks.length > 0) {
const fallback = session.homeworks.find(h => !h.completed) || session.homeworks.at(0);
session.selectedHwId = fallback.id;
}
if (!session.selectedHwId) return await interaction.reply({ content: 'Select a homework first!', flags: 64 });
const targetHw = session.homeworks.find(h => h.id === session.selectedHwId);
const startedContainer = new ContainerBuilder()
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent("### 💬 Your task has started in Direct Messages!")
        );
      await interaction.update({
        flags: MessageFlags.IsComponentsV2,
        components: [startedContainer]
      });
runHomeworkInDM(interaction.user, session, targetHw).catch(async () => {
await interaction.followUp({
content: 'I could not send you a DM! Please enable Direct Messages from server members in your Discord Privacy Settings.',
flags: 64
});
});
return;
}
}
if (interaction.isStringSelectMenu()) {
if (interaction.customId === 'manage_saved_account_menu') {
      const idx = Number(interaction.values[0]);
      const list = getSavedList(interaction.user.id);
      const acc = list[idx];
      if (!acc) return await interaction.update({ ...buildSavedAccountsMenu(interaction.user.id), embeds: [] });

      const baseMenu = buildSavedAccountsMenu(interaction.user.id, idx);
      const container = baseMenu.components[0];
      container
        .addSeparatorComponents(new SeparatorBuilder())
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            `**Selected:** ${acc.isMicrosoft ? 'Microsoft' : 'Sparx'} — **${acc.username}** (${acc.school})`
          )
        )
        .addActionRowComponents(
          new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('quick_login_saved_' + idx).setLabel('▶ Sign In').setStyle(ButtonStyle.Success),
            new ButtonBuilder().setCustomId('delete_saved_' + idx).setLabel('🗑 Delete').setStyle(ButtonStyle.Danger)
          )
        );

      return await interaction.update({
        flags: MessageFlags.IsComponentsV2,
        embeds: [],
        components: [container]
      });
    }

    if (interaction.customId === 'select_homework_menu') {
const val = interaction.values.at(0);
session.selectedHwId = val === 'none_completed' ? null : val;
return await interaction.update(buildSparxDashboard(session));
}
if (interaction.customId === 'select_reader_book_menu') { if (!session) return await interaction.reply({ content: "Session expired after restart. Log in again!", flags: 64 }); session.selectedBookTitle = interaction.values.at(0); const picked = (session.books || []).find(b => b.title === session.selectedBookTitle); if (picked?.cover) session.bookCoverUrl = picked.cover; return await interaction.update(buildReaderDashboard(session)); }
    if (interaction.customId === 'select_reader_time_menu') { if (!session) return await interaction.reply({ content: "Session expired after restart. Log in again!", flags: 64 }); session.readerTime = interaction.values.at(0); return await interaction.update(buildReaderDashboard(session)); }
    if (interaction.customId === 'select_reader_wpm_menu') { if (!session) return await interaction.reply({ content: "Session expired after restart. Log in again!", flags: 64 }); const val = interaction.values.at(0); if (val === 'custom_wpm') { const m = new ModalBuilder().setCustomId('custom_wpm_modal').setTitle('Custom Reading Speed (WPM)'); m.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('wpm_input').setLabel('Words Per Minute (50 - 2000)').setStyle(TextInputStyle.Short).setValue(String(session.readerWpm || '220')).setRequired(true))); return await interaction.showModal(m); } session.readerWpm = val; saveState(); return await interaction.update(buildReaderDashboard(session)); }
    if (interaction.customId === 'select_reader_task_menu') { session.readerTask = interaction.values.at(0); return await interaction.update(buildReaderDashboard(session)); }
    if (interaction.customId === 'select_speed_menu') {
session.speed = interaction.values.at(0);
return await interaction.update(buildSparxDashboard(session));
}
}
if (interaction.isModalSubmit() && interaction.customId === 'custom_wpm_modal') {
      const session = userSessions.get(interaction.user.id);
      if (!session) return await interaction.reply({ content: 'Session expired. Log in again!', flags: 64 });
      const raw = interaction.fields.getTextInputValue('wpm_input').replace(/[^0-9]/g, '');
      const wpmNum = Math.max(50, Math.min(2000, Number(raw) || 220));
      session.readerWpm = String(wpmNum);
      saveState();
      return await interaction.update(buildReaderDashboard(session));
    }
    if (interaction.isModalSubmit() && (interaction.customId === 'sparx_login_modal' || interaction.customId === 'ms_login_modal')) {
await interaction.deferReply({ flags: 64 });
const isMicrosoft = interaction.customId === 'ms_login_modal';
const school = interaction.fields.getTextInputValue('school_input');
const username = interaction.fields.getTextInputValue('username_input');
const password = interaction.fields.getTextInputValue('password_input');
      let platform = 'maths';
      try {
        const f = interaction.fields.getField?.('platform_input') || interaction.fields.fields?.get('platform_input');
        const arr = f?.values ? Array.from(f.values) : (interaction.fields.getStringSelectValues ? Array.from(interaction.fields.getStringSelectValues('platform_input')) : []);
        if (arr.length > 0) platform = arr.shift();
        else if (typeof f?.value === 'string' && f.value) platform = f.value;
      } catch (e) {}
      console.log('[MODAL PLATFORM]', platform);
      await performSparxLogin(interaction, { school, username, password, isMicrosoft, platform });
}
} catch (err) {
console.error('[INTERACTION ERROR]', err);
}
});

async function runTaskWithProgress(interaction, { title, platform, method, steps }) {
  const taskId = interaction.user.id;
  const state = { cancelled: false };
  activeTasks.set(taskId, state);

  const sendCard = async (percent, status) => {
    const payload = buildProgressCard({
      title,
      platform,
      method,
      percent,
      status,
      cancelId: "cancel_task_btn",
    });
    if (!interaction.deferred && !interaction.replied) {
      await interaction.reply({ ...payload, flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral }).catch(() => {});
    } else {
      await interaction.editReply(payload).catch(() => {});
    }
  };

  try {
    for (const step of steps) {
      if (state.cancelled) {
        await sendCard(step.percent || 0, "Cancelled by user.");
        return { cancelled: true };
      }
      await sendCard(step.percent, step.label);
      if (typeof step.run === "function") {
        await step.run(state);
      }
    }
    if (!state.cancelled) {
      await sendCard(100, "Completed!");
    }
    return { cancelled: state.cancelled };
  } finally {
    activeTasks.delete(taskId);
  }
}

client.login(process.env.DISCORD_TOKEN);
