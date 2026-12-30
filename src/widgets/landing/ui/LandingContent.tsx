/**
 * LandingContent - Landing page sections, in order
 * Feature: 012-landing-page
 *
 * A server component: every section is in the initial HTML, so crawlers that
 * run no JavaScript see the copy, the comparison and all FAQ answers. Only the
 * interactive demo is deferred (see DeferredDemo).
 *
 * Background: NetworkBackground from layout.tsx, with the store's default theme.
 */

import { AudienceSection } from '../audience-section/AudienceSection'
import { ComparisonTable } from '../comparison/ComparisonTable'
import { FaqSection } from '../faq-section'
import { FooterCta } from '../footer-cta/FooterCta'
import { HeroSection } from '../hero-section/HeroSection'
import { HowItWorks } from '../how-it-works/HowItWorks'
import { SocialProofStrip } from '../social-proof'
import { VideoSection } from '../video-section/VideoSection'
import { WhyVoidPay } from '../why-voidpay/WhyVoidPay'
import { DeferredDemo } from './DeferredDemo'

export function LandingContent() {
  return (
    <div className="relative z-10">
      <HeroSection />
      <SocialProofStrip />
      <HowItWorks />
      <VideoSection />
      <DeferredDemo />
      <WhyVoidPay />
      <ComparisonTable />
      <AudienceSection />
      <FaqSection />
      <FooterCta />
    </div>
  )
}
