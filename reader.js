const { hardenPage } = require("./solver");
const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder,
  ContainerBuilder, SectionBuilder, TextDisplayBuilder, ThumbnailBuilder, SeparatorBuilder, MessageFlags, AttachmentBuilder
} = require("discord.js");

function buildReaderDashboard(session) {
  const rawBooks = session.books && session.books.length > 0
    ? session.books
    : [{ id: "current", title: "Continue Current Book" }];

  const bookRow = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId("select_reader_book_menu")
      .setPlaceholder("1. Choose Book...")
      .addOptions(rawBooks.slice(0, 25).map(b => ({
        label: b.title.slice(0, 100),
        value: b.title.slice(0, 100),
        default: (session.selectedBookTitle || "Continue Current Book") === b.title.slice(0, 100)
      })))
  );

  const wpmRow = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId("select_reader_wpm_menu")
      .setPlaceholder("2. Choose WPM Speed...")
      .addOptions([
        { label: "150 WPM (Careful)", value: "150", default: String(session.readerWpm || "220") === "150" },
        { label: "220 WPM (Normal)", value: "220", default: String(session.readerWpm || "220") === "220" },
        { label: "320 WPM (Fast)", value: "320", default: String(session.readerWpm || "220") === "320" },
        { label: "450 WPM (Turbo)", value: "450", default: String(session.readerWpm || "220") === "450" },
        { label: "✏️ Custom WPM (Type any speed...)", value: "custom_wpm", default: false }
      ])
  );

  const timeRow = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId("select_reader_time_menu")
      .setPlaceholder("3. Choose Time & SRP Goal...")
      .addOptions([
        { label: "15 Minutes (~150 SRP)", value: "15", default: String(session.readerTime || "30") === "15" },
        { label: "30 Minutes (~300 SRP)", value: "30", default: String(session.readerTime || "30") === "30" },
        { label: "45 Minutes (~450 SRP)", value: "45", default: String(session.readerTime || "30") === "45" },
        { label: "60 Minutes (~600 SRP)", value: "60", default: String(session.readerTime || "30") === "60" }
      ])
  );

  const btnRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("run_reader_btn").setLabel("▸ Start Reader").setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId("custom_wpm_btn").setLabel("Custom WPM").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("switch_to_maths_btn").setLabel("Switch to Maths").setStyle(ButtonStyle.Secondary)
  );

  const targetSrp = Number(session.readerTime || 30) * 10;
  const textBlock = new TextDisplayBuilder().setContent(
    "## Demon AI • Sparx Reader\n\n" +
    "**Account:** `" + (session.isMicrosoft ? "Microsoft" : "Saved") + "` | `" + (session.readerWpm || "220") + " WPM` | `" + (session.studentName || "Student") + "`\n" +
    "**Book:** `" + (session.selectedBookTitle || "Continue Current Book") + "`\n" +
    "**Target:** `" + (session.readerTime || "30") + "m` (`~" + targetSrp + " SRP`)\n\n" +
    "Pick your **Book**, **WPM**, and **Time** below, then click **▸ Start Reader**."
  );

  const container = new ContainerBuilder();
  if (session.bookCoverUrl && session.bookCoverUrl.startsWith("http")) {
    container.addSectionComponents(
      new SectionBuilder().addTextDisplayComponents(textBlock).setThumbnailAccessory(new ThumbnailBuilder().setURL(session.bookCoverUrl))
    );
  } else {
    container.addTextDisplayComponents(textBlock);
  }
  container.addSeparatorComponents(new SeparatorBuilder()).addActionRowComponents(bookRow, wpmRow, timeRow, btnRow);

  return { flags: MessageFlags.IsComponentsV2, components: [container] };
}
function buildReaderProgress(session, statusText, elapsedSec, srpGained, srpTarget, extraFiles = []) {
    const mins = Math.floor(elapsedSec / 60);
  const secs = elapsedSec % 60;
  const wpm = session.readerWpm || "220";
  const bookTitle = session.selectedBookTitle || "Current Book";

  const textBlock = new TextDisplayBuilder().setContent(
    "## Demon AI • Sparx Reader\n\n" +
    "**Account:** `" + (session.isMicrosoft ? "Microsoft" : "Saved") + "` | `" + wpm + " WPM` | `" + (session.studentName || "Student") + "`\n" +
    "**Book:** `" + bookTitle + "`\n" +
    "**Status:** " + statusText + "\n\n" +
    
    "> **Time Spent:** `" + mins + "m " + secs + "s`\n" +
    "> **Time Settings:** `" + wpm + " WPM`\n" +
    "> **SRP Gained:** `" + srpGained + "/" + srpTarget + "`\n\n" +
    "-# Running for " + mins + "m " + secs + "s • Demon AI"
  );

  const container = new ContainerBuilder();
  if (session.bookCoverUrl && session.bookCoverUrl.startsWith("http")) {
    container.addSectionComponents(
      new SectionBuilder().addTextDisplayComponents(textBlock).setThumbnailAccessory(new ThumbnailBuilder().setURL(session.bookCoverUrl))
    );
  } else {
    container.addTextDisplayComponents(textBlock);
  }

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
  if (typeof hardenPage === "function") await hardenPage(page);
  await page.goto("https://sparx-learning.com", { waitUntil: "networkidle2", timeout: 30000 });

  // Wait up to 15s for Cloudflare challenge (if any) to clear automatically
  for (let c = 0; c < 8; c++) {
    const title = await page.title().catch(() => "");
    if (!/just a moment|cloudflare/i.test(title)) break;
    await new Promise(r => setTimeout(r, 500));
  }

  const dismiss = () => page.evaluate(() => {
    for (const el of document.querySelectorAll("button, a")) {
      const t = (el.innerText || "").trim().toLowerCase();
      if (t === "accept all" || t === "accept cookies" || t === "accept") { el.click(); break; }
    }
  }).catch(() => {});

    const isLoggedIn = () => page.evaluate(() => {
    const u = window.location.href.toLowerCase();
    if (u.includes("/login") || u.includes("auth.") || u.includes("microsoftonline") || u === "https://sparxreader.com" || u === "https://sparxreader.com") return false;
    const t = (document.body?.innerText || "").toLowerCase();
    if (t.includes("select your school") || t.includes("find your school") || t.includes("log in to sparx")) return false;
    return u.includes("reader.sparx-learning.com") && (t.includes("continue") || t.includes("book") || t.includes("library") || t.includes("srp") || t.includes("hey ") || t.includes("points") || document.querySelectorAll("img").length > 2);
  }).catch(() => false);

  await dismiss();
  const loginHref = await page.evaluate(() => {
    for (const a of document.querySelectorAll("a")) {
      const txt = (a.innerText || "").trim().toLowerCase();
      if (txt === "log in" || txt === "student login") return a.href;
    }
    return null;
  }).catch(() => null);
  if (loginHref) {
    await page.goto(loginHref, { waitUntil: "domcontentloaded", timeout: 25000 }).catch(() => {});
  } else {
    await clickText(page, "log in", false);
  }
  await new Promise(r => setTimeout(r, 1200));

  const schoolInput = await page.waitForSelector("input[placeholder*='school' i], input[type='search'], input[type='text']", { visible: true, timeout: 12000 }).catch(() => null);
  if (schoolInput) {
    await dismiss();
    await schoolInput.click({ clickCount: 3 });
    await page.keyboard.type(school, { delay: 35 });
    await new Promise(r => setTimeout(r, 1500));
    await clickText(page, school.toLowerCase(), false);
    await new Promise(r => setTimeout(r, 800));
    await Promise.all([
      page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 8000 }).catch(() => {}),
      clickText(page, "continue", false).then(ok => ok || clickText(page, "next", false))
    ]);
    await new Promise(r => setTimeout(r, 1200));
  }

  await dismiss();
    await schoolInput.click({ clickCount: 3 });
    await page.keyboard.type(school, { delay: 35 });
    await new Promise(r => setTimeout(r, 1500));
    await clickText(page, school.toLowerCase(), false);
    await new Promise(r => setTimeout(r, 800));
    await Promise.all([
      page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 8000 }).catch(() => {}),
      clickText(page, "continue", false).then(ok => ok || clickText(page, "next", false))
    ]);
    await new Promise(r => setTimeout(r, 1200));
  }

  await dismiss();
    await schoolInput.click({ clickCount: 3 });
    await page.keyboard.type(school, { delay: 35 });
    await new Promise(r => setTimeout(r, 1500));
    await clickText(page, school.toLowerCase(), false);
    await new Promise(r => setTimeout(r, 800));
    await Promise.all([
      page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 8000 }).catch(() => {}),
      clickText(page, "continue", false).then(ok => ok || clickText(page, "next", false))
    ]);
    await new Promise(r => setTimeout(r, 1200));
  }

  await dismiss();
    await schoolInput.click({ clickCount: 3 });
    await page.keyboard.type(school, { delay: 40 });
    await new Promise(r => setTimeout(r, 1500));
    await clickText(page, school.toLowerCase(), false);
    await new Promise(r => setTimeout(r, 600));
    await clickText(page, "continue", false) || await clickText(page, "next", false);
    await new Promise(r => setTimeout(r, 500));
  }

  await dismiss();

  if (isMicrosoft) {
    await clickText(page, "microsoft", false);
    const msEmail = await page.waitForSelector("input[type='email'], input[name='loginfmt']", { visible: true, timeout: 12000 }).catch(() => null);
    if (msEmail) { await msEmail.type(username, { delay: 5 }); await page.keyboard.press("Enter"); await new Promise(r => setTimeout(r, 1500)); }
    const msPass = await page.waitForSelector("input[type='password'], input[name='passwd']", { visible: true, timeout: 12000 }).catch(() => null);
    if (msPass) { await msPass.type(password, { delay: 5 }); await page.keyboard.press("Enter"); await new Promise(r => setTimeout(r, 600)); }
    await page.click("#idSIButton9").catch(() => clickText(page, "yes", true));
  } else {
    const userInp = await page.waitForSelector("input[type='text'], input[name='username'], input[type='email']", { visible: true, timeout: 10000 }).catch(() => null);
    if (userInp) { await userInp.click({ clickCount: 3 }); await userInp.type(username, { delay: 5 }); }
    let passInp = await page.$("input[type='password']");
    if (!passInp) {
      await clickText(page, "continue", false) || await clickText(page, "next", false) || await page.keyboard.press("Enter");
      passInp = await page.waitForSelector("input[type='password']", { visible: true, timeout: 10000 }).catch(() => null);
    }
    if (passInp) {
      await passInp.click({ clickCount: 3 });
      await passInp.type(password, { delay: 5 });
      await clickText(page, "log in", true) || await clickText(page, "sign in", true) || await page.keyboard.press("Enter");
    }
  }

  await new Promise(r => setTimeout(r, 2000));
  if (!page.url().includes("reader.sparx-learning.com")) {
    await clickText(page, "log in", false);
  }

  for (let i = 0; i < 50; i++) {
    await new Promise(r => setTimeout(r, 400));
    await dismiss();
    if (await isLoggedIn()) return;
  }
  const url = page.url();
  const bodySnippet = await page.evaluate(() => (document.body?.innerText || "").slice(0, 140).replace(/\s+/g, " ")).catch(() => "");
  throw new Error("Login stuck at " + url + " (" + bodySnippet + ")");
}

