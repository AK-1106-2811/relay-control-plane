// Small supervised text classifier. Each phrase is a labelled training example,
// not a store fact. Numbers are masked so the model cannot learn demo prices.
const examples = {
  product: [
    'black sneakers size 8',
    'white shoes size 7',
    'black shoes uk 9',
    'काले जूते साइज 8',
    'सफेद स्नीकर्स साइज़ 7',
    'black trainers size 10',
    'kaale shoes size 7',
    'black sneakers in size 6',
  ],
  price: [
    '₹4000',
    'price is ₹3000',
    'only ₹1200',
    'for rs 2500',
    'दाम ₹2000',
    'कीमत 3000 रुपये',
    '₹1000 mein',
    'INR 900',
    'costs ₹800',
  ],
  stock: [
    'in stock',
    'available',
    'available now',
    'available hai',
    'in stock hai',
    'स्टॉक में हैं',
    'उपलब्ध हैं',
    'abhi available',
    'is available',
  ],
  delivery: [
    'delivery tomorrow',
    'delivered tomorrow',
    'arrives in 3 days',
    'delivery in 2 days',
    'kal delivery',
    'kal tak delivery',
    'कल डिलीवरी',
    'डिलीवरी कल',
    '3 दिन में डिलीवरी',
    '2 din mein delivery',
    'tomorrow',
    'delivery kal hogi',
    'ships in 4 days',
  ],
  returns: [
    '7 day returns',
    'return within 10 days',
    'returns in 5 days',
    'exchange only',
    'sirf exchange',
    'सिर्फ एक्सचेंज',
    '7 दिन में वापसी',
    '7 दिन की रिटर्न',
    '7 din return',
    '10 din ka return',
    '14 day return policy',
    '7 days to return',
  ],
  unknown: [
    'no returns',
    'free delivery',
    'not available',
    'delivery maybe',
    'out of stock',
    'if available',
    'get 5 percent off',
    'return or exchange',
    'not in stock',
    'no exchange',
  ],
}
function normalize(text) {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 2406))
    .replace(/(\d),(?=\d{3}(?!\d))/g, '$1')
    .replace(/₹\s*/g, '₹ ')
    .replace(/(\d)[-‑–](?=day)/g, '$1 ')
    .replace(/\s+/g, ' ')
    .trim()
}

function vector(text) {
  const words = normalize(text).replace(/\d+/g, '#').split(' ')
  const v = new Set(
    words.flatMap((word) => {
      const padded = '^' + word + '$'
      const features = ['w:' + word]
      for (let i = 0; i + 3 <= padded.length; i++) features.push(padded.slice(i, i + 3))
      return features
    }),
  )
  for (let i = 1; i < words.length; i++) v.add(words[i - 1] + ' ' + words[i])
  return v
}
const model = Object.entries(examples).flatMap(([field, phrases]) =>
  phrases.map((s) => ({ field, features: vector(s) })),
)
// One nearest neighbour on binary word, word-pair and character features.
function classify(s) {
  const v = vector(s)
  const best = new Map()
  for (const { field, features } of model) {
    let shared = 0
    for (const token of v) if (features.has(token)) shared++
    const score = shared / Math.sqrt(v.size * features.size)
    best.set(field, Math.max(best.get(field) || 0, score))
  }
  const [[field, score], [, second]] = [...best].sort((a, b) => b[1] - a[1])
  return {
    field: score >= 0.48 && score - second >= 0.08 ? field : 'unknown',
    similarity: Math.round(score * 100) / 100,
  }
}

// A prediction chooses a decoder. Only explicitly supported meanings are safe.
// Never carry arbitrary text from the draft into a shopper-facing answer.
const decoders = {
  product(s) {
    const m = s.match(
      /^(black|kaale|काले|white|सफेद) (?:shoes|trainers|sneakers|जूते|स्नीकर्स)(?: in)? (?:size|uk|साइज|साइज़) (\d{1,2})$/u,
    )
    if (m && +m[2] > 0)
      return { color: ['black', 'kaale', 'काले'].includes(m[1]) ? 'black' : 'white', size: +m[2] }
  },
  price(s) {
    const m = s.match(
      /^(?:(?:costs|for|price is|price|only|दाम|कीमत) )?(?:(?:₹|rs|inr) ?(\d{1,6})(?: mein)?|(\d{1,6}) (?:rupees|रुपये))$/u,
    )
    if (m && +(m[1] || m[2]) > 0) return +(m[1] || m[2])
  },
  stock(s) {
    if (/^(?:(?:is |abhi )?(?:in stock|available)(?: now| hai)?|स्टॉक में हैं|उपलब्ध हैं)$/u.test(s)) return true
  },
  delivery(s) {
    if (
      /^(?:(?:delivery |delivered |arrives )?tomorrow|kal(?: tak)? delivery|delivery kal(?: hogi)?|कल डिलीवरी|डिलीवरी कल)$/u.test(
        s,
      )
    )
      return 1
    const m = s.match(
      /^(?:(?:delivery|arrives|delivered) in (\d{1,2}) days?|(\d{1,2}) (?:दिन में डिलीवरी|din mein delivery))$/u,
    )
    if (m && +(m[1] || m[2]) > 0) return +(m[1] || m[2])
  },
  returns(s) {
    if (/^(?:exchange only|sirf exchange|सिर्फ एक्सचेंज)$/u.test(s)) return 0
    const m = s.match(
      /^(?:(\d{1,2}) (?:days? returns?(?: policy)?|days to return|din (?:ka )?return|दिन में वापसी|दिन की रिटर्न)|returns? (?:within|in) (\d{1,2}) days?)$/u,
    )
    if (m && +(m[1] || m[2]) > 0) return +(m[1] || m[2])
  },
}
export const fields = Object.keys(decoders)
// Split common sentence connectors only at explicit claim boundaries.
// Retain negatives, extra numbers, exceptions and unrecognised qualifiers.
function segments(text) {
  return normalize(text)
    .replace(/^(?:yes[,! ]+)?(?:the |these )?(?=(?:black|white) )/, '')
    .replace(/ (?:are|is) (?=(?:in stock|available)\b)/g, ', ')
    .replace(/ (?:for|at) (?=(?:₹|inr |rs ))/g, ', ')
    .replace(/ (?:cost|costs) (?=₹)/g, ', ')
    .replace(/(?:, | )(?:and |with |aur |और )(?:a )?/gu, ', ')
    .replace(/ (?:in uk size|uk size) /g, ' size ')
    .replace(/ (?=(?:कल डिलीवरी|kal tak delivery|available hai|उपलब्ध हैं|स्टॉक में हैं))/gu, ', ')
    .replace(/(\d|हैं|hai) (?=₹)/gu, '$1, ')
    .split(/[,.;!।]+/u)
    .map((x) => x.trim())
    .filter(Boolean)
}
export function extract(text) {
  const claims = {},
    evidence = [],
    issues = []
  if (typeof text !== 'string' || text.length > 500)
    return { claims, evidence, issues: ['Use a draft of up to 500 characters.'] }
  const parts = segments(text)
  for (const phrase of parts) {
    const result = classify(phrase)
    const field = result.field
    const value = decoders[field]?.(phrase)
    evidence.push({ phrase, ...result, value })
    if (value === undefined) issues.push('Unclear wording “' + phrase + '”')
    else if (Object.hasOwn(claims, field)) issues.push('Multiple claims about ' + field)
    else claims[field] = value
  }
  const missing = fields.filter((f) => !Object.hasOwn(claims, f))
  if (missing.length) issues.push('Missing ' + missing.join(', '))
  return { claims, evidence, issues }
}
