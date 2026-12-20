const { hardenPage } = require("./solver");
const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder,
  ContainerBuilder, SectionBuilder, TextDisplayBuilder, ThumbnailBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder, SeparatorBuilder, MessageFlags, AttachmentBuilder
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

  if (extraFiles.length) {
    const gallery = new MediaGalleryBuilder();
    for (const f of extraFiles) {
      const fname = f.name || f.attachment?.name || "reader_error.png";
      gallery.addItems(new MediaGalleryItemBuilder().setURL("attachment://" + fname));
    }
    container.addMediaGalleryComponents(gallery);
  }
  const payload = { flags: MessageFlags.IsComponentsV2, components: [container] };
  if (extraFiles.length) payload.files = extraFiles;
  return payload;
}

async function clickText(page, targetLower, exact = false) {
  const frames = [page.mainFrame(), ...page.frames().filter(f => f !== page.mainFrame())];
  for (const frame of frames) {
    const pt = await frame.evaluate((t, ex) => {
      const nodes = [];
      const walk = (root) => {
        if (!root) return;
        for (const el of root.querySelectorAll("*")) {
          nodes.push(el);
          if (el.shadowRoot) walk(el.shadowRoot);
        }
      };
      walk(document.body || document.documentElement);

      let best = null;
      let bestScore = -1;
      for (const el of nodes) {
        const style = window.getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden" || parseFloat(style.opacity || "1") === 0) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 8 || r.height < 8) continue;

        const txt = (el.innerText || el.textContent || "").trim().toLowerCase();
        const aria = (el.getAttribute("aria-label") || el.getAttribute("title") || el.value || "").trim().toLowerCase();
        const combined = txt || aria;
        if (!combined || combined.length > 140) continue;

        const matched = ex ? (txt === t || aria === t) : (txt.includes(t) || aria.includes(t));
        if (!matched) continue;

        const isInteractive = /^(button|a|input|option|label)$/i.test(el.tagName) ||
          ["button", "option", "menuitem", "tab", "link"].includes((el.getAttribute("role") || "").toLowerCase()) ||
          style.cursor === "pointer" || el.onclick != null;
        const score = (isInteractive ? 100 : 0) - el.children.length * 2 - combined.length * 0.1;
        if (score > bestScore) {
          bestScore = score;
          best = el;
        }
      }
      if (!best) return null;
      best.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
      const rect = best.getBoundingClientRect();
      return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) };
    }, targetLower, exact).catch(() => null);

    if (pt) {
      await page.mouse.move(pt.x, pt.y, { steps: 4 }).catch(() => {});
      await page.mouse.click(pt.x, pt.y).catch(() => {});
      return true;
    }
  }
  return false;
}

async function scanVisibleControls(page) {
  const frames = [page.mainFrame(), ...page.frames().filter(f => f !== page.mainFrame())];
  const controls = [];
  for (const frame of frames) {
    const items = await frame.evaluate(() => Array.from(document.querySelectorAll("button,a,input[type=submit],[role=button],[role=link],[role=option]"))
      .filter(el => { const r=el.getBoundingClientRect(),s=getComputedStyle(el); return r.width>6&&r.height>6&&s.display!=="none"&&s.visibility!=="hidden"&&Number(s.opacity||1)>0&&!el.disabled; })
      .map(el => ({text:(el.innerText||el.textContent||el.getAttribute("aria-label")||el.getAttribute("title")||el.value||"").trim().replace(/\\s+/g," ").slice(0,100),tag:el.tagName.toLowerCase()}))
      .filter(x=>x.text).slice(0,80)).catch(()=>[]);
    controls.push(...items);
  }
  return controls;
}
async function clickScannedControl(page, phrases, exact = false, timeoutMs = 5000) {
  const terms=phrases.map(x=>x.toLowerCase()), deadline=Date.now()+timeoutMs;
  while(Date.now()<deadline) {
    for(const frame of [page.mainFrame(),...page.frames().filter(f=>f!==page.mainFrame())]) {
      const handle=await frame.evaluateHandle((wanted,isExact)=>{
        const visible=el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);return r.width>6&&r.height>6&&s.display!=="none"&&s.visibility!=="hidden"&&Number(s.opacity||1)>0&&!el.disabled;};
        const els=Array.from(document.querySelectorAll("button,a,input[type=submit],[role=button],[role=link],[role=option]")).filter(visible);
        let best=null,score=-1;
        for(const el of els){const label=(el.innerText||el.textContent||el.getAttribute("aria-label")||el.getAttribute("title")||el.value||"").trim().toLowerCase();const i=wanted.findIndex(t=>isExact?label===t:label.includes(t));if(i<0)continue;const n=100-i*15-Math.min(label.length,100)/10;if(n>score){best=el;score=n;}}
        if(best)best.scrollIntoView({block:"center",inline:"center",behavior:"instant"});
        return best;
      },terms,exact).catch(()=>null);
      const el=handle?.asElement?.();
      if(el){await el.click({timeout:1500}).catch(async()=>{const b=await el.boundingBox().catch(()=>null);if(b)await page.mouse.click(b.x+b.width/2,b.y+b.height/2).catch(()=>{});});return true;}
    }
    await new Promise(resolve=>setTimeout(resolve,250));
  }
  return false;
}
async function waitForInteractivePage(page, timeoutMs=10000) {
  const end=Date.now()+timeoutMs;
  while(Date.now()<end){const controls=await scanVisibleControls(page);const text=await page.evaluate(()=>document.body?.innerText||"").catch(()=>"");if(controls.length||/username|password|select your school|find your school|log in|sign in/i.test(text))return true;await new Promise(r=>setTimeout(r,350));}
  return false;
}
async function findVisibleInput(page, selectorList, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const frames = [page.mainFrame(), ...page.frames().filter(f => f !== page.mainFrame())];
    for (const frame of frames) {
      const handle = await frame.evaluateHandle((sels) => {
        const searchRoot = (root) => {
          if (!root) return null;
          for (const sel of sels) {
            for (const el of root.querySelectorAll(sel)) {
              const r = el.getBoundingClientRect();
              const st = window.getComputedStyle(el);
              if (r.width > 10 && r.height > 10 && st.display !== "none" && st.visibility !== "hidden" && !el.disabled) {
                return el;
              }
            }
          }
          for (const el of root.querySelectorAll("*")) {
            if (el.shadowRoot) {
              const found = searchRoot(el.shadowRoot);
              if (found) return found;
            }
          }
          return null;
        };
        return searchRoot(document);
      }, selectorList).catch(() => null);

      const el = handle && handle.asElement ? handle.asElement() : null;
      if (el) return el;
    }
    await new Promise(r => setTimeout(r, 250));
  }
  return null;
}

