import { useEffect } from 'react';
import { useI18n } from '../ui/useI18n';
import { useSettings } from '../ui/useSettings';
import { useTheme } from '../ui/theme';
import DomainRulesSection from './sections/DomainRulesSection';
import DuplicateTabsSection from './sections/DuplicateTabsSection';
import GroupedTabsSection from './sections/GroupedTabsSection';
import LocalAiSection from './sections/LocalAiSection';
import NamingTemplatesSection from './sections/NamingTemplatesSection';
import PreferencesSection from './sections/PreferencesSection';
import StrategySection from './sections/StrategySection';

export default function App() {
  const { settings } = useSettings();
  const { t } = useI18n();
  useTheme(settings.theme);

  useEffect(() => {
    if (typeof document !== 'undefined') document.title = t('app.optionsTitle');
  }, [t]);

  const logoUrl =
    typeof chrome !== 'undefined' && chrome.runtime?.getURL
      ? chrome.runtime.getURL('icons/icon.svg')
      : '/icons/icon.svg';
  const showCategoryOnly = settings.strategy === 'category';

  const navItems = [
    { href: '#strategy', label: t('nav.strategy') },
    { href: '#naming', label: t('nav.naming') },
    ...(showCategoryOnly
      ? [
          { href: '#domains', label: t('nav.domains') },
          { href: '#local-ai', label: t('nav.localAi') },
        ]
      : []),
    { href: '#duplicates', label: t('nav.duplicates') },
    { href: '#grouped-tabs', label: t('nav.groupedTabs') },
    { href: '#preferences', label: t('nav.preferences') },
  ];

  return (
    <div className="min-h-screen bg-base-200 text-base-content">
      <header className="sticky top-0 z-30 border-b border-base-300 bg-base-100/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4 py-2">
          <div className="flex flex-wrap items-center gap-3">
            <img src={logoUrl} alt="" width={32} height={32} className="h-8 w-8 shrink-0" />
            <div>
              <h1 className="text-2xl font-bold">{t('app.optionsTitle')}</h1>
              <p className="text-sm opacity-70">{t('app.optionsSubtitle')}</p>
            </div>
          </div>
          <nav aria-label={t('app.navAria')} className="flex flex-wrap gap-2">
            {navItems.map((item) => (
              <a key={item.href} href={item.href} className="btn btn-ghost btn-sm">
                {item.label}
              </a>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-8 p-4 sm:p-8 [&>section]:scroll-mt-32">
        <StrategySection />
        <NamingTemplatesSection />
        {showCategoryOnly ? <DomainRulesSection /> : null}
        {showCategoryOnly ? <LocalAiSection /> : null}
        <DuplicateTabsSection />
        <GroupedTabsSection />
        <PreferencesSection />
      </main>
    </div>
  );
}
