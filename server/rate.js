import { hash } from './db.js'

// A single conditional upsert gives every replica the same counter and reset
// deadline. Use PostgreSQL time so a clock change on one web host cannot reset it.
export class RequestStore {
  constructor(db, scope) {
    this.db = db
    this.prefix = scope + ':'
  }
  init(options) {
    this.windowMs = options.windowMs
  }
  async increment(key) {
    const row = await this.db.one(
      `insert into request_windows(bucket,hits,expires)
      values($1,1,statement_timestamp()+$2*interval '1 millisecond')
      on conflict(bucket) do update set
        hits=case when request_windows.expires<=statement_timestamp() then 1 else request_windows.hits+1 end,
        expires=case when request_windows.expires<=statement_timestamp() then excluded.expires else request_windows.expires end
      returning hits,expires`,
      [this.prefix + hash(key), this.windowMs],
    )
    return { totalHits: row.hits, resetTime: new Date(row.expires) }
  }
  async decrement(key) {
    await this.db.all(
      'update request_windows set hits=greatest(0,hits-1) where bucket=$1 and expires>now()',
      [this.prefix + hash(key)],
    )
  }
  async resetKey(key) {
    await this.db.all('delete from request_windows where bucket=$1', [this.prefix + hash(key)])
  }
}
