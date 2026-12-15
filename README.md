# Balaji HR Attendance Management System

Desktop-first HR Attendance Management PWA with Employee Master directory, biometric Work Duration Excel processing, exception tracking, Google Sign-In, and Cloud Firestore sync.

## Run Locally (CMD / Terminal)

**Prerequisites:** Node.js 20+ (with `npm`)

1. Install dependencies:
   ```bash
   npm install
   ```
2. Start local development server on port 3000:
   ```bash
   npm run dev
   ```
3. Build production bundle (`dist/`):
   ```bash
   npm run build
   ```
4. Preview production build locally:
   ```bash
   npm run preview
   ```

## Publish / Deploy to Firebase Hosting (Optional Export)

1. Install Firebase CLI once:
   ```bash
   npm install -g firebase-tools
   ```
2. Sign in and select your Firebase project (`gen-lang-client-0973003367`):
   ```bash
   firebase login
   firebase use gen-lang-client-0973003367
   ```
3. Build and deploy app to Firebase Hosting (rules are already configured in `firebase.json`):
   ```bash
   npm run build
   firebase deploy --only hosting
   ```
   *(To also re-deploy `firestore.rules`, run `firebase deploy`.)*
4. Firebase Hosting (`*.web.app` / `*.firebaseapp.com`) works automatically with Google Sign-In. If you attach a custom domain, add it under **Firebase Console → Authentication → Settings → Authorized domains**.
