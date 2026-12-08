export type NavLink = { label: string; to: string }

export const mainNav: NavLink[] = [
  { label: 'Products', to: '/products' },
  { label: 'Custom Packaging', to: '/custom-packaging' },
  { label: 'Sustainability', to: '/sustainability' },
  { label: 'About', to: '/about' },
  { label: 'Contact', to: '/contact' },
]

export const footerNav: Array<{ title: string; links: NavLink[] }> = [
  {
    title: 'Shop',
    links: [
      { label: 'All products', to: '/products' },
      { label: 'Custom packaging', to: '/custom-packaging' },
      { label: 'Request a quote', to: '/contact' },
    ],
  },
  {
    title: 'Company',
    links: [
      { label: 'About us', to: '/about' },
      { label: 'Sustainability', to: '/sustainability' },
      { label: 'Contact', to: '/contact' },
    ],
  },
]
