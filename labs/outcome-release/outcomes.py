"""Offline Friday supervisor. Only trusted host code may call this API or open its DB."""
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
import hashlib, json, re, secrets, sqlite3

SCHEMA=1
IDENT=re.compile(r"[a-z0-9][a-z0-9_-]{0,63}",re.ASCII)
DIGEST=re.compile(r"[0-9a-f]{64}",re.ASCII)
ZERO="0"*64

def encoded(value):
    return json.dumps(value,sort_keys=True,separators=(",",":"),ensure_ascii=True,allow_nan=False)
def digest(value):
    return hashlib.sha256(encoded(value).encode()).hexdigest()
def exact_text(value,limit):
    return type(value) is str and 0<len(value)<=limit and value.strip()==value
def identifier(value):
    return type(value) is str and IDENT.fullmatch(value) is not None
def sha(value):
    return type(value) is str and DIGEST.fullmatch(value) is not None
def stamp(value):
    if type(value) is not int or not 0<=value<=2**53-100000: raise ValueError("invalid time")
    return value

@dataclass(frozen=True)
class Lease:
    goal:str
    revision:int
    attempt:int
    nonce:str

@dataclass(frozen=True)
class Receipt:
    goal:str
    revision:int
    attempt:int
    artifact:str # SHA-256 of immutable artifact observed by trusted verifier
    checks:dict
    evidence:str # SHA-256 of trusted observation record, never a worker assertion

