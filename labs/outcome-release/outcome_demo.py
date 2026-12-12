"""No providers; two short-lived phases and actual local artifact verification."""
import argparse, hashlib, json
from pathlib import Path
from outcomes import Outcomes, Receipt, digest

def h(raw):
    return hashlib.sha256(raw).hexdigest()

def main():
    p=argparse.ArgumentParser()
    p.add_argument("workspace",type=Path)
    p.add_argument("phase",choices=["start","check-partial","recover","status"])
    a=p.parse_args()
    base=a.workspace
    if a.phase=="start":
        base.mkdir(mode=0o700,exist_ok=False)
    store=Outcomes(base/"outcomes.sqlite",initialize=a.phase=="start")
    g="report"
    file=base/"fixture.txt"
    expected=b"all expected report checks present\n"
    def worker(now,data):
        lease=store.claim(g,now)
        if lease is None:raise RuntimeError("no eligible attempt")
        file.write_bytes(data)
        store.report(lease,h(data),now+1)
    def check(now):
        l=store.pending(g)
        if l is None:raise RuntimeError("no pending independent check")
        observed=file.read_bytes()
        r=Receipt(g,l.revision,l.attempt,h(observed),
          {"content_matches":observed==expected,"newline_complete":observed.endswith(b"\n")},
          digest({"observed_sha256":h(observed),"length":len(observed)}))
        store.verify(l,r,now)
    if a.phase=="start":
        store.create(g,"Obtain the exact demo report without trusting a worker claim",["content_matches","newline_complete"],1)
        worker(1,b"incomplete")
    elif a.phase=="check-partial":check(3)
    elif a.phase=="recover":
        worker(8,expected)
        check(10)
    result=store.status(g)
    print(json.dumps({"scenario":"synthetic-local-file","phase":a.phase,
       "status":result["state"],"attempt":result["attempt"],"reason":result["hold"],
       "proof":result["result"],"audit_tip":store.verify_audit()},sort_keys=True))

if __name__=="__main__":main()
