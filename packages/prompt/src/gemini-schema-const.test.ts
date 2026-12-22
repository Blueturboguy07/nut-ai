import { describe, expect, it } from 'vitest'
import * as fc from 'fast-check'
import { VISION_WIRE_SCHEMA } from '@nutai/core-schema'
import { geminiWireSchema } from './wire-transforms.js'

type SchemaNode = Record<string, unknown>

const isObj = (v: unknown): v is SchemaNode =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * Walks every position in a JSON Schema where schema keywords are expected:
 * root, property value schemas, array item schemas, composition branches
 * (anyOf/oneOf/allOf), and definitions. Does not treat keys inside `properties`
 * or values inside `enum` as schema keywords.
 */
function collectSchemaNodes(root: unknown): SchemaNode[] {
  const out: SchemaNode[] = []
  const stack: unknown[] = [root]
  while (stack.length > 0) {
    const cur = stack.pop()
    if (!isObj(cur)) continue
    out.push(cur)

    if (isObj(cur['properties'])) {
      for (const propSchema of Object.values(cur['properties'])) {
        stack.push(propSchema)
      }
    }
    if (cur['items'] !== undefined) {
      if (Array.isArray(cur['items'])) {
        for (const item of cur['items']) stack.push(item)
      } else {
        stack.push(cur['items'])
      }
    }
    if (Array.isArray(cur['prefixItems'])) {
      for (const item of cur['prefixItems']) stack.push(item)
    }
    for (const key of ['anyOf', 'oneOf', 'allOf'] as const) {
      const branches = cur[key]
      if (Array.isArray(branches)) {
        for (const branch of branches) stack.push(branch)
      }
    }
    if (isObj(cur['additionalProperties'])) {
      stack.push(cur['additionalProperties'])
    }
    for (const defsKey of ['$defs', 'definitions'] as const) {
      const defs = cur[defsKey]
      if (isObj(defs)) {
        for (const defSchema of Object.values(defs)) stack.push(defSchema)
      }
    }
  }
  return out
}