class Outcomes:
    def __init__(self,path,*,initialize=False):
        self.path=Path(path)
        # Explicit create or open nothing: a missing mount must not create a fresh journal.
        if initialize:
            self.path.touch(mode=0o600,exist_ok=False)
        with self.tx() as c:
            if initialize:
                for sql in (
                  "CREATE TABLE goals(id TEXT PRIMARY KEY, objective TEXT NOT NULL, checks TEXT NOT NULL, limit_n INTEGER NOT NULL, revision INTEGER NOT NULL DEFAULT 1, attempt INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'READY', hold TEXT NOT NULL DEFAULT '', nonce TEXT, due INTEGER NOT NULL DEFAULT 0, clock INTEGER NOT NULL, op TEXT, artifact TEXT, result TEXT, fingerprint TEXT, repeats INTEGER NOT NULL DEFAULT 0)",
                  "CREATE UNIQUE INDEX unique_operation ON goals(op) WHERE op IS NOT NULL",
                  "CREATE TABLE audit(seq INTEGER PRIMARY KEY, id TEXT NOT NULL, at INTEGER NOT NULL, event TEXT NOT NULL, payload TEXT NOT NULL, prior TEXT NOT NULL, hash TEXT NOT NULL)",
                  "CREATE TABLE operation_keys(key TEXT PRIMARY KEY, id TEXT NOT NULL, revision INTEGER NOT NULL, attempt INTEGER NOT NULL, status TEXT NOT NULL)",
                  "PRAGMA user_version=1",
                ): c.execute(sql)
            wanted={"goals","audit","operation_keys"}
            if c.execute("PRAGMA user_version").fetchone()[0]!=SCHEMA or not wanted.issubset({x[0] for x in c.execute("SELECT name FROM sqlite_schema WHERE type='table'")}):
                raise ValueError("unrecognized ledger; refuse to initialize or modify this file")
    @contextmanager
    def tx(self):
        c=sqlite3.connect(self.path.absolute().as_uri()+"?mode=rw",uri=True,timeout=10,isolation_level=None)
        c.row_factory=sqlite3.Row
        try:
            c.execute("PRAGMA synchronous=FULL")
            c.execute("BEGIN IMMEDIATE")
            yield c
            c.commit()
        except BaseException:
            c.rollback()
            raise
        finally:
            c.close()
    def _row(self,c,g):
        r=c.execute("SELECT * FROM goals WHERE id=?",(g,)).fetchone()
        if r is None:raise ValueError("unknown goal")
        return r
    def _now(self,r,now):
        if stamp(now)<r["clock"]:raise ValueError("clock moved backwards")
    def _audit(self,c,g,t,event,payload):
        old=c.execute("SELECT seq, hash FROM audit ORDER BY seq DESC LIMIT 1").fetchone()
        seq,prior=(old[0]+1,old[1]) if old else (1,ZERO)
        h=digest([seq,g,t,event,payload,prior])
        c.execute("INSERT INTO audit VALUES(?,?,?,?,?,?,?)",(seq,g,t,event,encoded(payload),prior,h))
        return h
    def create(self,g,objective,checks,now,limit=4):
        stamp(now)
        if not identifier(g) or not exact_text(objective,1000) or type(checks) not in (list,tuple) or not 1<=len(checks)<=30 or not all(identifier(x) for x in checks) or len(set(checks))!=len(checks) or type(limit) is not int or not 1<=limit<=12:
            raise ValueError("invalid goal contract")
        with self.tx() as c:
            wanted=(objective,encoded(sorted(checks)),limit)
            existing=c.execute("SELECT objective,checks,limit_n FROM goals WHERE id=?",(g,)).fetchone()
            if existing:
                if tuple(existing)!=wanted:raise ValueError("goal id is bound to original contract")
                return
            c.execute("INSERT INTO goals(id,objective,checks,limit_n,clock) VALUES(?,?,?,?,?)",(g,*wanted,now))
            self._audit(c,g,now,"create",{"checks":sorted(checks),"limit":limit,"objective_sha256":digest(objective)})
    def status(self,g):
        with self.tx() as c:
            r=dict(self._row(c,g))
            # Worker lease nonce is not exposed through status or persisted output receipts.
            r.pop("nonce")
            r["checks"]=json.loads(r["checks"])
            return r
    def _lease(self,c,l,now,state):
        if type(l) is not Lease:raise ValueError("invalid lease")
        r=self._row(c,l.goal)
        self._now(r,now)
        if (r["revision"],r["attempt"],r["nonce"],r["state"])!=(l.revision,l.attempt,l.nonce,state) or (state=="RUNNING" and now>=r["due"]):
            raise ValueError("stale, expired or revoked lease")
        return r
    def claim(self,g,now,ttl=60):
        if type(ttl) is not int or not 1<=ttl<=3600:raise ValueError("invalid ttl")
        with self.tx() as c:
            r=self._row(c,g)
            self._now(r,now)
            if r["state"] not in {"READY","WAIT","RUNNING"} or now<r["due"]:return None
            why="uncertain_effect" if r["op"] else "attempt_limit" if r["attempt"]>=r["limit_n"] else ""
            if why:
                c.execute("UPDATE goals SET state='HOLD',hold=?,nonce=NULL,clock=? WHERE id=?",(why,now,g))
                self._audit(c,g,now,"hold",{"reason":why})
                return None
            l=Lease(g,r["revision"],r["attempt"]+1,secrets.token_hex(16))
            c.execute("UPDATE goals SET state='RUNNING',attempt=?,nonce=?,clock=?,due=? WHERE id=?",(l.attempt,l.nonce,now,now+ttl,g))
            self._audit(c,g,now,"claim",{"attempt":l.attempt,"revision":l.revision})
            return l
    def arm(self,l,key,now):
        # This records intent only. Intentionally no dispatcher or production permissions.
        if not identifier(key):raise ValueError("invalid stable operation key")
        with self.tx() as c:
            r=self._lease(c,l,now,"RUNNING")
            if r["op"] is not None or c.execute("SELECT 1 FROM operation_keys WHERE key=?",(key,)).fetchone():
                raise ValueError("duplicate operation")
            c.execute("INSERT INTO operation_keys VALUES(?,?,?,?,?)",(key,l.goal,l.revision,l.attempt,"unresolved"))
            c.execute("UPDATE goals SET op=?,clock=? WHERE id=?",(key,now,l.goal))
            self._audit(c,l.goal,now,"arm",{"key":key})
    def report(self,l,artifact,now):
        if not sha(artifact):raise ValueError("artifact digest required")
        with self.tx() as c:
            self._lease(c,l,now,"RUNNING")
            c.execute("UPDATE goals SET state='VERIFY',artifact=?,clock=? WHERE id=?",(artifact,now,l.goal))
            self._audit(c,l.goal,now,"claim_received",{"artifact":artifact,"attempt":l.attempt})
    def pending(self,g):
        with self.tx() as c:
            r=self._row(c,g)
            return Lease(g,r["revision"],r["attempt"],r["nonce"]) if r["state"]=="VERIFY" else None
    def verify(self,l,receipt,now):
        # Only a host-owned verifier may construct and submit a receipt.
        with self.tx() as c:
            r=self._lease(c,l,now,"VERIFY")
            required=set(json.loads(r["checks"]))
            if (type(receipt) is not Receipt or (receipt.goal,receipt.revision,receipt.attempt,receipt.artifact)!=(l.goal,l.revision,l.attempt,r["artifact"])
                or not sha(receipt.evidence) or type(receipt.checks) is not dict or set(receipt.checks)!=required or any(type(v) is not bool for v in receipt.checks.values())):
                raise ValueError("receipt is not bound to this attempt and exact acceptance checks")
            fp=digest([receipt.artifact,receipt.checks]); repeats=r["repeats"]+1 if r["fingerprint"]==fp else 1
            if all(receipt.checks.values()): state,why="DONE",""
            elif r["op"]: state,why="HOLD","uncertain_effect"
            elif r["attempt"]>=r["limit_n"]: state,why="HOLD","attempt_limit"
            elif repeats>=2:state,why="HOLD","no_progress"
            else:state,why="WAIT","retry_due"
            if state=="DONE" and r["op"]:
                c.execute("UPDATE operation_keys SET status='verified' WHERE key=?",(r["op"],))
            c.execute("UPDATE goals SET state=?,hold=?,nonce=NULL,due=?,clock=?,result=?,fingerprint=?,repeats=? WHERE id=?",
                      (state,why,now+min(300,5*2**(l.attempt-1)) if state=="WAIT" else 0,now,receipt.evidence,fp,repeats,l.goal))
            self._audit(c,l.goal,now,"verification",{"artifact":receipt.artifact,"evidence":receipt.evidence,"checks":receipt.checks,"result":state})
            return state
    def change_authorization(self,g,command,now):
        """Trusted owner only. Cannot retract any action that already reached an external service."""
        with self.tx() as c:
            r=self._row(c,g)
            self._now(r,now)
            if command=="resume" and r["state"]=="PAUSED" and not r["op"]:
                state="READY"
            elif command in {"pause","cancel"} and r["state"] not in {"DONE","CANCELLED"}:
                state="PAUSED" if command=="pause" else "CANCELLED"
            else:raise ValueError("unauthorized state transition")
            why="reconcile_required" if r["op"] else ""
            c.execute("UPDATE goals SET state=?,hold=?,nonce=NULL,revision=revision+1,due=0,clock=? WHERE id=?",(state,why,now,g))
            self._audit(c,g,now,command,{"revision":r["revision"]+1,"reconcile_required":bool(r["op"])})
    def reconcile_absent(self,g,key,observation,now):
        """Record trusted proof of absence. Never auto-reopen cancelled work or reuse a key."""
        if not sha(observation):raise ValueError("trusted observation digest required")
        with self.tx() as c:
            r=self._row(c,g)
            self._now(r,now)
            if r["op"]!=key or not key or r["state"] not in {"HOLD","PAUSED","CANCELLED"}:raise ValueError("operation not reconcilable")
            c.execute("UPDATE operation_keys SET status='confirmed_absent' WHERE key=?",(key,))
            state="PAUSED" if r["state"]!="CANCELLED" else "CANCELLED"
            c.execute("UPDATE goals SET state=?,op=NULL,hold='',clock=?,revision=revision+1 WHERE id=?",(state,now,g))
            self._audit(c,g,now,"reconcile_absent",{"key":key,"observation":observation})
    def verify_audit(self):
        """Detect accidental or partial modifications, not an adversary with full DB access."""
        with self.tx() as c:
            prior=ZERO
            for n,r in enumerate(c.execute("SELECT * FROM audit ORDER BY seq"),1):
                if (r["seq"]!=n or r["prior"]!=prior or r["hash"]!=digest([n,r["id"],r["at"],r["event"],json.loads(r["payload"]),prior])):
                    raise ValueError("audit chain inconsistent")
                prior=r["hash"]
            return prior
