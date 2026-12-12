"""Single command local demo; creates disposable state, not a network service."""
from datetime import datetime,timezone
import json, subprocess, sys, tempfile
from pathlib import Path
from outcomes import digest
from policy import Identity, Evidence, decide
from evolution_lane import Registry, Hold, release

def run_demo():
    root=Path(__file__).absolute().parent
    result={"scope":"offline-staging","live_provider_calls":0,"production_changes":0}
    with tempfile.TemporaryDirectory(prefix="friday-demo-") as temp:
        here=Path(temp)
        phases=[]
        for phase in ("start","check-partial","recover","status"):
            p=subprocess.run([sys.executable,"-B",str(root/"outcome_demo.py"),str(here/"outcome"),phase],
                             check=True,capture_output=True,text=True,timeout=10)
            phases.append(json.loads(p.stdout))
        if [phase["status"] for phase in phases]!=["VERIFY","WAIT","DONE","DONE"]:
            raise RuntimeError("unexpected outcome progression")
        result["outcome_restart"]={"states":[p["status"] for p in phases],"attempts":phases[-1]["attempt"],"final_receipt":phases[-1]["proof"],"audit_tip":phases[-1]["audit_tip"]}
        ident=Identity("owner",1,("report","research"),(22,8),"Asia/Kolkata",("short-status",),("report",))
        key=ident.pin()
        context=digest("synthetic-task")
        for name,profile,expected in (
            ("approved_staged_candidate","expanded","MONITOR_PASS"),
            ("detected_regression","narrow-minutes","ROLLED_BACK"),
        ):
            cap="duration-ms";path=here/(name+".sqlite")
            r=Registry(path,key,create=True)
            try:
                previous=r.resolve("already-running",cap,context,key)
                r.discover(cap,release(cap,profile),100,key)
                stages=[r.tick(now,key) for now in (100,160,220)]
                current=r.resolve("new-task",cap,context,key)
            finally:r.close()
            # Monitor runs after the Registry has been reopened from the same bounded ledger.
            r=Registry(path,key)
            try:
                stages.append(r.tick(280,key))
                if stages!=["SHADOW_QUEUED","CANARY_QUEUED","STAGING_APPLIED",expected]:
                    raise RuntimeError("unexpected evolution progression: "+repr(stages))
                if r.resolve("already-running",cap,context,key)!=previous:
                    raise RuntimeError("old task was silently repinned")
                active=r.resolve("after-monitor",cap,context,key)
                if (expected=="ROLLED_BACK" and active!=previous) or (expected=="MONITOR_PASS" and active!=current):
                    raise RuntimeError("wrong active release after monitoring")
                if expected=="ROLLED_BACK":
                    try:r.resolve("new-task",cap,context,key)
                    except Hold:pass
                    else:raise RuntimeError("a rolled-back pin escaped quarantine")
                result[name]={"stages":stages,"baseline":previous,"staged":current,"final":active,"ledger_tip":r.audit()[-1]["sha"]}
            finally:r.close()
        result["proactive_policy"]=decide(ident,bound_pin=key,capability="report",
            evidence=Evidence("independent_verifier",digest("synthetic-change"),"verified_service_change",True),
            now=datetime(2026,12,12,17,tzinfo=timezone.utc),quota=10,reserve=2)
        if result["proactive_policy"]!="DEFER_QUIET_HOURS":raise RuntimeError("quiet-hours check did not hold")
        return result

if __name__=="__main__":
    print(json.dumps(run_demo(),indent=2,sort_keys=True))
