const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder,
  ContainerBuilder, TextDisplayBuilder, SeparatorBuilder, MessageFlags, AttachmentBuilder
} = require("discord.js");

function buildReaderDashboard(session) {
  const rawBooks = session.books && session.books.length > 0
    ? session.books
    : [{ id: "current", title: "Continue Current Book" }];

  const bookRow = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId("select_reader_book_menu")
      .setPlaceholder("1. Choose your book...")
      .addOptions(rawBooks.slice(0, 25).map(b => ({
        label: b.title.slice(0, 100),
        value: b.title.slice(0, 100),
        default: (session.selectedBookTitle || "Continue Current Book") === b.title.slice(0, 100)
      })))
  );

  const timeRow = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId("select_reader_time_menu")
      .setPlaceholder("2. Choose reading time...")
      .addOptions([
        { label: "15 Minutes (~150 SRP)", value: "15", default: String(session.readerTime || "30") === "15" },
        { label: "30 Minutes (~300 SRP)", value: "30", default: String(session.readerTime || "30") === "30" },
        { label: "45 Minutes (~450 SRP)", value: "45", default: String(session.readerTime || "30") === "45" },
        { label: "60 Minutes (~600 SRP)", value: "60", default: String(session.readerTime || "30") === "60" }
      ])
  );
  const taskRow = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId("select_reader_task_menu")
      .setPlaceholder("3. Choose task mode...")
      .addOptions([
        { label: "Read + Comprehension Quizzes", value: "read_and_quiz", default: (session.readerTask || "read_and_quiz") === "read_and_quiz" },
        { label: "Weekly SRP Target Mode", value: "weekly_target", default: session.readerTask === "weekly_target" },
        { label: "Reading Pages Only", value: "read_only", default: session.readerTask === "read_only" }
      ])
  );

  const btnRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("run_reader_btn").setLabel("▸ Start Reader").setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId("switch_to_maths_btn").setLabel("Switch to Maths").setStyle(ButtonStyle.Secondary)
  );

  const taskLabel = session.readerTask === "weekly_target" ? "Weekly SRP Target" : session.readerTask === "read_only" ? "Reading Pages Only" : "Read + Comprehension Quizzes";
  const container = new ContainerBuilder()
    .setAccentColor(0xED4245)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        "## 📖 " + (session.studentName ? session.studentName + "'s " : "") + "Sparx Reader Setup\n" +
        "School: `" + session.school + "`\n" +
        "• **Book:** " + (session.selectedBookTitle || "Continue Current Book") + "\n" +
        "• **Time:** " + (session.readerTime || "30") + " Minutes\n" +
        "• **Task:** " + taskLabel + "\n\n" +
        "Configure your **Book**, **Time**, and **Task** below, then press **▸ Start Reader**."
      )
    )
    .addSeparatorComponents(new SeparatorBuilder())
    .addActionRowComponents(bookRow, timeRow, taskRow, btnRow);

  return { flags: MessageFlags.IsComponentsV2, components: [container] };
}
function buildReaderProgress(bookTitle, statusText, done, total, extraFiles = []) {
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  const filled = Math.round(pct / 10);
  const bar = "🟩".repeat(filled) + "⬛".repeat(10 - filled);
  const container = new ContainerBuilder()
    .setAccentColor(0xED4245)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        "## 📖 Sparx Reader • " + bookTitle + "\n" +
        "**Status:** " + statusText + "\n\n" +
        "**Reading Progress** (" + done + "/" + total + ") " + bar + " **" + pct + "%**"
      )
    )
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(new TextDisplayBuilder().setContent("-# Demon AI • Live Sparx Reader Progress"));

  const payload = { flags: MessageFlags.IsComponentsV2, components: [container] };
  if (extraFiles.length) payload.files = extraFiles;
  return payload;
}

