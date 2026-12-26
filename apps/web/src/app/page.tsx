import { Faq } from '@/components/info/faq';
import { InstalledAppEntry } from '@/components/landing/installed-app-entry';
import { LandingHeader } from '@/components/landing/landing-header';
import { SiteFooter } from '@/components/site-footer';
import { LandingFeatures } from '@/components/landing/landing-features';
import { LandingHero } from '@/components/landing/landing-hero';
import { LandingPricing } from '@/components/landing/landing-pricing';
import { LandingProblems } from '@/components/landing/landing-problems';
import { LandingSignup } from '@/components/landing/landing-signup';
import { LandingSteps } from '@/components/landing/landing-steps';
import { QUESTIONS } from '@/components/landing/landing-content';
import { SectionBand } from '@/components/landing/section-band';

// A static page with text and icons only: it must open fast on a weak signal (T08: LCP < 2.5 s).

export default function LandingPage() {
  return (
    <>
      <InstalledAppEntry />
      <LandingHeader />

      <main>
        <LandingHero />

        <LandingProblems />

        <LandingSteps />

        <LandingFeatures />

        <LandingPricing />

        <LandingSignup />

        <SectionBand id="tanya-jawab" title="Tanya jawab">
          <Faq items={QUESTIONS} wide />
        </SectionBand>
      </main>
      <SiteFooter />
    </>
  );
}
