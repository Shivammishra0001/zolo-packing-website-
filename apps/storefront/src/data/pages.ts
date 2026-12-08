import type { LucideIcon } from 'lucide-react'
import { Boxes, FileCheck2, Megaphone, MessagesSquare, Palette, PencilRuler, Rocket, Share2, Target, Truck } from 'lucide-react'

/** Custom packaging: how an order moves from brief to delivery. */
export const customSteps: Array<{ icon: LucideIcon; title: string; text: string }> = [
  { icon: MessagesSquare, title: 'Share your brief', text: 'Tell us the product, size, quantity and the look you want.' },
  { icon: PencilRuler, title: 'Choose material and size', text: 'We suggest the right board, ply and finish for your product.' },
  { icon: Palette, title: 'Approve the design', text: 'Send your artwork or let us design it. You approve before printing.' },
  { icon: FileCheck2, title: 'Production', text: 'Your packaging is printed and checked for quality.' },
  { icon: Truck, title: 'Delivery', text: 'Shipped to your door anywhere in India.' },
]

export const customOptions = [
  'Corrugated shipping boxes',
  'Mailer and e-commerce boxes',
  'Rigid and magnetic gift boxes',
  'Food and bakery boxes',
  'Paper bags and pouches',
  'Printed branding tape and stickers',
]

/** About: the services Zolo offers beyond packaging. */
export const services: Array<{ icon: LucideIcon; title: string; text: string }> = [
  { icon: Boxes, title: 'Packaging solutions', text: 'Stock and custom packaging for every product and channel.' },
  { icon: Palette, title: 'Branding', text: 'Packaging that carries your brand, from logo to unboxing.' },
  { icon: Megaphone, title: 'Marketing', text: 'Help growing your business online.' },
  { icon: Share2, title: 'Social media management', text: 'Content and channels managed for your brand.' },
  { icon: Target, title: 'Lead generation', text: 'More customers and more orders.' },
  { icon: Rocket, title: 'A to Z startup support', text: 'One partner from first box to scale.' },
]
