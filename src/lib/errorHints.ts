// Plain-language explanations for the Instagram errors people actually run into.
// Shown next to the raw message in the Activity tab.

const HINTS: [RegExp, string][] = [
  [
    /disabled access to Instagram Direct Messaging/i,
    'Turn on “Allow access to messages” in the Instagram app: Settings and activity → Messages and story replies → Message controls → Connected tools. Unlinking a Facebook Page can switch it off.',
  ],
  [
    /outside of allowed window|24 hours/i,
    'Instagram only lets you message someone within 24 hours of their last message or button tap.',
  ],
  [
    /already (been )?(sent|replied)|private repl/i,
    'Instagram allows one automatic DM per comment, within 7 days of it.',
  ],
  [
    /\(#10\)|does not have permission|permission.*instagram_manage/i,
    'The token is missing a permission. Generate a new token that includes instagram_manage_messages and instagram_manage_comments, then reconnect in Setup.',
  ],
  [
    /\(#190\)|session has expired|access token.*(expired|invalid)|invalid oauth/i,
    'The access token no longer works. Generate a new one in Meta and reconnect in Setup.',
  ],
  [
    /\(#4\)|\(#32\)|\(#613\)|rate limit|too many calls/i,
    'Instagram is rate-limiting the account. It recovers by itself after a while.',
  ],
  [
    /user (is )?unavailable|cannot be messaged|no matching user/i,
    'This person can’t be messaged (deactivated account, blocked you, or restricted their DMs).',
  ],
];

export function errorHint(detail: string | null | undefined): string | null {
  if (!detail) return null;
  return HINTS.find(([re]) => re.test(detail))?.[1] ?? null;
}
