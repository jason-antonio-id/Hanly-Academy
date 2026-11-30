export type FontScale = 'small' | 'normal' | 'large';

export interface AccessibilityPrefs {
  fontSize: FontScale;
  reduceMotion: boolean;
}

const DEFAULT_A11Y_PREFS: AccessibilityPrefs = {
  fontSize: 'normal',
  reduceMotion: false,
};

function a11yStorageKey(userKey: string): string {
  return `hanly.a11y.v1.${userKey || 'guest'}`;
}

export function getAccessibilityPrefs(userKey = 'guest'): AccessibilityPrefs {
  if (typeof localStorage === 'undefined') return DEFAULT_A11Y_PREFS;
  try {
    const raw = localStorage.getItem(a11yStorageKey(userKey));
    if (!raw) return DEFAULT_A11Y_PREFS;
    const parsed = JSON.parse(raw) as Partial<AccessibilityPrefs>;
    return {
      fontSize: parsed.fontSize === 'small' || parsed.fontSize === 'large' ? parsed.fontSize : 'normal',
      reduceMotion: Boolean(parsed.reduceMotion),
    };
  } catch {
    return DEFAULT_A11Y_PREFS;
  }
}

export function applyAccessibilityPrefs(prefs: AccessibilityPrefs): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.fontScale = prefs.fontSize;
  root.dataset.reducedMotion = prefs.reduceMotion ? 'true' : 'false';
  delete root.dataset.highContrast;
}

export function saveAccessibilityPrefs(userKey: string, prefs: AccessibilityPrefs): AccessibilityPrefs {
  const normalized: AccessibilityPrefs = {
    fontSize: prefs.fontSize === 'small' || prefs.fontSize === 'large' ? prefs.fontSize : 'normal',
    reduceMotion: Boolean(prefs.reduceMotion),
  };
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(a11yStorageKey(userKey), JSON.stringify(normalized));
    } catch {}
  }
  applyAccessibilityPrefs(normalized);
  return normalized;
}

function onboardingKey(role: 'siswa' | 'guru', userId: string): string {
  return `hanly.onboarding.v1.${role}.${userId || 'default'}`;
}

export function hasSeenOnboarding(role: 'siswa' | 'guru', userId: string): boolean {
  if (typeof localStorage === 'undefined') return true;
  try {
    return localStorage.getItem(onboardingKey(role, userId)) === 'done';
  } catch {
    return true;
  }
}

export function markOnboardingSeen(role: 'siswa' | 'guru', userId: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(onboardingKey(role, userId), 'done');
  } catch {}
}

export function resetOnboardingSeen(role: 'siswa' | 'guru', userId: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(onboardingKey(role, userId));
  } catch {}
}
