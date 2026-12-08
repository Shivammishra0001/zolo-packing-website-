import { motion, useReducedMotion } from 'motion/react'
import { ArrowRight, Leaf } from 'lucide-react'
import heroImage from '@/assets/images/startup-collage.webp'
import { site } from '@/data/site'
import { ButtonLink } from '@/components/ui/Button'
import { Container } from '@/components/ui/Container'

export function Hero() {
  const reduce = useReducedMotion()
  const enter = (delay: number) =>
    reduce ? {} : { initial: { opacity: 0, y: 20 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.6, delay } }

  return (
    <section className="relative overflow-hidden bg-gradient-to-b from-brand-50 to-white">
      <Container className="grid items-center gap-12 py-16 lg:grid-cols-2 lg:py-24">
        <div>
          <motion.p {...enter(0)} className="inline-flex items-center gap-2 rounded-full bg-eco-50 px-3 py-1 text-sm font-medium text-eco-700">
            <Leaf className="size-4" aria-hidden /> Sustainable packaging, made in India
          </motion.p>
          <motion.h1 {...enter(0.1)} className="mt-6 text-4xl font-extrabold tracking-tight text-ink-900 sm:text-5xl lg:text-6xl">
            {site.tagline.split('. ').map((line, i, all) => (
              <span key={line} className={i === 1 ? 'block text-brand-500' : 'block'}>
                {line}
                {i < all.length - 1 && '.'}
              </span>
            ))}
          </motion.h1>
          <motion.p {...enter(0.2)} className="mt-6 max-w-xl text-lg text-ink-600">
            Boxes, mailers, bags and tapes for growing brands. Order in bulk, print your branding, and send the
            packaging back for recycling when you are done.
          </motion.p>
          <motion.div {...enter(0.3)} className="mt-8 flex flex-wrap gap-3">
            <ButtonLink to="/products" size="lg">
              Shop packaging <ArrowRight className="size-5" aria-hidden />
            </ButtonLink>
            <ButtonLink to="/custom-packaging" size="lg" variant="secondary">
              Design custom packaging
            </ButtonLink>
          </motion.div>
        </div>

        <motion.div
          initial={reduce ? false : { opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.7, delay: 0.2 }}
        >
          <img
            src={heroImage}
            alt="Zolo Packing: one stop for startups, covering packaging, branding, marketing, social media and lead generation"
            width={1400}
            height={732}
            className="w-full rounded-3xl shadow-2xl shadow-brand-900/10"
          />
        </motion.div>
      </Container>
    </section>
  )
}
