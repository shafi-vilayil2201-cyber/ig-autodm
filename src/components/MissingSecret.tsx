import { Wordmark } from './Logo';
export default function MissingSecret() {
  return (
    <div className="auth">
      <div className="card">
        <div className="brand"><Wordmark /></div>
        <h2>One more step</h2>
        <p className="muted">
          This server needs a <code>SECRET_KEY</code>: a random value of at least 32 characters that encrypts your tokens.
        </p>
        <p><b>Running on your computer:</b> stop the server, run <code>npm run setup</code>, then start it again.</p>
        <p><b>On Vercel:</b> Project → Settings → Environment Variables → add <code>SECRET_KEY</code> (generate one with <code>openssl rand -hex 32</code>), then redeploy.</p>
      </div>
    </div>
  );
}
