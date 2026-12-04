import { getSetting } from '@/lib/settings';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Privacy policy', robots: { index: true, follow: false } };

// Meta requires a privacy policy URL before your app can go Live.
export default async function Privacy() {
  const [ig, ai] = await Promise.all([getSetting('instagram').catch(() => null), getSetting('ai').catch(() => null)]);
  const name = ig ? '@' + ig.username : 'this Instagram account';
  return (
    <main style={{ maxWidth: 680, lineHeight: 1.65 }}>
      <h1>Privacy policy</h1>
      <p>This tool is used by {name} to automatically reply to Instagram comments and messages.</p>
      <p>
        When you comment on a post or send a message to {name}, we process your Instagram-scoped user ID, your username and the text
        you sent, only to send you the reply you asked for. We store your ID and the time we messaged you so that we don’t message
        you twice. We don’t sell or share this data with anyone. Activity records are deleted after 90 days.
      </p>
      {ai && (
        <p>
          To help {name} read and answer comments, the text of comments on {name}’s posts is sent to Anthropic, which sorts them
          into categories (for example questions or feedback) on our behalf. Anthropic doesn’t use this data to train its models.
        </p>
      )}
      <p>
        If you send your email address in a DM to get a link, we store it together with your username, so {name} can send you
        what you asked for. We don’t sell it or share it with anyone.
      </p>
      <p>To have your data deleted, send a direct message to {name} saying “delete my data”.</p>
    </main>
  );
}
