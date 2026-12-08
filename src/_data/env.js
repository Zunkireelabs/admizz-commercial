// Load a local .env if one exists (Node 22 built-in; no dotenv dependency).
// Variables already set in the real environment (Docker, CI) win over .env.
try { process.loadEnvFile(); } catch { /* no .env file — fine */ }

export default {
  GA_MEASUREMENT_ID: process.env.GA_MEASUREMENT_ID || '',
  ELEVENTY_ENV: process.env.ELEVENTY_ENV || 'production',
  // Google Apps Script web-app URL that saves /contact/ submissions to a
  // Sheet and emails a copy (integrations/google-sheets/README.md). Empty =
  // form shows the "not connected yet" panel instead of sending.
  CONTACT_FORM_ENDPOINT: process.env.CONTACT_FORM_ENDPOINT || ''
};
