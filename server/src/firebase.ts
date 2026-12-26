import fs from 'node:fs';
import path from 'node:path';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId: string;
}

function loadFirebaseConfig(): FirebaseAppletConfig {
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(process.cwd(), '../firebase-applet-config.json'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8')) as FirebaseAppletConfig;
      if (parsed.projectId && parsed.firestoreDatabaseId) {
        return parsed;
      }
    }
  }
  return {
    projectId: process.env.GOOGLE_CLOUD_PROJECT || 'qualified-might-rc70r',
    firestoreDatabaseId: process.env.FIRESTORE_DATABASE_ID || 'lineage-rpg-db',
  };
}

export const firebaseConfig = loadFirebaseConfig();

export const adminApp =
  getApps()[0] ??
  initializeApp({
    projectId: firebaseConfig.projectId,
  });

export const adminAuth = getAuth(adminApp);
export const firestore = getFirestore(adminApp, firebaseConfig.firestoreDatabaseId);
firestore.settings({ ignoreUndefinedProperties: true });
