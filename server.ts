import express from 'express';
import { callDeviceWithRetry } from './core';

import type { Request, Response } from 'express';
import type { CallDeviceOptionsWithRetry } from './core';

const app = express();

const PORT = Number(process.env.PORT) || 1919;

// Parse JSON and URL-encoded form bodies
app.use(express.json());
app.use(
  express.urlencoded({
    extended: true
  })
);

app.post('/findmy', async (
  req: Request<unknown, unknown, CallDeviceOptionsWithRetry>,
  res: Response
): Promise<void> => {
  // Expecting all required fields to be present:
  // username, password, targetDeviceName, maxRetries
  const {
    username,
    password,
    targetDeviceName,
    maxRetries
  } = req.body;

  try {
    await callDeviceWithRetry({
      username,
      password,
      targetDeviceName,
      maxRetries: Number(maxRetries)
    });

    res.status(200).json({
      success: true,
      message: 'callDeviceWithRetry executed'
    });
  } catch (error) {
    console.error('callDeviceWithRetry failed:', error);
    res.status(500).json({
      success: false,
      message: 'callDeviceWithRetry failed'
    });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  // eslint-disable-next-line no-console
  console.log(`Server listening on http://0.0.0.0:${PORT}`);
});
