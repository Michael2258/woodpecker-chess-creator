import { describe, expect, it } from 'vitest'
import { findLinks, linkLabel } from './links'

describe('findLinks', () => {
  it('finds each address once, without the punctuation around it', () => {
    expect(findLinks('See https://lichess.org/study/a/b. Also (http://x.org/y), https://lichess.org/study/a/b')).toEqual([
      'https://lichess.org/study/a/b',
      'http://x.org/y',
    ])
    expect(findLinks('https://en.wikipedia.org/wiki/Fork_(chess)')).toEqual(['https://en.wikipedia.org/wiki/Fork_(chess)'])
  })

  it('ignores anything that is not a web address', () => {
    expect(findLinks('Position after 1. d4 d5. javascript:alert(1) https://')).toEqual([])
  })

  it('shortens the label', () => {
    expect(linkLabel('https://www.lichess.org/study/a/')).toBe('lichess.org/study/a')
  })
})
