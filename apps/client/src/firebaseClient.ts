/**
 * RWash Web Firebase Client Configuration
 * Project: carwash-7c308
 *
 * Client-side Firebase SDK (browser). Initializes the Firebase app and exports
 * the app instance plus commonly used services (Analytics).
 *
 * NOTE: This config is safe to expose in client-side code. Never put a
 * Firebase Admin service-account private key here — that belongs only in the
 * backend (rwash-otp-service/serviceAccountKey.json) and must stay secret.
 */

// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";

// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
};

// Initialize Firebase
export const app = initializeApp(firebaseConfig);

// Initialize Analytics (guarded so it never breaks non-browser environments)
export const analytics =
  typeof window !== "undefined" ? getAnalytics(app) : null;

export default app;

