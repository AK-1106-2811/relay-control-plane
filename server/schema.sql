CREATE TABLE IF NOT EXISTS repos (
 id text primary key, name text not null, installation text, branch text default 'main',
 ttl int default 60, paused boolean default false, disabled boolean default false,
 version bigint default 0, synced timestamptz, created timestamptz default now()
);
CREATE TABLE IF NOT EXISTS agents (
 id uuid primary key, repo text references repos on delete cascade, name text not null,
 secret text unique, revoked boolean default false, seen timestamptz default now(),
 unique(repo,name), unique(repo,id)
);
ALTER TABLE agents ADD COLUMN IF NOT EXISTS last_contact timestamptz;
ALTER TABLE agents ADD COLUMN IF NOT EXISTS key_expires timestamptz;
ALTER TABLE agents ADD COLUMN IF NOT EXISTS key_version integer NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS expiring_agent_keys ON agents(key_expires)
 WHERE key_expires IS NOT NULL AND secret IS NOT NULL;
CREATE TABLE IF NOT EXISTS leases (
 id uuid primary key, repo text references repos on delete cascade, agent uuid,
 issue integer not null, paths text[] not null, branch text not null,
 created timestamptz default clock_timestamp(), expires timestamptz not null, released timestamptz,
 request_key text, foreign key(repo,agent) references agents(repo,id),
 unique(repo,branch),unique(repo,agent,request_key)
);
CREATE INDEX IF NOT EXISTS current_leases ON leases(repo,expires) WHERE released is null;
CREATE TABLE IF NOT EXISTS waitlist (
 id uuid primary key, repo text not null, agent uuid not null, issue integer not null,
 paths text[] not null, ttl integer not null, request_key text,
 created timestamptz not null default clock_timestamp(),
 expires timestamptz not null default clock_timestamp()+interval '2 hours',
 foreign key(repo,agent) references agents(repo,id) on delete cascade,
 unique(repo,agent)
);
CREATE TABLE IF NOT EXISTS pulls (
 repo text references repos on delete cascade, num int, sha text, title text, branch text,
 issue int, agent text, status text, detail jsonb, updated timestamptz default now(), primary key(repo,num)
);
CREATE TABLE IF NOT EXISTS events (
 id bigserial primary key, repo text references repos on delete cascade, kind text,
 message text, at timestamptz default clock_timestamp()
);
CREATE INDEX IF NOT EXISTS event_time ON events(repo,at desc);
CREATE INDEX IF NOT EXISTS activity_by_id ON events(repo,id desc);
CREATE TABLE IF NOT EXISTS deliveries (id text primary key, at timestamptz default now());
CREATE TABLE IF NOT EXISTS jobs (
 repo text references repos on delete cascade, target text, payload jsonb, revision bigint default 1,
 due timestamptz default now(), owner uuid, until_time timestamptz, attempts int default 0,
 error text, primary key(repo,target)
);
-- The GitHub App allowance is shared by repositories on one installation.
CREATE TABLE IF NOT EXISTS github_limits (
 installation text PRIMARY KEY, retry_at timestamptz NOT NULL, failures int NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS due_jobs ON jobs(due);
CREATE TABLE IF NOT EXISTS reviews (
 repo text references repos on delete cascade, digest text, result jsonb, at timestamptz default now(), primary key(repo,digest)
);
CREATE TABLE IF NOT EXISTS usage_daily (
 repo text references repos on delete cascade, day date, calls int not null, primary key(repo,day)
);
ALTER TABLE usage_daily ADD COLUMN IF NOT EXISTS measured int not null default 0;
ALTER TABLE usage_daily ADD COLUMN IF NOT EXISTS input_tokens bigint not null default 0;
ALTER TABLE usage_daily ADD COLUMN IF NOT EXISTS output_tokens bigint not null default 0;
ALTER TABLE repos ADD COLUMN IF NOT EXISTS model_limit int CHECK(model_limit>=0);
CREATE TABLE IF NOT EXISTS subscriptions (
 id uuid primary key, repo text not null references repos, installation text not null,
 live boolean not null, payer text not null, customer text unique,
 checkout_key uuid not null, checkout_session text, subscription text unique,
 state text not null default 'pending', price text, period_start timestamptz,
 period_end timestamptz, ending boolean not null default false,
 calls int not null default 0, revision bigint not null default 0, checked timestamptz,
 unique(repo,installation,live)
);
CREATE INDEX IF NOT EXISTS payer_accounts ON subscriptions(payer,live);
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS next_check timestamptz not null default now()+interval '5 minutes';
CREATE INDEX IF NOT EXISTS billing_due ON subscriptions(live,next_check) WHERE customer is not null;
CREATE TABLE IF NOT EXISTS billing_events (
 id text primary key, at timestamptz not null default now()
);
CREATE TABLE IF NOT EXISTS request_windows (
 bucket text primary key,hits int not null,expires timestamptz not null
);
CREATE INDEX IF NOT EXISTS expired_windows ON request_windows(expires);
CREATE TABLE IF NOT EXISTS sessions (
 id text primary key, profile jsonb, expires timestamptz not null
);
CREATE TABLE IF NOT EXISTS free_service (
 singleton boolean primary key check(singleton), app_id text not null, origin text not null
);
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS login_started timestamptz;
-- Pending consent ends at sign-out. Approved agents have separate credentials.
ALTER TABLE agents ADD COLUMN IF NOT EXISTS mcp_client text;
CREATE TABLE IF NOT EXISTS mcp_clients (
 id text primary key, redirects jsonb not null, expires timestamptz not null
);
CREATE TABLE IF NOT EXISTS mcp_setups (
 sid text primary key references sessions on delete cascade,
 repo text not null references repos on delete cascade,
 agent uuid not null, label text not null, version int,
 request_hash text unique, request jsonb, expires timestamptz not null
);
CREATE TABLE IF NOT EXISTS mcp_grants (
 agent uuid primary key references agents on delete cascade,
 client text not null references mcp_clients on delete cascade,
 version int not null, audience text not null,
 code_hash text unique, challenge text, callback text, code_until timestamptz,
 access_hash text unique, refresh_hash text unique, access_until timestamptz,
 tasks jsonb
);
CREATE TABLE IF NOT EXISTS mcp_used_tokens (
 digest text primary key, agent uuid not null references mcp_grants on delete cascade
);
CREATE INDEX IF NOT EXISTS mcp_used_by_agent ON mcp_used_tokens(agent);
CREATE INDEX IF NOT EXISTS mcp_clients_expiry ON mcp_clients(expires);
CREATE INDEX IF NOT EXISTS mcp_client_grants ON mcp_grants(client);
CREATE INDEX IF NOT EXISTS sessions_by_user ON sessions ((profile->>'userId'));
CREATE TABLE IF NOT EXISTS login_attempts (
 id text primary key, proof text not null, started timestamptz not null default clock_timestamp()
);
CREATE INDEX IF NOT EXISTS login_attempts_by_time ON login_attempts(started);
ALTER TABLE login_attempts ADD COLUMN IF NOT EXISTS after_install boolean not null default false;
CREATE TABLE IF NOT EXISTS session_revocations (
 user_id text primary key, revoked_at timestamptz not null
);
-- An empty repo covers an entire GitHub installation, including unconnected repos.
CREATE TABLE IF NOT EXISTS installation_revocations (
 installation text not null, repo text not null, revoked_at timestamptz not null,
 primary key(installation,repo)
);

CREATE TABLE IF NOT EXISTS rules (
 id uuid primary key, repo text references repos on delete cascade,
 first_path text not null, second_path text not null, origin text not null,
 created timestamptz default now(), unique(repo,first_path,second_path)
);
CREATE TABLE IF NOT EXISTS holds (
 repo text references repos on delete cascade, num int, branch text, issue int,
 reason text, keep int, created timestamptz default now(), primary key(repo,num)
);
ALTER TABLE holds ADD COLUMN IF NOT EXISTS pause_id uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE holds ADD COLUMN IF NOT EXISTS pause_sha text;
ALTER TABLE holds ADD COLUMN IF NOT EXISTS receipts jsonb NOT NULL DEFAULT '{}'::jsonb;
CREATE UNIQUE INDEX IF NOT EXISTS pause_identity ON holds(pause_id);
CREATE TABLE IF NOT EXISTS strikes (
 repo text references repos on delete cascade, num int, sha text, status text, count int,
 primary key(repo,num)
);
ALTER TABLE repos ADD COLUMN IF NOT EXISTS verifier text CHECK(verifier IN ('core','model'));
ALTER TABLE repos ADD COLUMN IF NOT EXISTS provider_id text;
ALTER TABLE repos ADD COLUMN IF NOT EXISTS team_reviews boolean not null default false;
ALTER TABLE repos ADD COLUMN IF NOT EXISTS review_enabled_at timestamptz;
ALTER TABLE repos ADD COLUMN IF NOT EXISTS independent_review boolean not null default false;
ALTER TABLE repos ADD COLUMN IF NOT EXISTS mixed boolean not null default false;
ALTER TABLE repos ADD COLUMN IF NOT EXISTS ready_only boolean not null default false;
ALTER TABLE leases ADD COLUMN IF NOT EXISTS section text;
ALTER TABLE leases ADD COLUMN IF NOT EXISTS intent jsonb;
ALTER TABLE leases ADD COLUMN IF NOT EXISTS intent_version integer NOT NULL DEFAULT 0;
ALTER TABLE waitlist ADD COLUMN IF NOT EXISTS section text;
ALTER TABLE waitlist ADD COLUMN IF NOT EXISTS claims jsonb;
ALTER TABLE leases ADD COLUMN IF NOT EXISTS issue_inferred boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS issue_plans (
  repo text REFERENCES repos ON DELETE CASCADE, issue integer NOT NULL,
  changed timestamptz NOT NULL, claims jsonb, at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(repo, issue)
);
ALTER TABLE repos ADD COLUMN IF NOT EXISTS disconnected_at timestamptz;
CREATE INDEX IF NOT EXISTS disconnected_repos ON repos(disconnected_at) WHERE disabled;
-- Operator-only history, isolated from the live workspace even on same-install reconnects.
CREATE TABLE IF NOT EXISTS workspace_history (
  archive_id uuid not null, repo text not null, installation text, disconnected_at timestamptz not null,
  kind text not null, item jsonb not null
);
CREATE INDEX IF NOT EXISTS workspace_history_lookup ON workspace_history(repo,installation,archive_id);
CREATE TABLE IF NOT EXISTS attestations (
 repo text references repos on delete cascade, num int, digest text not null,
 actor text not null, note text not null, created timestamptz not null default now(),
 primary key(repo,num)
);
ALTER TABLE attestations ADD COLUMN IF NOT EXISTS actor_id text;
CREATE TABLE IF NOT EXISTS change_requests (
 repo text references repos on delete cascade, num int, sha text not null,
 id uuid not null unique, actor text not null, actor_id text not null, note text not null,
 created timestamptz not null default now(), primary key(repo,num)
);

-- Managed runs share the existing reservation namespace. Never expose draft
-- contents in a lease, a routine dashboard refresh or an event message.
ALTER TABLE repos ADD COLUMN IF NOT EXISTS managed_only boolean NOT NULL DEFAULT false;
ALTER TABLE leases ADD COLUMN IF NOT EXISTS controlled boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS controlled_runs (
 id uuid PRIMARY KEY, repo text NOT NULL, agent uuid NOT NULL, issue int NOT NULL,
 paths text[] NOT NULL, goal text NOT NULL, plan text NOT NULL, outcome text NOT NULL,
 actor text NOT NULL, state text NOT NULL CHECK (state IN
 ('requested','ready','running','paused','review','exported','stopped','expired')),
 lease uuid UNIQUE REFERENCES leases(id) ON DELETE CASCADE,
 revision int NOT NULL DEFAULT 1, reason text NOT NULL, provider text NOT NULL,
 created timestamptz NOT NULL DEFAULT clock_timestamp(), updated timestamptz NOT NULL DEFAULT clock_timestamp(),
 base text, expected text, draft jsonb,
 FOREIGN KEY(repo,agent) REFERENCES agents(repo,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS controlled_recent ON controlled_runs(repo,updated DESC);
CREATE INDEX IF NOT EXISTS controlled_active ON controlled_runs(repo,state);
CREATE TABLE IF NOT EXISTS watch_reports (
 repo text NOT NULL, agent uuid NOT NULL, failed boolean NOT NULL,
 message text NOT NULL, at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(repo,agent), FOREIGN KEY(repo,agent) REFERENCES agents(repo,id) ON DELETE CASCADE
);
