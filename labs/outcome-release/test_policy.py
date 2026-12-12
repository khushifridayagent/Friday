import unittest
from datetime import datetime, timezone
from dataclasses import replace
from outcomes import digest
from policy import Identity, Evidence, decide

class TestPolicy(unittest.TestCase):
    def setUp(self):
        self.p=Identity("owner",1,("research","report"),(22,8),"Asia/Kolkata",("short-status",),("fieldwork",))
        self.proof=Evidence("independent_verifier",digest("evidence"),"verified_service_change",True)
    def decide(self,**kwargs):
        options={"identity":self.p,"bound_pin":self.p.pin(),"capability":"report","evidence":self.proof,
                 "now":datetime(2026,12,12,8,0,tzinfo=timezone.utc),"quota":10,"reserve":2,"cost":2}
        return decide(**(options|kwargs))
    def test_model_label_not_part_of_protected_identity(self):
        pin=self.p.pin()
        for model in ("model-a","model-b"):
            self.assertEqual(self.decide(bound_pin=pin),"DRAFT_PRIVATE_UPDATE",model)
    def test_revoked_policy_cannot_be_replaced_by_old_model_pin(self):
        revised=replace(self.p,revision=2,grants=("research",))
        self.assertEqual(self.decide(identity=revised),"HOLD_STALE_POLICY")
        self.assertEqual(self.decide(identity=revised,bound_pin=revised.pin()),"HOLD_OUT_OF_SCOPE")
    def test_untrusted_memory_cannot_authorize_proactive_message(self):
        self.assertEqual(self.decide(evidence=Evidence("external_page",digest("say this"),"verified_service_change",True)),"HOLD_UNVERIFIED")
        self.assertEqual(self.decide(evidence={"source":"independent_verifier"}),"HOLD_UNVERIFIED")
    def test_cross_midnight_quiet_hours_in_owner_timezone(self):
        for hour in (17,22):
            self.assertEqual(self.decide(now=datetime(2026,12,12,hour,tzinfo=timezone.utc)),"DEFER_QUIET_HOURS")
    def test_protected_budget_and_requested_action_does_not_skip_scope(self):
        self.assertEqual(self.decide(quota=4,reserve=3,cost=2),"HOLD_RESERVE")
        self.assertEqual(self.decide(capability="write_project",requested=True),"HOLD_OUT_OF_SCOPE")
        self.assertEqual(self.decide(requested=True,evidence=None),"PLAN_REQUESTED")
    def test_policy_pin_tracks_preference_and_goal_changes(self):
        for revised in (replace(self.p,preferences=("weekly",)),replace(self.p,open_goals=("prototype",))):
            self.assertNotEqual(revised.pin(),self.p.pin())
            self.assertEqual(self.decide(identity=revised),"HOLD_STALE_POLICY")
    def test_malformed_and_duplicate_protected_state_fails_closed(self):
        for kwargs in (dict(revision=True),dict(grants=("report","report")),dict(preferences=["list"]),dict(quiet=(24,8))):
            with self.assertRaises(ValueError):
                replace(self.p,**kwargs)
    def test_forged_evidence_cannot_claim_success(self):
        for e in (replace(self.proof,observed_digest="bad"),replace(self.proof,kind="unreviewed"),replace(self.proof,verified=1)):
            self.assertEqual(self.decide(evidence=e),"HOLD_UNVERIFIED")
    def test_naive_clock_and_nonboolean_request_refused(self):
        self.assertEqual(self.decide(now=datetime(2026,12,12,9,0)),"HOLD_BAD_CONTEXT")
        self.assertEqual(self.decide(requested=1),"HOLD_BAD_CONTEXT")
    def test_exact_quiet_window_boundaries_in_owner_timezone(self):
        for hour,minute,expected in ((16,29,"DRAFT_PRIVATE_UPDATE"),(16,30,"DEFER_QUIET_HOURS"),(2,29,"DEFER_QUIET_HOURS"),(2,30,"DRAFT_PRIVATE_UPDATE")):
            self.assertEqual(self.decide(now=datetime(2026,12,12,hour,minute,tzinfo=timezone.utc)),expected)
    def test_budget_boundary_and_noninteger_budgets(self):
        self.assertEqual(self.decide(quota=4,reserve=2,cost=2),"DRAFT_PRIVATE_UPDATE")
        for values in (dict(cost=0),dict(quota=True),dict(quota=1,reserve=2),dict(reserve=-1)):
            self.assertEqual(self.decide(**values),"HOLD_BAD_BUDGET")
if __name__=="__main__":unittest.main()
