# CET 150 Mock Lab deployment

## Hosting

This project uses Vercel serverless functions and Firebase Authentication plus
Cloud Firestore. Razorpay Standard Checkout charges one fixed payment of ₹100.
No Supabase services are used.

## 1. Prepare Firebase

Use the existing Firebase project `mba-cet-mocks`. Google sign-in must be
enabled. In Firebase Authentication settings, add the production domain and
`localhost` to authorized domains.

A default Firestore database already exists in `nam5`. Its location is fixed.
The app uses Firestore collections automatically. No client can directly read
or write them because `firestore.rules` denies direct client access.

Create a Firebase service account with Authentication user verification and
Firestore access. Generate a new key if the previously shared key was exposed.
Store its project ID, client email and private key as Vercel environment
variables. Keep the private key server-only.

For local development, copy `.env.example` to `.env` and fill in the fields.
Use `\n` within the private key environment value. Local `.env` is ignored by
Git.

## 2. Configure Vercel environment variables

Set these server variables for Preview and Production as appropriate.

- `FIREBASE_PROJECT_ID=mba-cet-mocks`
- `FIREBASE_CLIENT_EMAIL`
- `FIREBASE_PRIVATE_KEY`
- `FIREBASE_API_KEY`
- `FIREBASE_AUTH_DOMAIN=mba-cet-mocks.firebaseapp.com`
- `FIREBASE_APP_ID`
- `RAZORPAY_KEY_ID`
- `RAZORPAY_KEY_SECRET`
- `RAZORPAY_WEBHOOK_SECRET`
- `ADMIN_USER_ID`
- `GROQ_API_KEY` if premium AI coaching is enabled

Use Razorpay test keys for Preview. Use live keys only for Production after
merchant verification. Never put the Razorpay secret, Firebase service-account
private key, or webhook secret in a browser variable.

## 3. Add Firebase authorized domains

In Firebase Console, Authentication, Settings, Authorized domains, add the
Vercel production domain and any Preview domain used to test Google sign-in.
Configure the Google OAuth consent screen and OAuth web client. Its authorized
redirect URI is:

`https://mba-cet-mocks.firebaseapp.com/__/auth/handler`

Add the production hostname to OAuth's authorized JavaScript origins.

## 4. Configure Razorpay

In the Razorpay dashboard, create a webhook for:

`https://YOUR-PRODUCTION-DOMAIN/api/webhook`

Subscribe to `payment.captured` and `refund.processed`. Enter the webhook
secret in Vercel. Set the same secret in Razorpay. Test the webhook with a
captured payment before switching the production key to live.

The backend creates an INR 10000 paise order. It verifies Checkout signatures,
checks the Razorpay order and captured payment, and grants access only to the
student who created the order. Refund events remove that payment's entitlement.

## 5. Choose the administrator

After deploying and signing in once with the Google account that should manage
the app, retrieve the Firebase Authentication user's UID from the Firebase
Console. Set `ADMIN_USER_ID` to that UID in Vercel and redeploy. The account
page then shows student, payment, revenue and manual access controls.

## 6. Deploy

1. Push the project to a private Git repository.
2. In Vercel, choose **Add New → Project** and import that repository. Keep the
   root directory as the repository root. `vercel.json` runs the build and
   publishes `public/`; the API functions remain at `/api/*`.
3. Add the environment variables above under **Settings → Environment
   Variables**. Add them to Preview and Production as needed. For private key
   values, paste the full key with `\n` between PEM lines.
4. Deploy a Preview using Razorpay test keys.
5. Test Google sign-in, free tests, premium locks, successful and failed
   payments, progress reload, payment history and admin controls.
6. Add the Preview/Production hostnames to Firebase Authentication authorized
   domains and Google OAuth authorized JavaScript origins.
7. Configure the Razorpay webhook and test a refund.
8. Set live Razorpay keys only for Production and deploy again.

You can also deploy from a terminal after installing the Vercel CLI and linking
the repository with `npx vercel`. Use `npx vercel` for a Preview and
`npx vercel --prod` for Production. Configure the environment variables in
Vercel before deploying; local `.env` values are not uploaded by these commands.

Vercel uses `npm run build`, outputs `public/`, and builds the authenticated
API routes in `api/`. The question bank stays outside public static files and
is served through `/api/account` after Firebase token verification.

## Local checks

Run `npm install`, then `npm start` and open `http://localhost:8080`.
For emulator tests, use the Firebase Emulator Suite. Do not use Live Server on
port 5500 because it cannot run the payment and protected-bank API functions.

## Current external setup

The configured project has a default Firestore database. Its actual location
is `nam5`, selected before this deployment setup. Plan for that region when
considering user latency and data location.

Google sign-in is enabled and both `localhost` and `127.0.0.1` are authorized.
The Vercel production hostname must still be added after the deployment URL is
known. Set the Google OAuth web-client authorized origin to that same hostname.
