/**
 * Landing Page Widgets - Public API
 * Feature: 012-landing-page
 */

// Widgets
// DemoSection is not exported: a re-export here puts the whole demo into the initial chunk
export { HeroSection } from './hero-section'
export { HowItWorks } from './how-it-works'
export { WhyVoidPay } from './why-voidpay'
export { AudienceSection } from './audience-section'
export { FooterCta } from './footer-cta'
export { LandingContent } from './ui/LandingContent'

// Types
export type { DemoInvoice, DemoLineItem, FeatureCard, NetworkBadge, WorkflowStep } from './types'

// Constants
export { FAQ_ITEMS } from './constants/faq'
