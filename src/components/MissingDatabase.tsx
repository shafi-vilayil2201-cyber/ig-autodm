import { Wordmark } from './Logo';
export default function MissingDatabase({ message }: { message: string }) {
  return (
    <div className="auth">
      <div className="card">
        <div className="brand"><Wordmark /></div>
        <h2>Connect a database</h2>
        <p className="muted">Rizzbox couldn’t open its database.</p>
        <p><b>On Vercel:</b> open your project → <b>Storage</b> → <b>Create Database</b> → <b>Neon</b> (free) → connect it to this project, then <b>Redeploy</b>.</p>
        <p><b>Elsewhere:</b> set <code>DATABASE_URL</code> to a Postgres connection string and restart.</p>
        <p className="hint">Details: {message}</p>
      </div>
    </div>
  );
}