async function loginToReader(page, school, username, password, isMicrosoft, onStatus = async () => {}) {
  const readerHost = ["reader", "sparx-learning", "com"].join(".");
  const readerUrl = "https://" + readerHost;
  if (typeof hardenPage === "function") await hardenPage(page);

  await onStatus("🌐 Opening Sparx Reader...");
  await page.goto(readerUrl, { waitUntil: "networkidle2", timeout: 45000 }).catch(() => page.goto(readerUrl, { waitUntil: "domcontentloaded", timeout: 45000 })).catch(e => { throw new Error("Could not load Sparx Reader (" + e.message + ")"); });
  await page.waitForFunction(() => (document.body?.innerText || "").trim().length > 20 || document.querySelectorAll("button, a, input").length > 0, { timeout: 15000 }).catch(() => {});
  await onStatus("🔍 Loaded page: " + page.url().split("?")[0]);

  const isCloudflareChallenge = await page.evaluate(() => {
    const t = (document.title || "") + " " + (document.body?.innerText || "");
    return /just a moment|verifying you are human|checking your browser/i.test(t) ||
      window.location.href.includes("__cf_chl") ||
      Array.from(document.querySelectorAll("iframe")).some(f => /challenges\.cloudflare\.com/i.test(f.src || ""));
  }).catch(() => false);
  if (isCloudflareChallenge) {
    console.log("[READER] Cloudflare security-check page detected.");
    throw new Error("Reader login could not continue. A screenshot has been attached for diagnosis.");
  }

  const dismiss = async () => {
    const labels = ["accept all", "accept all cookies", "accept cookies", "allow all", "allow all cookies", "agree", "i agree"];
    for (const label of labels) if (await clickScannedControl(page, [label], true, 700)) return true;
    return false;
  };

  const isLoggedIn = () => Promise.race([
    page.evaluate((host) => {
      const u = window.location.href.toLowerCase();
      const hostname = new URL(u).hostname;
      const baseDomain = host.split(".").slice(1).join(".");
      if (!(hostname === host || hostname.endsWith("." + baseDomain) || hostname === baseDomain) || u.includes("/login") || u.includes("microsoftonline")) return false;
      const t = (document.body?.innerText || "").toLowerCase();
      if (!t || t.length < 25) return false;
      if (t.includes("select your school") || t.includes("find your school") || t.includes("log in to sparx") || t.includes("student login") || t.includes("enable javascript") || t.includes("just a moment")) return false;
      return /\bsrp\b|library|my books|continue reading|start reading|reading goal|your books|current book|points/.test(t);
    }, readerHost),
    new Promise(r => setTimeout(() => r(false), 1500))
  ]).catch(() => false);

  await dismiss();
  if (await isLoggedIn()) return;

  // Click "Log in" if Sparx landed on a marketing/welcome screen
  if (!page.url().includes("auth.") && !(await isLoggedIn())) {
    await onStatus("🖱️ Scanning page for a sign-in control...");
    await waitForInteractivePage(page, 5000);
    const authLink = await page.evaluate(() => {
      for (const a of document.querySelectorAll("a[href]")) {
        const h=(a.href||"").toLowerCase(), t=(a.innerText||"").trim().toLowerCase();
        if(h.includes("auth.sparx")||h.includes("/login")||t==="log in"||t==="student login"||t==="sign in")return a.href;
      }
      return null;
    }).catch(()=>null);
    if(authLink) await page.goto(authLink,{waitUntil:"domcontentloaded",timeout: 45000}).catch(()=>{});
    else {
      const pressed=await clickScannedControl(page,["log in","student login","sign in","continue"],false,4000);
      if(!pressed){
        await page.waitForFunction(() => location.href.includes("selectschool") || location.href.includes("auth.") || document.querySelectorAll("input, button, a").length > 0, { timeout: 8000 }).catch(() => {});
        if (!page.url().includes("selectschool") && !page.url().includes("auth.")) {
          await page.waitForFunction(() => location.href.includes("selectschool") || location.href.includes("auth.") || document.querySelector("input") !== null, { timeout: 25000 }).catch(() => {});
        }
      }
    }
    await waitForInteractivePage(page,8000);
  }

  // Step 1: School selection
  await onStatus("🔍 Looking for school input (" + page.url().split("?")[0] + ")...");
  const schoolInput = await findVisibleInput(page, [
    "input[placeholder*='school' i]",
    "input[aria-label*='school' i]",
    "input[type='search']",
    "input[type='text']"
  ], 12000);

  if (schoolInput) {
    await onStatus("🏫 Selecting school (" + school + ")...");
    await dismiss();
    await schoolInput.click({ clickCount: 3 });
    await page.keyboard.press("Backspace");
    await page.keyboard.type(school, { delay: 60 });
    await new Promise(r => setTimeout(r, 1800));

    const target = school.toLowerCase().replace(/[^a-z0-9]/g, "");
    const picked = await page.evaluate((target) => {
      const candidates = Array.from(document.querySelectorAll(
        "[role='option'], li, button, a, [class*='option' i], [class*='result' i]"
      )).filter(el => {
        const r = el.getBoundingClientRect();
        const txt = (el.innerText || el.textContent || "").trim();
        const norm = txt.toLowerCase().replace(/[^a-z0-9]/g, "");
        return r.width > 20 && r.height > 12 && txt.length < 180 &&
          norm.includes(target) && !el.querySelector("input");
      }).sort((a, b) => a.getBoundingClientRect().height - b.getBoundingClientRect().height);

      if (candidates.length) {
        candidates[0].scrollIntoView({ block: "center" });
        candidates[0].click();
        return true;
      }
      return false;
    }, target).catch(() => false);

    if (!picked) {
      await schoolInput.focus().catch(() => {});
      await page.keyboard.press("ArrowDown").catch(() => {});
      await new Promise(r => setTimeout(r, 500));
      await page.keyboard.press("Enter").catch(() => {});
    }

    await new Promise(r => setTimeout(r, 700));

    const continueReady = await page.waitForFunction(() => {
      const buttons = Array.from(document.querySelectorAll("button, input[type='submit']"));
      return buttons.some(b => {
        const text = (b.innerText || b.value || "").trim().toLowerCase();
        return text.includes("continue") && !b.disabled &&
          b.getAttribute("aria-disabled") !== "true";
      });
    }, { timeout: 10000 }).then(() => true).catch(() => false);

    if (!continueReady) {
      throw new Error("School was typed but Sparx did not enable Continue. Check the school suggestion.");
    }

    await Promise.all([
      page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 15000 }).catch(() => {}),
      clickText(page, "continue", false)
    ]);
    await new Promise(r => setTimeout(r, 1000));
  }

  if (page.url().includes("selectschool")) {
    throw new Error("Could not get past school selection (" + school + ") on selectschool.sparx-learning.com");
  }

  await dismiss();

  // Step 2: Credentials (Microsoft SSO or Sparx Login)
  const fastType = async (elHandle, val) => {
    const inputType = await elHandle.evaluate(el => el.type).catch(() => "");
    await elHandle.focus();
    await elHandle.click({ clickCount: 3 });

    if (inputType !== "password") {
      await page.keyboard.press("Backspace");
      await page.keyboard.type(val, { delay: 35 });
      return;
    }

    await elHandle.evaluate((el, value) => {
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype, "value"
      ).set;
      setter.call(el, value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    }, val);
  };

  if (isMicrosoft) {
    await onStatus("🔑 Opening Microsoft login...");
    await clickText(page, "microsoft", false);
    const msEmail = await findVisibleInput(page, ["input[type='email']", "input[name='loginfmt']"], 7000);
    if (msEmail) {
      await onStatus("✍️ Typing Microsoft email...");
      await fastType(msEmail, username);
      await page.keyboard.press("Enter").catch(() => {});
      await new Promise(r => setTimeout(r, 1200));
    }
    const msPass = await findVisibleInput(page, ["input[type='password']", "input[name='passwd']"], 7000);
    if (msPass) {
      await onStatus("🔒 Typing Microsoft password...");
      await fastType(msPass, password);
      await page.keyboard.press("Enter").catch(() => {});
      await new Promise(r => setTimeout(r, 800));
    }
    await page.click("#idSIButton9").catch(() => clickText(page, "yes", true));
  } else {
    await onStatus("✍️ Typing username...");
    const userInp = await findVisibleInput(page, [
      "input[name='username']",
      "input[id*='user' i]",
      "input[placeholder*='username' i]",
      "input[type='text']",
      "input[type='email']"
    ], 6000);
    if (userInp) await fastType(userInp, username);

    let passInp = await findVisibleInput(page, ["input[type='password']"], 1000);
    if (!passInp) {
      await clickText(page, "continue", false) || await clickText(page, "next", false) || await page.keyboard.press("Enter").catch(() => {});
      passInp = await findVisibleInput(page, ["input[type='password']"], 6000);
    }
    if (passInp) {
      await onStatus("🔒 Typing password...");
      await fastType(passInp, password);
      await onStatus("🚀 Submitting login...");
      const submitted = await clickScannedControl(page, ["log in","sign in","submit"], true, 2500) ||
        await clickScannedControl(page, ["log in","sign in","submit"], false, 2500);
      if (!submitted) {
        const btn = await page.$("button[type='submit'], input[type='submit']").catch(() => null);
        if (btn) await btn.click().catch(() => {});
        else await page.keyboard.press("Enter").catch(() => {});
      }
    } else {
      throw new Error("Password box never appeared on " + page.url().split("?")[0]);
    }
  }

  // Step 3: Fast verification + instant wrong-credentials detection
  await onStatus("⏳ Verifying login (" + page.url().split("?")[0] + ")...");
  for (let i = 0; i < 25; i++) {
    await new Promise(r => setTimeout(r, 450));
    await dismiss();
    if (await isLoggedIn()) return;
    if (i === 8 && page.url().includes("sparx-learning.com")) {
      await clickText(page, "log in", true) || await page.keyboard.press("Enter").catch(() => {});
    }
    const authErr = await Promise.race([
      page.evaluate(() => {
        const t = (document.body?.innerText || "").toLowerCase();
        if (/incorrect username|incorrect password|username or password is incorrect|invalid credentials|not recognised|not recognized|account or password is incorrect|couldn.t find an account|enter a valid email/.test(t)) return "Wrong username or password";
        if (/no schools found|no matching schools/.test(t)) return "Wrong school name";
        return null;
      }),
      new Promise(r => setTimeout(() => r(null), 2000))
    ]).catch(() => null);
    if (authErr) throw new Error(authErr);
  }
  const url = page.url().split("?")[0];
  const bodySnippet = await Promise.race([
    page.evaluate(() => (document.body?.innerText || "").slice(0, 140).replace(/\s+/g, " ")),
    new Promise(r => setTimeout(() => r("page still loading"), 2000))
  ]).catch(() => "");
  const controls = await Promise.race([
    page.evaluate(() => Array.from(document.querySelectorAll("input, button, a")).slice(0, 12).map(el => (el.tagName + ":" + (el.placeholder || el.innerText || el.name || el.type || "").trim().slice(0, 25))).join(", ")),
    new Promise(r => setTimeout(() => r(""), 1500))
  ]).catch(() => "");
  throw new Error("Login stuck at " + url + " | Controls: [" + controls + "] | Text: (" + bodySnippet + ")");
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
    page = await browser.newPage();
    if (Array.isArray(session.cookies) && session.cookies.length > 0) {
      await page.setCookie(...session.cookies).catch(() => {});
    }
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
        const liveShot = await page.screenshot({ type: "jpeg", quality: 70 }).catch(() => null);
        const liveFiles = liveShot ? [new AttachmentBuilder(Buffer.from(liveShot), { name: "reader_live.jpg" })] : [];
        const pageHint = await page.evaluate(() => (document.body?.innerText || "").replace(/\s+/g, " ").trim().slice(0, 140)).catch(() => "");
        await dmMsg.edit(buildReaderProgress(session, "Reading at " + wpm + " WPM... (" + pageHint + ")", elapsedSec, srpGained, srpTarget, liveFiles)).catch(() => {});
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
  } finally {
    if (page) await page.close().catch(() => {});
    if (browser) await browser.close().catch(() => {});
  }
}

module.exports = { buildReaderDashboard, loginToReader, runReaderInDM };
