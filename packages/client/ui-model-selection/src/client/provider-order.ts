/** Shared provider display order for the composer and command model pickers. */

/**
 * Put the account and official providers first, preserving every other relative order.
 * @param groups - Provider groups in catalog order.
 * @returns a sorted copy; model order within each group is unchanged.
 */
export function orderModelProviders<T extends { readonly id: string }>(groups: readonly T[]): T[] {
  return groups.toSorted((left, right) =>
    (left.id === 'deepseek-account' ? 0 : left.id === 'deepseek-official' ? 1 : 2)
      - (right.id === 'deepseek-account' ? 0 : right.id === 'deepseek-official' ? 1 : 2))
}

/**
 * Whether every displayed provider group is a Dianzi-managed route, so the UI
 * can render a single flat model list without provider headings.
 * @param groups - Provider groups to inspect.
 * @returns true when at least one group exists and every group belongs to Dianzi.
 */
export function isDianziOnlyGroups(groups: readonly { readonly id: string }[]): boolean {
  return groups.length > 0 && groups.every(group => group.id === 'dianzi-harness' || group.id.startsWith('dianzi-harness-'))
}
