import sys
import nodriver as uc

# Optional: grab proxy/port from terminal if provided (e.g., python3 bot.py http://127.0.0.1:8080)
proxy = sys.argv[1] if len(sys.argv) > 1 else None

async def main():
    args = ["--disable-blink-features=AutomationControlled"]
    if proxy:
        args.append(f"--proxy-server={proxy}")

    # Opens a real Chrome window and saves your login session in ./my_profile
    browser = await uc.start(
        headless=False,
        user_data_dir="./my_profile",
        browser_args=args
    )

    page = await browser.get("https://github.com")
    
    # Fill in your details below:
    await (await page.select("#login_field")).send_keys("YOUR_USERNAME")
    await (await page.select("#password")).send_keys("YOUR_PASSWORD")
    await (await page.select("input[type='submit'][name='commit']")).click()

    await page.sleep(10)  # Keeps browser open so you can finish 2FA or check the page
    browser.stop()

if __name__ == "__main__":
    uc.loop().run_until_complete(main())