const hasOwn = (obj: SchemaNode, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(obj, key)

describe('geminiWireSchema const conversion', () => {
  it('converts a top-level const into enum: [v] and removes const', () => {
    const input = { type: 'string', const: '1.0.0' }
    const snapshot = structuredClone(input)
    const out = geminiWireSchema(input) as SchemaNode

    expect(out['enum']).toEqual(['1.0.0'])
    expect(hasOwn(out, 'const')).toBe(false)
    expect(input).toEqual(snapshot)
  })

  it('handles falsy const values (empty string, zero, false) without dropping them', () => {
    for (const [type, value] of [
      ['string', ''],
      ['integer', 0],
      ['boolean', false],
    ] as const) {
      const input = { type, const: value }
      const out = geminiWireSchema(input) as SchemaNode
      expect(out['enum']).toEqual([value])
      expect(hasOwn(out, 'const')).toBe(false)
    }
  })

  it('converts deeply nested const inside object properties', () => {
    const input = {
      type: 'object',
      properties: {
        meta: {
          type: 'object',
          properties: {
            schema_version: { type: 'string', const: '1.0.0' },
          },
          required: ['schema_version'],
        },
      },
      required: ['meta'],
    }
    const snapshot = structuredClone(input)
    const out = geminiWireSchema(input) as SchemaNode

    const meta = (out['properties'] as SchemaNode)['meta'] as SchemaNode
    const version = (meta['properties'] as SchemaNode)['schema_version'] as SchemaNode
    expect(version['enum']).toEqual(['1.0.0'])
    expect(hasOwn(version, 'const')).toBe(false)
    expect(input).toEqual(snapshot)
  })

  it('converts const inside anyOf branches', () => {
    const input = {
      anyOf: [
        {
          type: 'object',
          properties: { kind: { type: 'string', const: 'meal' } },
          required: ['kind'],
        },
        {
          type: 'object',
          properties: { kind: { type: 'string', const: 'drink' } },
          required: ['kind'],
        },
      ],
    }
    const snapshot = structuredClone(input)
    const out = geminiWireSchema(input) as SchemaNode

    const branches = out['anyOf'] as SchemaNode[]
    expect(branches).toHaveLength(2)
    const firstKind = (branches[0]!['properties'] as SchemaNode)['kind'] as SchemaNode
    const secondKind = (branches[1]!['properties'] as SchemaNode)['kind'] as SchemaNode
    expect(firstKind['enum']).toEqual(['meal'])
    expect(hasOwn(firstKind, 'const')).toBe(false)
    expect(secondKind['enum']).toEqual(['drink'])
    expect(hasOwn(secondKind, 'const')).toBe(false)
    expect(input).toEqual(snapshot)
  })

  it('converts const inside array items, including nested arrays', () => {
    const input = {
      type: 'array',
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            tag: { type: 'string', const: 'verified' },
          },
          required: ['tag'],
        },
      },
    }
    const snapshot = structuredClone(input)
    const out = geminiWireSchema(input) as SchemaNode

    const innerArray = out['items'] as SchemaNode
    const elem = innerArray['items'] as SchemaNode
    const tag = (elem['properties'] as SchemaNode)['tag'] as SchemaNode
    expect(tag['enum']).toEqual(['verified'])
    expect(hasOwn(tag, 'const')).toBe(false)
    expect(input).toEqual(snapshot)
  })

  it('converts const inside nullable anyOf branches and nullable type arrays', () => {
    const nullableAnyOf = {
      anyOf: [{ type: 'string', const: 'exact' }, { type: 'null' }],
    }
    const nullableAnyOfSnap = structuredClone(nullableAnyOf)
    const outAnyOf = geminiWireSchema(nullableAnyOf) as SchemaNode
    const anyOfNodes = collectSchemaNodes(outAnyOf)

    for (const n of anyOfNodes) {
      expect(hasOwn(n, 'const')).toBe(false)
    }
    expect(
      anyOfNodes.some((n) => Array.isArray(n['enum']) && n['enum'].length === 1 && n['enum'][0] === 'exact'),
    ).toBe(true)
    expect(nullableAnyOf).toEqual(nullableAnyOfSnap)

    const nullableTypeArray = {
      type: ['string', 'null'],
      const: 'exact',
    }
    const nullableTypeSnap = structuredClone(nullableTypeArray)
    const outType = geminiWireSchema(nullableTypeArray) as SchemaNode

    expect(outType['enum']).toEqual(['exact'])
    expect(outType['nullable']).toBe(true)
    expect(hasOwn(outType, 'const')).toBe(false)
    expect(nullableTypeArray).toEqual(nullableTypeSnap)

    const nullableObjectWithConst = {
      anyOf: [
        {
          type: 'object',
          properties: { status: { type: 'string', const: 'ok' } },
          required: ['status'],
        },
        { type: 'null' },
      ],
    }
    const outObj = geminiWireSchema(nullableObjectWithConst) as SchemaNode
    const objNodes = collectSchemaNodes(outObj)
    for (const n of objNodes) {
      expect(hasOwn(n, 'const')).toBe(false)
    }
    expect(
      objNodes.some((n) => Array.isArray(n['enum']) && n['enum'].length === 1 && n['enum'][0] === 'ok'),
    ).toBe(true)
  })

  it('leaves no const keyword anywhere in the real VISION_WIRE_SCHEMA', () => {
    const snapshot = structuredClone(VISION_WIRE_SCHEMA)
    const out = geminiWireSchema(VISION_WIRE_SCHEMA)
    const nodes = collectSchemaNodes(out)

    expect(nodes.length).toBeGreaterThan(0)
    for (const node of nodes) {
      expect(hasOwn(node, 'const')).toBe(false)
    }
    expect(VISION_WIRE_SCHEMA).toEqual(snapshot)
  })
})

