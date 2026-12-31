import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { axe, toHaveNoViolations } from 'jest-axe'
import CommsFilterSubTabIcon from './CommsFilterSubTabIcon.vue'
import AllCategoriesGlyph from '@sentinel/ui/icons/AllCategoriesGlyph.vue'

expect.extend(toHaveNoViolations)

// Every sub-tab this section registers: MESHCORE and its four panes, the APRS parent, each APRS type,
// then repeaters. An id it does not know must fall through to the shared fallback glyph.
const CATEGORIES = [
  'mesh',
  'mesh:traffic',
  'mesh:channels',
  'mesh:direct',
  'mesh:nodes',
  'aprs',
  'aprs:all',
  'aprs:station',
  'aprs:weather',
  'aprs:object',
  'aprs:telemetry',
  'repeaters',
]

const glyphFor = (category: string) =>
  mount(CommsFilterSubTabIcon, { props: { category } }).find('svg').html()

describe('CommsFilterSubTabIcon', () => {
  it.each(CATEGORIES)('renders one decorative 19px glyph for "%s"', (category) => {
    const wrapper = mount(CommsFilterSubTabIcon, { props: { category } })
    const svgs = wrapper.findAll('svg')
    expect(svgs).toHaveLength(1)
    expect(svgs[0]!.attributes('aria-hidden')).toBe('true')
    expect(svgs[0]!.attributes('width')).toBe('19')
    expect(wrapper.html()).toContain('currentColor')
  })

  it('gives every sub-tab but the two ALLs a glyph of its own, and the fallback only to an unknown id', () => {
    const fallback = glyphFor('not-a-category')
    expect(glyphFor('aprs:moon')).toBe(fallback)
    expect(glyphFor('mesh:moon')).toBe(fallback)
    const glyphs = CATEGORIES.map(glyphFor)
    for (const glyph of glyphs) expect(glyph).not.toBe(fallback)
    // ALL TRAFFIC and ALL APRS share the grid.
    expect(new Set(glyphs).size).toBe(CATEGORIES.length - 1)
  })

  it.each(['mesh:traffic', 'aprs:all'])('uses the grid every section shares for %s', (category) => {
    const wrapper = mount(CommsFilterSubTabIcon, { props: { category } })
    expect(wrapper.findComponent(AllCategoriesGlyph).exists()).toBe(true)
  })

  it('draws MESHCORE as four nodes joined more than one way', () => {
    const svg = mount(CommsFilterSubTabIcon, { props: { category: 'mesh' } }).find('svg')
    expect(svg.findAll('circle')).toHaveLength(4)
    expect(svg.findAll('path')).toHaveLength(1)
  })

  it('draws the APRS parent as a digipeater hop: three nodes joined by two hops', () => {
    const svg = mount(CommsFilterSubTabIcon, { props: { category: 'aprs' } }).find('svg')
    expect(svg.findAll('circle')).toHaveLength(3)
    expect(svg.findAll('path')).toHaveLength(1)
    expect(svg.findComponent(AllCategoriesGlyph).exists()).toBe(false)
  })

  it('has no accessibility violations', async () => {
    const wrapper = mount(CommsFilterSubTabIcon, { props: { category: 'aprs:weather' } })
    expect(await axe(wrapper.element)).toHaveNoViolations()
  })
})
