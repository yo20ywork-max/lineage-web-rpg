import fs from 'node:fs';
import path from 'node:path';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

interface FirebaseAppletConfig {
  projectId: string;
}

function loadFirebaseConfig(): FirebaseAppletConfig {
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(process.cwd(), '../firebase-applet-config.json'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8')) as FirebaseAppletConfig;
      if (parsed.projectId) {
        return { projectId: parsed.projectId };
      }
    }
  }
  return {
    projectId: process.env.GOOGLE_CLOUD_PROJECT || 'qualified-might-rc70r',
  };
}

export const firebaseConfig = loadFirebaseConfig();

export const adminApp =
  getApps()[0] ??
  initializeApp({
    projectId: firebaseConfig.projectId,
  });

export const adminAuth = getAuth(adminApp);
