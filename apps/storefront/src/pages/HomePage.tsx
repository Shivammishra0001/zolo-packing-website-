import { Benefits } from '@/components/sections/Benefits'
import { CtaBanner } from '@/components/sections/CtaBanner'
import { FeaturedProducts } from '@/components/sections/FeaturedProducts'
import { Hero } from '@/components/sections/Hero'
import { PackagingTypes } from '@/components/sections/PackagingTypes'
import { SustainabilityBanner } from '@/components/sections/SustainabilityBanner'

export default function HomePage() {
  return (
    <>
      <Hero />
      <Benefits />
      <PackagingTypes />
      <FeaturedProducts />
      <SustainabilityBanner />
      <CtaBanner />
    </>
  )
}
