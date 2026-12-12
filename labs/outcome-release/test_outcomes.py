import concurrent.futures
from contextlib import closing
import sqlite3
from pathlib import Path
import tempfile
import unittest
from outcomes import Outcomes, Receipt, digest

class TestOutcome(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.db=Path(self.tmp.name)/"registry.sqlite"
        self.o=Outcomes(self.db,initialize=True)
        self.o.create("review","Verify unchanged fixture",["correct","complete"],100,3)
    def tearDown(self): self.tmp.cleanup()
    def receipt(self,l,a,good=True):
        return Receipt(l.goal,l.revision,l.attempt,a,{"correct":good,"complete":True},digest({"observed":good}))
    def test_worker_cannot_complete_without_independent_receipt(self):
        l=self.o.claim("review",100);a=digest("partial")
        self.o.report(l,a,101);self.assertEqual(self.o.status("review")["state"],"VERIFY")
        self.assertEqual(self.o.verify(l,self.receipt(l,a,False),102),"WAIT")
        self.assertIsNone(self.o.claim("review",106))
        m=self.o.claim("review",107);b=digest("complete")
        self.o.report(m,b,108)
        self.assertEqual(self.o.verify(m,self.receipt(m,b),109),"DONE")
        self.assertIsNone(self.o.claim("review",200))
    def test_receipt_bound_to_exact_artifact_attempt_and_checks(self):
        l=self.o.claim("review",100);a=digest("original")
        self.o.report(l,a,101)
        for r in (
            self.receipt(l,digest("different")), Receipt(l.goal,l.revision,l.attempt+1,a,{"correct":True,"complete":True},digest("wrong-attempt")),
            Receipt(l.goal,l.revision,l.attempt,a,{"correct":True},digest("missing")),
            Receipt(l.goal,l.revision,l.attempt,a,{"correct":1,"complete":True},digest("non-boolean"))
        ):
            with self.assertRaises(ValueError):self.o.verify(l,r,102)
        self.assertEqual(self.o.status("review")["state"],"VERIFY")
    def test_restart_after_claim_restores_pending(self):
        l=self.o.claim("review",100);a=digest("immutable snapshot")
        self.o.report(l,a,101)
        other=Outcomes(self.db)
        self.assertEqual(other.pending("review"),l)
        self.assertEqual(other.verify(l,self.receipt(l,a),102),"DONE")
    def test_owner_stop_fences_inflight_result_and_operation(self):
        l=self.o.claim("review",100);a=digest("candidate")
        self.o.report(l,a,101);self.o.change_authorization("review","cancel",102)
        for action in (lambda:self.o.verify(l,self.receipt(l,a),102),lambda:self.o.arm(l,"send-one",102)):
            with self.assertRaises(ValueError):action()
        self.assertIsNone(self.o.claim("review",300))
    def test_pause_resume_issues_new_revision(self):
        l=self.o.claim("review",100)
        self.o.change_authorization("review","pause",101)
        self.assertIsNone(self.o.claim("review",102))
        self.o.change_authorization("review","resume",103)
        m=self.o.claim("review",103)
        self.assertGreater(m.revision,l.revision)
        with self.assertRaises(ValueError):self.o.report(l,digest("stale"),104)
    def test_unknown_effect_never_retries_and_key_never_reused(self):
        l=self.o.claim("review",100,3)
        self.o.arm(l,"external-effect",101)
        self.assertIsNone(Outcomes(self.db).claim("review",103))
        self.assertEqual(self.o.status("review")["hold"],"uncertain_effect")
        self.assertIsNone(self.o.claim("review",104))
        self.o.reconcile_absent("review","external-effect",digest("trusted absence"),105)
        self.assertEqual(self.o.status("review")["state"],"PAUSED")
        self.o.change_authorization("review","resume",106)
        m=self.o.claim("review",106)
        with self.assertRaises(ValueError):self.o.arm(m,"external-effect",107)
    def test_reconciliation_does_not_reopen_cancelled_work(self):
        l=self.o.claim("review",100);self.o.arm(l,"effect",101)
        self.o.change_authorization("review","cancel",102)
        self.o.reconcile_absent("review","effect",digest("trusted absence"),103)
        self.assertEqual(self.o.status("review")["state"],"CANCELLED")
        self.assertIsNone(self.o.claim("review",104))
    def test_repeat_failure_holds(self):
        a=digest("same artifact")
        for t in (100,107):
            l=self.o.claim("review",t);self.o.report(l,a,t+1);self.o.verify(l,self.receipt(l,a,False),t+2)
        self.assertEqual(self.o.status("review")["hold"],"no_progress")
    def test_attempt_limit_with_three_distinct_failures(self):
        for i,t in enumerate((100,107,119),1):
            l=self.o.claim("review",t)
            self.assertEqual(l.attempt,i)
            a=digest("distinct-"+str(i))
            self.o.report(l,a,t+1)
            self.o.verify(l,self.receipt(l,a,False),t+2)
        self.assertEqual(self.o.status("review")["hold"],"attempt_limit")
        self.assertIsNone(self.o.claim("review",500))
    def test_verified_effect_receipt_is_terminal(self):
        l=self.o.claim("review",100);self.o.arm(l,"confirmed",101)
        a=digest("verified sample")
        self.o.report(l,a,102)
        self.assertEqual(self.o.verify(l,self.receipt(l,a),103),"DONE")
        self.assertIsNone(self.o.claim("review",400))
        with self.assertRaises(ValueError):
            self.o.reconcile_absent("review","confirmed",digest("stale"),404)
    def test_failed_mount_and_contract_change(self):
        p=Path(self.tmp.name)/"missing.sqlite"
        with self.assertRaises(sqlite3.OperationalError):Outcomes(p)
        self.assertFalse(p.exists())
        with self.assertRaises(FileExistsError):Outcomes(self.db,initialize=True)
        with self.assertRaises(ValueError):self.o.create("review","different objective",["correct","complete"],101,3)
    def test_audit_tamper_detection(self):
        self.assertTrue(self.o.verify_audit())
        with closing(sqlite3.connect(self.db)) as c:
            with c:c.execute("UPDATE audit SET event='rewritten' WHERE seq=1")
        with self.assertRaisesRegex(ValueError,"audit chain"):self.o.verify_audit()
    def test_concurrent_claim_fences_and_clock_never_goes_backwards(self):
        def claim(_):return Outcomes(self.db).claim("review",100,10)
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
            claims=list(ex.map(claim,range(8)))
        self.assertEqual(sum(x is not None for x in claims),1)
        self.assertIsNone(self.o.claim("review",109))
        self.o.claim("review",110)
        with self.assertRaises(ValueError):self.o.claim("review",99)

if __name__=="__main__":unittest.main()
