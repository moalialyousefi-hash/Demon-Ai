const puppeteer = require('puppeteer');

async function checkVerification() {
    let browser;

    try {
        browser = await puppeteer.launch({
            headless: true,
            args: ['--no-sandbox', '--disable-setuid-sandbox']
        });

        const page = await browser.newPage();

        console.log('Opening RANDOM.ORG account page...');

        await page.goto('https://reader.sparx-learning.com/', {
            waitUntil: 'domcontentloaded',
            timeout: 60000
        });

        await new Promise(resolve => setTimeout(resolve, 4000));

        const result = await page.evaluate(() => {
            const selectors = [
                'iframe[src*="challenges.cloudflare.com"]',
                'iframe[title*="Cloudflare"]',
                '.cf-turnstile',
                '[data-sitekey]'
            ];

            const found = selectors.filter(selector =>
                document.querySelector(selector)
            );

            return {
                title: document.title,
                url: location.href,
                indicators: found,
                text: document.body.innerText.slice(0, 1200)
            };
        });

        console.log('\n===== VERIFICATION REPORT =====');
        console.log('Page:', result.url);
        console.log('Title:', result.title);

        if (result.indicators.length) {
            console.log('Verification indicators detected:');
            console.log(result.indicators);
        } else {
            console.log('No known verification indicators detected.');
        }

        console.log('\nPage text:');
        console.log(result.text);

    } catch (error) {
        console.error('Detection failed:', error.message);
    } finally {
        if (browser) await browser.close();
    }
}

checkVerification();
