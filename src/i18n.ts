import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

import commonEN from './locales/en/common.json';
import settingsEN from './locales/en/settings.json';
import helpEN from './locales/en/help.json';
import libraryEN from './locales/en/library.json';
import importEN from './locales/en/import.json';
import onboardingEN from './locales/en/onboarding.json';

import commonDE from './locales/de/common.json';
import settingsDE from './locales/de/settings.json';
import helpDE from './locales/de/help.json';
import libraryDE from './locales/de/library.json';
import importDE from './locales/de/import.json';
import onboardingDE from './locales/de/onboarding.json';

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    detection: {
      order: ['localStorage', 'navigator'],
      caches: ['localStorage'],
      lookupLocalStorage: 'i18nextLng',
    },
    supportedLngs: ['en', 'de'],
    resources: {
      en: {
        common: commonEN,
        settings: settingsEN,
        help: helpEN,
        library: libraryEN,
        import: importEN,
        onboarding: onboardingEN,
      },
      de: {
        common: commonDE,
        settings: settingsDE,
        help: helpDE,
        library: libraryDE,
        import: importDE,
        onboarding: onboardingDE,
      }
    },
    ns: ['common', 'settings', 'help', 'library', 'import', 'onboarding'],
    defaultNS: 'common',
    fallbackLng: 'en',
    interpolation: {
      escapeValue: false // React escapes by default
    }
  });

export function isGermanLang(i18nInstance: { resolvedLanguage?: string; language?: string }): boolean {
  return (i18nInstance.resolvedLanguage || i18nInstance.language || 'en')
    .toLowerCase()
    .startsWith('de');
}

export default i18n;
