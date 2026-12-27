import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut,
  type UserCredential,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const GMAIL_SCOPES: readonly string[] = [
  'https://mail.google.com/',
  'https://www.googleapis.com/auth/gmail.addons.current.action.compose',
  'https://www.googleapis.com/auth/gmail.addons.current.message.action',
  'https://www.googleapis.com/auth/gmail.addons.current.message.metadata',
  'https://www.googleapis.com/auth/gmail.addons.current.message.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/gmail.insert',
  'https://www.googleapis.com/auth/gmail.labels',
  'https://www.googleapis.com/auth/gmail.metadata',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.settings.basic',
  'https://www.googleapis.com/auth/gmail.settings.sharing',
];

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
for (const scope of GMAIL_SCOPES) {
  googleProvider.addScope(scope);
}

// Keep Google Workspace OAuth access tokens strictly in memory (never localStorage/sessionStorage/Firestore).
let cachedGoogleAccessToken: string | null = null;
let cachedGoogleEmail: string | null = null;
const tokenListeners = new Set<(token: string | null) => void>();

function notifyTokenListeners() {
  for (const listener of tokenListeners) {
    listener(cachedGoogleAccessToken);
  }
}

export function subscribeGoogleAccessToken(listener: (token: string | null) => void): () => void {
  tokenListeners.add(listener);
  return () => {
    tokenListeners.delete(listener);
  };
}

export function getGoogleAccessToken(): string | null {
  return cachedGoogleAccessToken;
}

export function getGoogleConnectedEmail(): string | null {
  return cachedGoogleEmail ?? auth.currentUser?.email ?? null;
}

export function clearGoogleAccessToken(): void {
  cachedGoogleAccessToken = null;
  cachedGoogleEmail = null;
  notifyTokenListeners();
}

function captureGoogleCredential(result: UserCredential): string | null {
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken ?? null;
  if (accessToken) {
    cachedGoogleAccessToken = accessToken;
    cachedGoogleEmail = result.user.email ?? null;
    notifyTokenListeners();
  }
  return accessToken;
}

onAuthStateChanged(auth, (user) => {
  if (!user) {
    clearGoogleAccessToken();
  }
});

export const signInWithGoogle = async () => {
  const result = await signInWithPopup(auth, googleProvider);
  captureGoogleCredential(result);
  return result;
};

export const connectGmailWithGoogle = async (): Promise<{ accessToken: string; email: string | null }> => {
  const consentProvider = new GoogleAuthProvider();
  for (const scope of GMAIL_SCOPES) {
    consentProvider.addScope(scope);
  }
  consentProvider.setCustomParameters({ prompt: 'consent' });

  const result = auth.currentUser
    ? await reauthenticateWithPopup(auth.currentUser, consentProvider)
    : await signInWithPopup(auth, consentProvider);

  const accessToken = captureGoogleCredential(result);
  if (!accessToken) {
    throw new Error('Não foi possível obter o token de acesso do Google para o Gmail. Tente novamente.');
  }
  return { accessToken, email: result.user.email ?? null };
};

export const logOut = async () => {
  clearGoogleAccessToken();
  return signOut(auth);
};

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Verifique sua configuração do Firebase: cliente offline.');
      return false;
    }
    return true;
  }
}