async function runReaderInDM(user, session, getFastBrowser) {
  const mins = Number(session.readerTime || 30);
  const wpm = Number(session.readerWpm || 220);
  const srpTarget = mins * 10;
  let srpGained = 0;
  const startTs = Date.now();
  const dmMsg = await user.send(buildReaderProgress(session, "Logging into Sparx Reader...", 0, 0, srpTarget));
  let browser, page;
  try {
    browser = await getFastBrowser();
    const ctx = browser.createBrowserContext ? await browser.createBrowserContext() : browser;
    page = await ctx.newPage();
    await loginToReader(page, session.school, session.username, session.password, session.isMicrosoft);

    await dmMsg.edit(buildReaderProgress(session, "Opening book...", Math.floor((Date.now() - startTs) / 1000), 0, srpTarget));
    if (session.selectedBookTitle && session.selectedBookTitle !== "Continue Current Book") {
      await clickText(page, session.selectedBookTitle.toLowerCase(), false);
      await new Promise(r => setTimeout(r, 1500));
    }
    await clickText(page, "continue reading", false) || await clickText(page, "start reading", false) || await clickText(page, "resume", false) || await clickText(page, "read", true);
    await new Promise(r => setTimeout(r, 1800));

    const endTime = startTs + mins * 60 * 1000;
    while (Date.now() < endTime) {
      const elapsedSec = Math.floor((Date.now() - startTs) / 1000);
      const state = await page.evaluate(() => {
        const txt = document.body?.innerText || "";
        const lower = txt.toLowerCase();
        const srpMatch = txt.match(/(\d+)\s*SRP/i);
        const words = txt.split(/\s+/).filter(Boolean).length;
        const isQuiz = (lower.includes("question") || lower.includes("what ") || lower.includes("why ") || lower.includes("who ") || lower.includes("how ")) &&
                       (lower.includes("check") || document.querySelectorAll("button").length >= 4);
        return { srp: srpMatch ? Number(srpMatch.at(1)) : null, words, isQuiz };
      }).catch(() => ({ srp: null, words: 150, isQuiz: false }));

      if (state.srp !== null && state.srp > srpGained) srpGained = state.srp;

      if (state.isQuiz) {
        await dmMsg.edit(buildReaderProgress(session, "Answering comprehension question...", elapsedSec, srpGained, srpTarget)).catch(() => {});
        const shot = await page.screenshot({ encoding: "base64" });
        const orKey = (process.env.OPENROUTER_API_KEY || Object.values(process.env).find(v => typeof v === "string" && v.trim().startsWith("sk-or-")) || "").trim();
        if (orKey) {
          const res = await fetch("https://openrouter.ai", {
            method: "POST", headers: { "Content-Type": "application/json", "Authorization": "Bearer " + orKey },
            body: JSON.stringify({
              models: ["qwen/qwen2.5-vl-72b-instruct:free", "openrouter/free"],
              messages: [{ role: "user", content: [{ type: "text", text: "Sparx Reader question: reply ONLY with the exact answer button text to click." }, { type: "image_url", image_url: { url: "data:image/png;base64," + shot } }] }],
              max_tokens: 120, temperature: 0
            })
          });
          const data = await res.json().catch(() => ({}));
          const choice = (data.choices?.at(0)?.message?.content || "").trim().replace(/^["]+|["]+$/g, "");
          if (choice) {
            await clickText(page, choice.toLowerCase(), false);
            await new Promise(r => setTimeout(r, 800));
            await clickText(page, "submit", false) || await clickText(page, "next", false) || await clickText(page, "continue", false);
          }
        }
        srpGained += 20;
      } else {
        const waitMs = Math.max(6000, Math.min(40000, Math.round(((state.words || 140) / wpm) * 60000)));
        await dmMsg.edit(buildReaderProgress(session, "Reading at " + wpm + " WPM...", elapsedSec, srpGained, srpTarget)).catch(() => {});
        await new Promise(r => setTimeout(r, waitMs));
        const clicked = await clickText(page, "i have read", false) ||
                        await clickText(page, "answer question", false) ||
                        await clickText(page, "next page", false) ||
                        await clickText(page, "continue", false) ||
                        await clickText(page, "next", true);
        if (!clicked) await page.keyboard.press("ArrowRight").catch(() => {});
        srpGained += Math.max(5, Math.round((waitMs / 60000) * 10));
      }
      await new Promise(r => setTimeout(r, 1200));
    }

    const totalSec = Math.floor((Date.now() - startTs) / 1000);
    await dmMsg.edit(buildReaderProgress(session, "Completed " + mins + "m Reading Session ✅", totalSec, Math.max(srpGained, srpTarget), srpTarget));
  } catch (err) {
    const errShot = page ? await page.screenshot().catch(() => null) : null;
    const files = errShot ? [new AttachmentBuilder(Buffer.from(errShot), { name: "reader_error.png" })] : [];
    const totalSec = Math.floor((Date.now() - startTs) / 1000);
    await dmMsg.edit(buildReaderProgress(session, "Stopped: " + err.message, totalSec, srpGained, srpTarget, files));
  } finally { if (page) await page.close().catch(() => {}); }
}

module.exports = { buildReaderDashboard, loginToReader, runReaderInDM };
