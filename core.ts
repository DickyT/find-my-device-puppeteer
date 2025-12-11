import puppeteer from 'puppeteer';

const DEBUG_MODE = false;
const SAVE_SCREENSHOT_ON_ERROR = false;

type CallDeviceOptions = Readonly<{
  username: string;
  password: string;
  targetDeviceName: string;
}>;

export type CallDeviceOptionsWithRetry = Readonly<
  CallDeviceOptions & {
    maxRetries: number;
  }
>;

async function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export async function callDeviceOnce({
  username,
  password,
  targetDeviceName
}: CallDeviceOptions) {
  const browser = await puppeteer.launch({
    headless: !DEBUG_MODE,
    defaultViewport: null,
    args: [
      '--no-sandbox',
      '--disable-features=site-per-process',
      `--window-size=1920,1080`,
      '--user-agent="ChatGPTBrowser Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36"'
    ]
  });

  const page = await browser.newPage();
  try {
    await page.goto('https://www.icloud.com/find', {
      waitUntil: 'domcontentloaded'
    });

    await page.waitForSelector('.sign-in-button');
    await page.click('.sign-in-button');
    await page.waitForSelector('iframe#aid-auth-widget-iFrame');

    const loginFrame = await page.$('iframe#aid-auth-widget-iFrame');
    if (loginFrame == null) {
      console.error('Login <iframe /> not found.');
      return;
    }
    const loginContent = await loginFrame.contentFrame();
    if (loginContent == null) {
      console.error('Login iframe content not available.');
      return;
    }

    await loginContent.waitForSelector('#account_name_text_field');

    const loginInput = await loginContent.$('#account_name_text_field');
    if (loginInput == null) {
      console.error('ussername input not found.');
      return;
    }
    await loginInput.type(username, {
      delay: 50
    });

    await loginContent.waitForSelector('#sign-in');
    await loginContent.click('#sign-in');

    await loginContent.waitForSelector('#remember-me');
    await loginContent.click('#remember-me');

    const passwordInput = await loginContent.$('[type=password]');
    if (passwordInput == null) {
      console.error('password input not found.');
      return;
    }

    await sleep(1000);
    await passwordInput.type(password, {
      delay: 50
    });

    await loginContent.click('#sign-in');

    await page.waitForNavigation({
      waitUntil: 'networkidle2',
      timeout: 10000,
    });

    console.log('LOGIN OK');

    await page.waitForSelector('iframe[data-name="find-my-iphone"]');

    const findFrame = await page.$('iframe[data-name="find-my-iphone"]');
    if (findFrame == null) {
      console.error('findFrame not found.');
      return;
    }
    const findContent = await findFrame.contentFrame();
    if (findContent == null) {
      console.error('findFrame content not available.');
      return;
    }

    await findContent.waitForSelector('.fmip-device-list-item');

    const foundDevice = await findContent.evaluate(deviceName => {
      const itemList = document.querySelectorAll('div.fmip-device-list-item');
      const target = Array.prototype.find.call(
        itemList,
        (d: Element) =>
          d
            .querySelector('.details .title .name')
            ?.textContent === deviceName
      );
      if (target != null) {
        target.id = 'device_to_click';
        return true;
      } else {
        return false;
      }
    }, targetDeviceName);

    if (foundDevice) {
      await findContent.click('#device_to_click');
      await findContent.waitForSelector('.fmip-action-button.play-sound-button');

      console.log('PLAYING SOUND!');

      await findContent.click('.fmip-action-button.play-sound-button');
      await page.waitForNetworkIdle({
        idleTime: 500
      });
    } else {
      console.error(`target device ${targetDeviceName} not found`);
      return;
    }

    // Debug: keep browser open
    if (DEBUG_MODE) {
      console.log('Browser left open for debugging...');
      await new Promise(() => { }); // Keeps process running forever
    } else {
      await browser.close();
    }
  }
  catch (err) {
    console.error('callDeviceOnce failed:', err);
    if (SAVE_SCREENSHOT_ON_ERROR) {
      try {
        const path = `error_screenshot_${Date.now()}.png`;
        await page.screenshot({ path, fullPage: true });
        console.error(`Saved failure screenshot to ${path}`);
      } catch (screenshotError) {
        console.error('Failed to save screenshot:', screenshotError);
      }
    }

    throw err; // rethrow so retry logic still works
  }
}

export async function callDeviceWithRetry({ maxRetries, ...options }: CallDeviceOptionsWithRetry): Promise<void> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      console.log(`callDeviceWithRetry: attempt ${attempt}/${maxRetries}`);
      await callDeviceOnce(options);
      // If callDeviceOnce resolves (or hangs on debug), we consider it success.
      return;
    } catch (error) {
      lastError = error;
      console.error(`Attempt ${attempt} failed`, error);

      if (attempt < maxRetries) {
        // backoff between retries if you want
        await sleep(1000);
      }
    }
  }

  // If we get here, all attempts failed
  throw lastError;
}
