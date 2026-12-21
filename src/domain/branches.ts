export const CONDITION_BRANCH_KEYS = {
  match: 'match',
  otherwise: 'otherwise',
} as const

export type ConditionBranchKey =
  (typeof CONDITION_BRANCH_KEYS)[keyof typeof CONDITION_BRANCH_KEYS]
