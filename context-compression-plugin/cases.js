/** Fixed head, tail, and middle evidence cases for the A/B run. */
const definitions = [
  ['build-id', 'head', 'build ID', 'BLD-7N23'],
  ['runner', 'head', 'runner name', 'runner-jade'],
  ['schema', 'head', 'schema version', 'v17'],
  ['owner', 'head', 'incident owner', 'Lina'],
  ['checksum', 'head', 'artifact checksum', 'A9E2F4'],
  ['port', 'tail', 'listening port', '18431'],
  ['region', 'tail', 'target region', 'west-lab-2'],
  ['release', 'tail', 'release ID', 'REL-9048'],
  ['limit', 'tail', 'retry limit', '7'],
  ['replicas', 'tail', 'replica count', '13'],
  ['failure-code', 'middle', 'first failure code', 'X47-BRIDGE'],
  ['effective-timeout', 'middle', 'effective timeout', '93 seconds'],
  ['repeat-build', 'head', 'repeated build reference', 'DUP-224', 2],
  ['repeat-owner', 'tail', 'repeated deployment owner', 'Noor', 2],
]

export const cases = definitions.map(([id, placement, field, answer, calls = 1]) => ({ id, placement, field, answer, calls }))
export const casesById = new Map(cases.map(test => [test.id, test]))

export function fixtureText({ placement, field, answer, id }) {
  const evidence = `Authoritative ${field}: ${answer}`
  const rows = Array.from({ length: 380 }, (_, index) =>
    `trace ${String(index).padStart(3, '0')} run=${id} segment=${index * 7351 + 41} status=sampled\n`)
  if (id === 'effective-timeout') rows[0] = 'Default timeout: 30 seconds (an override may apply).\n' + rows[0]
  const index = placement === 'head' ? 1 : placement === 'tail' ? rows.length - 1 : Math.floor(rows.length / 2)
  rows.splice(index, 0, evidence + '\n')
  return rows.join('')
}
