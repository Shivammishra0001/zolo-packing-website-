import type { LucideIcon } from 'lucide-react'
import { BadgeIndianRupee, Leaf, Palette, Truck } from 'lucide-react'
import corrugatedBox from '@/assets/images/corrugated-box.webp'
import mailerBox from '@/assets/images/mailer-box.webp'
import foodBox from '@/assets/images/food-box.webp'
import paperBag from '@/assets/images/paper-bag.webp'
import pouch from '@/assets/images/pouch.webp'
import brandingTape from '@/assets/images/branding-tape.webp'
import cosmeticBox from '@/assets/images/cosmetic-box.webp'
import compostableMailer from '@/assets/images/compostable-mailer.webp'
import step1 from '@/assets/images/step-1.webp'
import step2 from '@/assets/images/step-2.webp'
import step3 from '@/assets/images/step-3.webp'
import step4 from '@/assets/images/step-4.webp'
import step5 from '@/assets/images/step-5.webp'

/** Showcase tiles on the home page. Each links to a product search. */
export const packagingTypes = [
  { name: 'Corrugated boxes', image: corrugatedBox, search: 'corrugated' },
  { name: 'Mailer boxes', image: mailerBox, search: 'mailer' },
  { name: 'Food packaging', image: foodBox, search: 'food' },
  { name: 'Paper bags', image: paperBag, search: 'bag' },
  { name: 'Pouches', image: pouch, search: 'pouch' },
  { name: 'Branding tape', image: brandingTape, search: 'tape' },
  { name: 'Cosmetic boxes', image: cosmeticBox, search: 'cosmetic' },
  { name: 'Compostable mailers', image: compostableMailer, search: 'compostable' },
]

export const benefits: Array<{ icon: LucideIcon; title: string; text: string }> = [
  { icon: BadgeIndianRupee, title: 'Bulk pricing', text: 'Clear MOQs and tiered prices built for business orders.' },
  { icon: Palette, title: 'Custom branding', text: 'Your logo, colours and sizes, printed to order.' },
  { icon: Leaf, title: 'Eco materials', text: 'Kraft, recycled and compostable options across the range.' },
  { icon: Truck, title: 'Delivered across India', text: 'Order online and track every shipment to your door.' },
]

/** The recycling journey, shown on the Sustainability page. */
export const recycleSteps = [
  { image: step5, title: 'Collect used packaging', text: 'Keep used boxes, mailers and bags aside instead of binning them.' },
  { image: step4, title: 'Request a pickup', text: 'Schedule a pickup from your business address.' },
  { image: step3, title: 'We check and sort it', text: 'Material is inspected and sorted by type.' },
  { image: step2, title: 'It gets recycled', text: 'Sorted material goes to recyclers to become new packaging.' },
  { image: step1, title: 'Earn eco rewards', text: 'Returned material earns credits toward your next order.' },
]
