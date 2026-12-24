import type { AccessRule } from '@pixel-canvas/shared'

/** The rules in the words of the interface. */
export const ACCESS_LABELS: Record<AccessRule, string> = {
  owner: 'Only me',
  invited: 'People I invite',
  everyone: 'Everybody who is logged in',
}

/** The same for people who look at the picture of somebody else. */
export const accessNote = (access: AccessRule, owner: string): string =>
  ({
    owner: `Only ${owner} can draw here`,
    invited: `Only people invited by ${owner} can draw here`,
    everyone: 'Everybody who is logged in can draw here',
  })[access]
