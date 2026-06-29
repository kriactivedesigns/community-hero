import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";
import { getAuth } from "firebase/auth";
import appletConfig from "../../firebase-applet-config.json";

export const app = initializeApp(appletConfig);
export const db = getFirestore(app, "community-hero");
export const storage = getStorage(app, "gs://community-hero-500614.firebasestorage.app");
storage.maxUploadRetryTime = 10000;
storage.maxOperationRetryTime = 10000;
export const auth = getAuth(app);
