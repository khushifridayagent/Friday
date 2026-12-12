import hashlib
import sqlite3
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch
import evolution_lane as e

ID=hashlib.sha256(b"frozen owner identity / policy v1").hexdigest()
CTX=hashlib.sha256(b"immutable goal contract A").hexdigest()
C="duration-ms"
G=e.release(C,"expanded")
B=e.release(C,"baseline")
BAD=e.release(C,"narrow-minutes")

class EvolutionLaneTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.path=Path(self.tmp.name)/"evolution.db"
        self.r=e.Registry(self.path,ID,create=True)
    def tearDown(self):
        self.r.close();self.tmp.cleanup()
    def discover(self,rev=G):return self.r.discover(C,rev,100,ID)
    def tick(self,t):return self.r.tick(t,ID)
    def apply(self,rev=G):
        self.discover(rev)
        self.assertEqual([self.tick(t) for t in (100,160,220)],["SHADOW_QUEUED","CANARY_QUEUED","STAGING_APPLIED"])
    def test_new_state_is_explicit_and_never_recreated(self):
        with self.assertRaises(FileExistsError):e.Registry(self.path,ID,create=True)
        new=self.path.with_name("missing")
        with self.assertRaises(ValueError):e.Registry(new,ID)
        self.assertFalse(new.exists())
    def test_registry_is_owner_only(self):
        self.assertEqual(self.path.stat().st_mode & 0o777,0o600)
    def test_unknown_or_external_candidate_does_not_enter_registry(self):
        for x in ("0"*64,"latest","https://external.invalid/approved",{"approved":True}):
            with self.assertRaises(ValueError):self.discover(x)
        self.assertEqual([r["kind"] for r in self.r.audit()],["initialized"])
    def test_discovery_and_early_wakes_have_no_apply_effect(self):
        self.discover();self.assertEqual(self.tick(99),"IDLE");self.assertEqual(self.tick(100),"SHADOW_QUEUED")
        self.assertEqual(self.tick(159),"IDLE");self.assertEqual(self.tick(160),"CANARY_QUEUED")
        self.assertEqual(self.r.active(C)["rev"],B);self.assertEqual(self.tick(219),"IDLE")
    def test_even_very_late_wake_does_not_collapse_stages(self):
        self.discover()
        self.assertEqual(self.tick(5000),"SHADOW_QUEUED");self.assertEqual(self.tick(5000),"IDLE")
        self.assertEqual(self.r.active(C)["rev"],B)
    def test_restart_and_duplicate_discovery_preserve_due(self):
        self.discover();self.tick(100);self.r.close();self.r=e.Registry(self.path,ID)
        self.assertEqual(self.r.discover(C,G,159,ID),"shadow")
        self.assertEqual(self.tick(159),"IDLE");self.assertEqual(self.tick(160),"CANARY_QUEUED")
    def test_holdout_detects_real_narrow_minutes_regression_and_quarantines(self):
        self.apply(BAD)
        self.assertEqual(self.r.resolve("during",C,CTX,ID),BAD)
        self.assertIsNone(self.r.invoke("during",C,CTX,ID,"92:17"))
        self.assertEqual(self.tick(280),"ROLLED_BACK")
        self.assertEqual(self.r.invoke("after",C,CTX,ID,"92:17"),5537000)
        with self.assertRaises(e.Hold):self.r.resolve("during",C,CTX,ID)
        self.assertEqual(self.discover(BAD),"ROLLED_BACK")
    def test_first_monitor_blocks_new_proposal_even_if_wake_is_late(self):
        self.apply(G)
        with self.assertRaisesRegex(e.Hold,"independent monitor"):
            self.r.discover(C,BAD,9000,ID)
        self.assertEqual(self.tick(9000),"MONITOR_PASS")
        self.assertEqual(self.r.discover(C,BAD,9000,ID),"offline")
    def test_prior_task_keeps_pin_and_context_after_good_promotion(self):
        self.assertEqual(self.r.resolve("old",C,CTX,ID),B);self.apply()
        self.assertEqual(self.r.resolve("old",C,CTX,ID),B)
        self.assertIsNone(self.r.invoke("old",C,CTX,ID,"01:02:03"))
        self.assertEqual(self.r.invoke("new",C,CTX,ID,"01:02:03"),3723000)
        with self.assertRaises(e.Hold):self.r.resolve("old",C,"1"*64,ID)
    def test_monitor_has_separate_inputs_and_day_later_heartbeat(self):
        self.apply()
        self.assertEqual(self.tick(280),"MONITOR_PASS");self.assertEqual(self.tick(86679),"IDLE")
        self.assertEqual(self.tick(86680),"WATCH_PASS")
        ev=[r["data"]["evidence"] for r in self.r.audit() if "evidence" in r["data"]]
        self.assertEqual([x["stage"] for x in ev],["offline","shadow","canary","monitor","monitor"])
        self.assertEqual([ev[0]["before"],ev[0]["after"]],[2,4])
        for cap in e.CASES:
            inputs=[t for pack in e.CASES[cap].values() for t,v,c in pack];self.assertEqual(len(inputs),len(set(inputs)))
    def test_current_protected_identity_required_at_every_transition(self):
        self.discover();self.tick(100);self.tick(160)
        with self.assertRaises(e.Hold):self.r.tick(220,"0"*64)
        self.assertEqual(self.r.active(C)["rev"],B);self.tick(220)
        with self.assertRaises(e.Hold):self.r.tick(280,"0"*64)
        with self.assertRaises(e.Hold):self.r.resolve("x",C,CTX,"0"*64)
        with self.assertRaises(e.Hold):e.Registry(self.path,"0"*64)
        self.assertEqual(self.tick(280),"MONITOR_PASS")
    def test_unavailable_candidate_retries_then_stops(self):
        self.discover()
        with patch.object(e,"run",side_effect=TimeoutError("not logged")):
            self.assertEqual([self.tick(t) for t in (100,101,160,280)],["RETRY","IDLE","RETRY","CANDIDATE_HOLD"])
        self.assertEqual(self.tick(999),"IDLE");self.assertEqual(self.r.active(C)["rev"],B)
        self.assertNotIn("not logged",str(self.r.audit()))
    def test_monitor_outage_holds_even_incumbent_pin(self):
        self.apply();self.r.resolve("pinned",C,CTX,ID)
        with patch.object(e,"run",side_effect=TimeoutError):self.assertEqual(self.tick(280),"CAPABILITY_HOLD")
        with self.assertRaises(e.Hold):self.r.resolve("pinned",C,CTX,ID)
        with self.assertRaises(e.Hold):self.discover(BAD)
        self.assertEqual(self.r.invoke("other","storage-bytes",CTX,ID,"5 B"),5)
    def test_equal_score_or_false_boolean_not_promoted(self):
        for i,choice in enumerate((None,False)):
            if i:
                self.r.close();self.path=self.path.with_name("second.db");self.r=e.Registry(self.path,ID,create=True)
            self.discover()
            with patch.object(e,"run",return_value=choice):self.assertEqual(self.tick(100),"REJECTED")
            self.assertEqual(self.r.active(C)["rev"],B)
    def test_unverified_fallback_on_monitor_holds_instead_of_rollback(self):
        self.apply()
        with patch.object(e,"run",return_value=None):self.assertEqual(self.tick(280),"CAPABILITY_HOLD")
        self.assertEqual(self.r.active(C)["rev"],G)
        with self.assertRaises(e.Hold):self.r.invoke("new",C,CTX,ID,"1:01")
    def test_second_capability_runs_with_its_own_pack_and_digest(self):
        other="storage-bytes";s=e.release(other,"expanded")
        with self.assertRaises(ValueError):self.r.discover(other,G,100,ID)
        self.r.discover(other,s,100,ID)
        for t in (100,160,220):self.tick(t)
        self.assertEqual(self.r.invoke("quota",other,CTX,ID,"2 MiB"),2097152)
        self.assertEqual(self.r.invoke("quota",other,CTX,ID,"2 MB"),2000000)
        self.assertEqual(self.r.active(C)["rev"],B)
    def test_pending_proposal_becomes_stale_when_base_changes(self):
        self.discover(G);self.r.discover(C,BAD,101,ID)
        for t in (100,101,160,161,220):self.tick(t)
        self.assertEqual(self.tick(221),"STALE");self.assertEqual(self.r.active(C)["rev"],G)
    def test_atomic_cas_across_two_registry_connections(self):
        self.discover();self.tick(100);self.tick(160)
        barrier=threading.Barrier(2);original=e._paired
        def staged(*args):
            pair=original(*args);barrier.wait(timeout=4);return pair
        def once(_):
            r=e.Registry(self.path,ID)
            try:return r.tick(220,ID)
            finally:r.close()
        with patch.object(e,"_paired",side_effect=staged):
            with ThreadPoolExecutor(2) as pool:ret=list(pool.map(once,range(2)))
        self.assertEqual(sorted(ret),["RACED","STAGING_APPLIED"])
        self.assertEqual(sum(r["kind"]=="STAGING_APPLIED" for r in self.r.audit()),1)
    def test_evaluator_runs_outside_mutation_transaction(self):
        self.discover();orig=e._paired
        def probe(*args):
            second=sqlite3.connect(self.path,isolation_level=None,timeout=0)
            try:second.execute("BEGIN IMMEDIATE");second.rollback()
            finally:second.close()
            return orig(*args)
        with patch.object(e,"_paired",side_effect=probe):self.assertEqual(self.tick(100),"SHADOW_QUEUED")
    def test_audit_detects_internal_chain_damage(self):
        self.discover();self.r.db.execute("UPDATE events SET data='{}' WHERE seq=2")
        with self.assertRaises(e.Hold):self.r.audit()
        with self.assertRaises(e.Hold):e.Registry(self.path,ID)
    def test_content_address_and_suite_version_pinned_on_open(self):
        self.assertNotEqual(G,B);self.assertNotEqual(G,e.release("storage-bytes","expanded"))
        with patch.object(e,"BUILD","f"*64):
            self.assertNotEqual(e.release(C,"expanded"),G)
            with self.assertRaises(e.Hold):e.Registry(self.path,ID)
    def test_input_caps_and_invalid_negative_or_ambiguous_formats(self):
        for x in ("24:00:01","00:60:00","1:00.1000","0:60","１:０１","1:1",True,"x"*8000):self.assertIsNone(e.run(C,"expanded",x))
        for x in ("1.0 MiB","1 KB","9 mb","-1 B","01 B","1  B","1 B "):self.assertIsNone(e.run("storage-bytes","expanded",x))
        self.assertEqual(e.run(C,"expanded","24:00:00"),86400000)
        with self.assertRaises(ValueError):self.r.tick(True,ID)
        with self.assertRaises(ValueError):self.r.resolve("https://x",C,CTX,ID)
    def test_heartbeat_can_quarantine_previously_monitored_release(self):
        self.apply();self.assertEqual(self.tick(280),"MONITOR_PASS")
        with patch.object(e,"run",side_effect=TimeoutError):
            self.assertEqual(self.tick(86680),"CAPABILITY_HOLD")
        with self.assertRaises(e.Hold):self.r.resolve("after",C,CTX,ID)
if __name__=="__main__":unittest.main()