describe('geminiWireSchema const property tests', () => {
  const propNameArb = fc.constantFrom('a', 'b', 'c', 'kind', 'version', 'label', 'flag', 'count')
  const primitiveLeaves: [SchemaNode, ...SchemaNode[]] = [
    { type: 'string' },
    { type: 'number' },
    { type: 'integer' },
    { type: 'boolean' },
  ]
  const constValueArb = fc.oneof(
    fc.string({ maxLength: 12 }),
    fc.integer({ min: -100, max: 100 }),
    fc.boolean(),
  )

  const { schema: schemaArb } = fc.letrec<{
    leaf: SchemaNode
    schema: SchemaNode
  }>((tie) => ({
    leaf: fc.oneof(
      fc.constantFrom(...primitiveLeaves),
      fc.string({ maxLength: 12 }).map((v): SchemaNode => ({ type: 'string', const: v })),
      fc.integer({ min: -100, max: 100 }).map((v): SchemaNode => ({ type: 'integer', const: v })),
      fc.boolean().map((v): SchemaNode => ({ type: 'boolean', const: v })),
      constValueArb.map((v): SchemaNode => ({ const: v })),
      fc.string({ maxLength: 12 }).map((v): SchemaNode => ({ type: ['string', 'null'], const: v })),
    ),
    schema: fc.oneof(
      { maxDepth: 3 },
      tie('leaf'),
      tie('schema').map((items): SchemaNode => ({ type: 'array', items })),
      tie('schema').map((inner): SchemaNode => ({ anyOf: [inner, { type: 'null' }] })),
      fc
        .array(tie('schema'), { minLength: 2, maxLength: 3 })
        .map((branches): SchemaNode => ({ anyOf: branches })),
      fc
        .dictionary(propNameArb, tie('schema'), { minKeys: 1, maxKeys: 3 })
        .map((properties): SchemaNode => ({
          type: 'object',
          properties,
          required: Object.keys(properties),
        })),
    ),
  }))

  it('removes every const schema keyword across generated nested schemas without mutating input', () => {
    fc.assert(
      fc.property(schemaArb, (input) => {
        const snapshot = structuredClone(input)
        const out = geminiWireSchema(input)

        expect(input).toEqual(snapshot)
        for (const node of collectSchemaNodes(out)) {
          expect(hasOwn(node, 'const')).toBe(false)
        }
      }),
      { seed: 20260402, numRuns: 150 },
    )
  })

  it('turns a const leaf wrapped at any generated nesting path into enum: [v]', () => {
    type Step =
      | { kind: 'prop'; key: string }
      | { kind: 'array' }
      | { kind: 'anyOf' }
      | { kind: 'nullable' }

    const stepArb: fc.Arbitrary<Step> = fc.oneof(
      propNameArb.map((key): Step => ({ kind: 'prop', key })),
      fc.constant<Step>({ kind: 'array' }),
      fc.constant<Step>({ kind: 'anyOf' }),
      fc.constant<Step>({ kind: 'nullable' }),
    )

    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 16 }),
        fc.array(stepArb, { minLength: 0, maxLength: 5 }),
        (sentinel, steps) => {
          let wrapped: SchemaNode = { type: 'string', const: sentinel }
          for (const step of steps) {
            if (step.kind === 'prop') {
              wrapped = {
                type: 'object',
                properties: { [step.key]: wrapped },
                required: [step.key],
              }
            } else if (step.kind === 'array') {
              wrapped = { type: 'array', items: wrapped }
            } else if (step.kind === 'anyOf') {
              wrapped = { anyOf: [{ type: 'integer' }, wrapped] }
            } else {
              wrapped = { anyOf: [wrapped, { type: 'null' }] }
            }
          }

          const snapshot = structuredClone(wrapped)
          const out = geminiWireSchema(wrapped)
          expect(wrapped).toEqual(snapshot)

          const nodes = collectSchemaNodes(out)
          for (const node of nodes) {
            expect(hasOwn(node, 'const')).toBe(false)
          }
          const hasMatchingEnum = nodes.some(
            (node) => Array.isArray(node['enum']) && node['enum'].length === 1 && node['enum'][0] === sentinel,
          )
          expect(hasMatchingEnum).toBe(true)
        },
      ),
      { seed: 20260403, numRuns: 150 },
    )
  })
})