async function clickText(page, targetLower, exact = false) {
  const pt = await page.evaluate((t, ex) => {
    for (const el of document.querySelectorAll("button, a, div, span, li")) {
      const r = el.getBoundingClientRect();
      const txt = (el.innerText || "").trim().toLowerCase();
      if (r.width > 10 && r.height > 10 && el.children.length <= 3 && (ex ? txt === t : txt.includes(t))) {
        return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
      }
    }
    return null;
  }, targetLower, exact).catch(() => null);
  if (pt) { await page.mouse.click(pt.x, pt.y); return true; }
  return false;
}
async function loginToReader(page, school, username, password, isMicrosoft) {
  await page.goto("https://sparx-learning.com", { waitUntil: "domcontentloaded", timeout: 30000 });
  await new Promise(r => setTimeout(r, 1500));
  await clickText(page, "log in", true) || await clickText(page, "student login", true);
  await new Promise(r => setTimeout(r, 1200));

  const schoolInput = await page.$("input[type='search'], input[type='text']");
  if (schoolInput) {
    await schoolInput.click({ clickCount: 3 });
    await page.keyboard.type(school, { delay: 45 });
    await new Promise(r => setTimeout(r, 900));
    await clickText(page, school.toLowerCase(), false);
    await new Promise(r => setTimeout(r, 600));
    await clickText(page, "continue", true) || await clickText(page, "next", true);
    await new Promise(r => setTimeout(r, 1200));
  }

  if (isMicrosoft) {
    await clickText(page, "microsoft", false);
    await new Promise(r => setTimeout(r, 2000));
    const msEmail = await page.waitForSelector("input[type='email'], input[name='loginfmt']", { timeout: 12000 }).catch(() => null);
    if (msEmail) { await msEmail.type(username, { delay: 40 }); await page.keyboard.press("Enter"); await new Promise(r => setTimeout(r, 1800)); }
    const msPass = await page.waitForSelector("input[type='password'], input[name='passwd']", { timeout: 12000 }).catch(() => null);
    if (msPass) { await msPass.type(password, { delay: 40 }); await page.keyboard.press("Enter"); await new Promise(r => setTimeout(r, 2200)); }
    await page.click("#idSIButton9").catch(() => clickText(page, "yes", true));
    await new Promise(r => setTimeout(r, 2500));
  } else {
    const userInp = await page.waitForSelector("input[type='text']", { timeout: 10000 }).catch(() => null);
    if (userInp) { await userInp.click({ clickCount: 3 }); await userInp.type(username, { delay: 40 }); }
    const passInp = await page.waitForSelector("input[type='password']", { timeout: 10000 }).catch(() => null);
    if (passInp) { await passInp.click({ clickCount: 3 }); await passInp.type(password, { delay: 40 }); await page.keyboard.press("Enter"); await new Promise(r => setTimeout(r, 2500)); }
  }
}
async function runReaderInDM(user, session, getFastBrowser) {
  const mins = Number(session.readerTime || 30);
  const taskMode = session.readerTask || "read_and_quiz";
  const bookTitle = session.selectedBookTitle || "Current Book";
  const totalSteps = Math.max(4, Math.round(mins / 3));
  const dmMsg = await user.send(buildReaderProgress(bookTitle, "Connecting to Sparx Reader...", 0, totalSteps));
  let browser, page;
  try {
    browser = await getFastBrowser();
    const ctx = browser.createBrowserContext ? await browser.createBrowserContext() : browser;
    page = await ctx.newPage();
    await loginToReader(page, session.school, session.username, session.password, session.isMicrosoft);
    await dmMsg.edit(buildReaderProgress(bookTitle, "Opening book & starting " + mins + "m session...", 0, totalSteps));
    if (bookTitle !== "Continue Current Book") { await clickText(page, bookTitle.toLowerCase(), false); await new Promise(r => setTimeout(r, 1500)); }
    await clickText(page, "continue reading", false) || await clickText(page, "start reading", false) || await clickText(page, "read", true);
    await new Promise(r => setTimeout(r, 1500));

    const endTime = Date.now() + mins * 60 * 1000;
    let step = 0;
    while (Date.now() < endTime) {
      step++;
      const curDone = Math.min(step, totalSteps - 1);
      const remMins = Math.max(1, Math.ceil((endTime - Date.now()) / 60000));
      const isQuiz = await page.evaluate(() => (document.body?.innerText || "").toLowerCase().includes("question") && document.querySelectorAll("button").length >= 4).catch(() => false);
      if (isQuiz && taskMode !== "read_only") {
        await dmMsg.edit(buildReaderProgress(bookTitle, "Answering quiz (" + remMins + "m left)...", curDone, totalSteps)).catch(() => {});
        const shot = await page.screenshot({ encoding: "base64" });
        const orKey = (process.env.OPENROUTER_API_KEY || Object.values(process.env).find(v => typeof v === "string" && v.trim().startsWith("sk-or-")) || "").trim();
        if (orKey) {
          const res = await fetch("https://openrouter.ai", {
            method: "POST", headers: { "Content-Type": "application/json", "Authorization": "Bearer " + orKey },
            body: JSON.stringify({ models: ["qwen/qwen2.5-vl-72b-instruct:free", "openrouter/free"], messages: [{ role: "user", content: [{ type: "text", text: "Reply ONLY with the exact option text to click." }, { type: "image_url", image_url: { url: "data:image/png;base64," + shot } }] }], max_tokens: 120, temperature: 0 })
          });
          const data = await res.json().catch(() => ({}));
          const choice = (data.choices?.at(0)?.message?.content || "").trim().replace(/^["]+|["]+$/g, "");
          if (choice) { await clickText(page, choice.toLowerCase(), false); await new Promise(r => setTimeout(r, 800)); await clickText(page, "submit", true) || await clickText(page, "next", true) || await clickText(page, "continue", true); }
        }
      } else {
        await dmMsg.edit(buildReaderProgress(bookTitle, "Reading pages (" + remMins + "m left)...", curDone, totalSteps)).catch(() => {});
        await new Promise(r => setTimeout(r, 18000));
        const turned = await clickText(page, "next page", false) || await clickText(page, "next", true) || await clickText(page, "continue", true);
        if (!turned) await page.keyboard.press("ArrowRight").catch(() => {});
      }
      await new Promise(r => setTimeout(r, 1500));
    }
    await dmMsg.edit(buildReaderProgress(bookTitle, "Completed " + mins + "m Reading Session ✅", totalSteps, totalSteps));
  } catch (err) {
    const errShot = page ? await page.screenshot().catch(() => null) : null;
    const files = errShot ? [new AttachmentBuilder(Buffer.from(errShot), { name: "reader_error.png" })] : [];
    await dmMsg.edit(buildReaderProgress(bookTitle, "Stopped: " + err.message, 0, totalSteps, files));
  } finally { if (page) await page.close().catch(() => {}); }
}

module.exports = { buildReaderDashboard, loginToReader, runReaderInDM };
